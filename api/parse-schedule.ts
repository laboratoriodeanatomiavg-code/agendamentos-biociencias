import { GoogleGenAI } from '@google/genai';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';
import * as XLSX from 'xlsx';
import { requireAuthenticatedActor } from './_supabaseAdmin.js';

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_EXTRACTED_CHARS = 90_000;
const PER_MODEL_TIMEOUT_MS = 15_000;

interface ParseScheduleRequestBody {
  fileName?: string;
  mimeType?: string;
  fileBase64?: string;
  pastedText?: string;
  sectorName?: string;
  availableLabs?: string[];
  availableTimeSlots?: string[];
  extractOnly?: boolean; // Se true, retorna apenas o texto bruto sem chamar o Gemini
}

export interface ParsedScheduleLesson {
  data: string;
  turno: 'manha' | 'tarde' | 'noite';
  horario: string;
  disciplina: string;
  curso: string;
  turma: string;
  tema: string;
  professor: string;
  laboratorio: string;
  materiais: string[];
  observacoes: string;
}

function getCandidateModels(): string[] {
  const configured = (process.env.GEMINI_MODEL || '').trim();
  const baseList = configured
    ? [configured, 'gemini-3.5-flash-lite', 'gemini-helium']
    : ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-4-hydrogen'];
  return baseList.filter((m, i, arr) => Boolean(m) && arr.indexOf(m) === i);
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`TIMEOUT: ${label} excedeu ${Math.round(timeoutMs / 1000)}s`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function extractTextFromFile(
  fileName: string,
  mimeType: string,
  buffer: Buffer
): Promise<string> {
  const lower = (fileName || '').toLowerCase();
  const isPdf = lower.endsWith('.pdf') || mimeType === 'application/pdf' || mimeType.includes('pdf');
  const isDocx =
    lower.endsWith('.docx') ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mimeType.includes('wordprocessingml') ||
    mimeType.includes('officedocument');

  console.log(
    `[parse-schedule] extractTextFromFile: fileName=${fileName}, mimeType=${mimeType}, size=${buffer.length}, isPdf=${isPdf}, isDocx=${isDocx}`
  );

  // 1. Extração de PDF com pdf-parse
  if (isPdf) {
    try {
      const parser = new PDFParse({ data: buffer });
      try {
        const result = await parser.getText();
        const text = result?.text || '';
        console.log(`[parse-schedule] PDF extraído com sucesso (${fileName}): ${text.length} caracteres.`);
        return text;
      } finally {
        if (typeof parser.destroy === 'function') {
          await parser.destroy();
        }
      }
    } catch (errPdf) {
      console.error(`[parse-schedule] Erro ao extrair PDF (${fileName}):`, errPdf);
      throw new Error(
        `Falha ao ler o arquivo PDF (${fileName}): ${errPdf instanceof Error ? errPdf.message : String(errPdf)}`
      );
    }
  }

  // 2. Extração de DOCX com mammoth
  if (isDocx) {
    try {
      const rawRes = await mammoth.extractRawText({ buffer });
      if (rawRes && rawRes.value && rawRes.value.trim().length > 0) {
        console.log(`[parse-schedule] DOCX texto bruto extraído (${fileName}): ${rawRes.value.length} caracteres.`);
        return rawRes.value;
      }
      const htmlRes = await mammoth.convertToHtml({ buffer });
      if (htmlRes && htmlRes.value) {
        const textFromHtml = htmlRes.value.replace(/<[^>]*>/g, ' ');
        console.log(`[parse-schedule] DOCX HTML convertido (${fileName}): ${textFromHtml.length} caracteres.`);
        return textFromHtml;
      }
      return '';
    } catch (errDocx) {
      console.error(`[parse-schedule] Erro ao extrair DOCX (${fileName}):`, errDocx);
      throw new Error(
        `Falha ao ler o arquivo Word (.docx) (${fileName}): ${errDocx instanceof Error ? errDocx.message : String(errDocx)}`
      );
    }
  }

  // 3. Extração de planilhas Excel / CSV com xlsx
  if (
    lower.endsWith('.xlsx') ||
    lower.endsWith('.xls') ||
    lower.endsWith('.csv') ||
    mimeType.includes('spreadsheet') ||
    mimeType.includes('excel') ||
    mimeType === 'text/csv'
  ) {
    const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
    const parts: string[] = [];
    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false });
      if (csv.trim()) {
        parts.push(`=== Aba: ${sheetName} ===\n${csv}`);
      }
    }
    return parts.join('\n\n');
  }

  return buffer.toString('utf8');
}

function isRateLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('429') ||
    msg.toLowerCase().includes('resource_exhausted') ||
    msg.toLowerCase().includes('quota')
  );
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  try {
    // 1. Validação de autenticação via Supabase
    let actor;
    try {
      actor = await requireAuthenticatedActor(req);
    } catch (authErr) {
      const authMsg = authErr instanceof Error ? authErr.message : String(authErr);
      console.error('[api/parse-schedule] Falha na autenticação do usuário:', authMsg);
      if (authMsg.startsWith('UNAUTHENTICATED:')) {
        return res.status(401).json({ error: authMsg.replace('UNAUTHENTICATED:', '') });
      }
      if (authMsg.startsWith('FORBIDDEN:')) {
        return res.status(403).json({ error: authMsg.replace('FORBIDDEN:', '') });
      }
      return res.status(500).json({
        error: `Erro de autenticação ou configuração do Supabase: ${authMsg}`,
      });
    }

    if (actor.papel !== 'admin' && actor.papel !== 'coordenador') {
      return res.status(403).json({
        error: 'Apenas administradores e coordenadores podem importar cronogramas.',
      });
    }

    // 2. Extração do conteúdo do ficheiro ou texto colado
    const body = (req.body || {}) as ParseScheduleRequestBody;
    let extractedText = (body.pastedText || '').trim();

    if (!extractedText && body.fileBase64) {
      const cleanBase64 = body.fileBase64.includes(',')
        ? body.fileBase64.split(',').pop() || ''
        : body.fileBase64;
      const buffer = Buffer.from(cleanBase64, 'base64');

      console.log(
        `[api/parse-schedule] Recebido ficheiro: ${body.fileName} (${body.mimeType}), tamanho buffer: ${buffer.byteLength} bytes`
      );

      if (buffer.byteLength > MAX_FILE_BYTES) {
        return res.status(413).json({
          error: `O ficheiro ${body.fileName || ''} excede o limite máximo de 10 MB (tamanho atual: ${(buffer.byteLength / (1024 * 1024)).toFixed(2)} MB).`,
        });
      }

      try {
        const fromFile = await extractTextFromFile(
          body.fileName || 'cronograma',
          body.mimeType || '',
          buffer
        );
        extractedText = [fromFile.trim(), extractedText].filter(Boolean).join('\n\n');
      } catch (extractErr) {
        const errMsg = extractErr instanceof Error ? extractErr.message : String(extractErr);
        console.error('[api/parse-schedule] Erro na extração do ficheiro:', extractErr);
        return res.status(400).json({
          error: `Erro ao ler o ficheiro: ${errMsg}. Verifique se o ficheiro está corrompido, protegido por palavra-passe ou se excedeu os limites.`,
        });
      }
    }

    if (!extractedText) {
      return res.status(400).json({
        error: 'Nenhum conteúdo encontrado no ficheiro ou no texto colado.',
      });
    }

    // Se extractOnly for true, retorna imediatamente o texto bruto extraído (Sem IA)
    if (body.extractOnly) {
      return res.status(200).json({
        text: extractedText,
      });
    }

    const truncated = extractedText.length > MAX_EXTRACTED_CHARS;
    const textForModel = extractedText.slice(0, MAX_EXTRACTED_CHARS);

    // 3. Inicialização do Gemini SDK lendo diretamente do process.env
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey === 'sua-chave-gemini-api') {
      return res.status(503).json({
        code: 'GEMINI_NOT_CONFIGURED',
        error:
          'GEMINI_API_KEY não configurada no servidor. Configure a variável GEMINI_API_KEY nas Environment Variables da Vercel ou utilize a "Leitura Rápida (Sem IA)".',
        extractedText: textForModel,
      });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const candidateModels = getCandidateModels();

    const prompt = `Você é um assistente acadêmico especialista em extrair cronogramas de aulas práticas em laboratórios de saúde no formato institucional da UNINOVE.
A tabela do cronograma pode vir no formato:
| DATA | SEMANA | PERÍODO | TURMA | TEMA | LABORATÓRIO |
ou | DATA | PERÍODO | TEMA | LABORATÓRIO | (entre outras variações).
Atenção: o cabeçalho da coluna TURMA pode aparecer quebrado como "TURM A", "TURM / A" ou colado ao texto anterior ("PERÍODOTURMA").

REGRAS CRÍTICAS DE EXTRAÇÃO:
1. 'data': Data da aula (ex: "17/08", "14/08/26", "19/11/2026").
2. 'periodo': Turno e período da aula (ex: "Matutino", "Vespertino", "Noturno", "Diurno", "Manhã", "Tarde", "Noite", "Manhã 1º e 2º Período", "Noite 1º e 2º Período", "Mat.", "Vesp.", "Not.").
3. 'turma': Código curto alfanumérico da turma de cada linha (ex: "35F", "35H", "36B", "35G", "36A", "36G", "36H", "35A", "37C", "2A1").
   - Quando houver coluna TURMA (ou "TURM A" / "TURM / A"), esse código aparece imediatamente entre o 'periodo' (MANHÃ/TARDE/NOITE) e o 'tema' da aula — extraia-o para o campo 'turma' da aula e NÃO o deixe colado no 'tema'.
   - Mesmo se não houver coluna separada e o código de turma vier colado no início do tema (ex: "35g Anatomia..."), extraia "35G" para 'turma' e deixe 'tema' como "Anatomia...".
   - Se o campo geral "Turma:" do cabeçalho da folha estiver em branco, NÃO sobrescreva o campo 'turma' das linhas com vazio — mantenha a turma extraída de cada linha!
4. 'tema': O CONTEÚDO REAL DA AULA que está estritamente na coluna 'Tema' / 'Tema da Aula' (ex: "Cavidade oral e glândulas salivares", "OSTEOLOGIA", "AV1 - PRÁTICA", "Sistema Esquelético – Axial e Apendicular", "ANATOMIA RENAL SEGUNDO HORÁRIO").
   ATENÇÃO MÁXIMA: NUNCA inclua no campo 'tema' as palavras da coluna 'Período' (como "MATUTINO", "VESPERTINO", "NOTURNO", "DIURNO", "Matutino", "Mat.", "Vesp.", "Not.", "Manhã", "Tarde", "Noite", "1º Período", "2º Período", "1º e 2º") nem códigos/prefixos de turma (como "35F", "35H", "36B", "35g", "36A", "37C", "2A1"). O campo 'tema' deve conter EXCLUSIVAMENTE o conteúdo da aula!
5. 'laboratorio': Nome do laboratório (ex: "Anatomia", "Anatomia 1", "Anatomia 2", "Biociências").
6. Cabeçalho geral: extraia 'disciplina', 'curso', 'turma', 'professor' dos campos institucionais do cabeçalho da folha.
   - Se "Turma:" no cabeçalho geral estiver vazio (ex: seguido direto por "Nº de Alunos:"), retorne "" no campo raiz 'turma' (sem inventar nem capturar rótulos como "Nº" ou "TEMA").
   - ATENÇÃO no campo 'professor': extraia APENAS o nome do(a) professor(a), SEM incluir informações após barra ('/') e SEM incluir 'Turma', 'Disciplina', 'Curso', telefone ou e-mail.
7. Ignore rodapés (normas de laboratório, avisos de ATENÇÃO, formulários de materiais/parâmetros das páginas seguintes) e foque estritamente na tabela de agendamento.
8. Se houver múltiplas turmas na mesma data, crie um objeto de aula separado para cada uma.

Texto bruto extraído do documento:
---
${textForModel}
---`;

    const responseSchema = {
      type: 'object',
      properties: {
        curso: { type: 'string' },
        turma: { type: 'string' },
        disciplina: { type: 'string' },
        professor: { type: 'string' },
        aulas: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              data: { type: 'string' },
              periodo: { type: 'string' },
              turma: { type: 'string' },
              tema: { type: 'string' },
              laboratorio: { type: 'string' },
            },
            required: ['data', 'periodo', 'turma', 'tema'],
          },
        },
      },
      required: ['aulas'],
    };

    let responseText = '';
    let lastError: unknown = null;
    let successfulModel = candidateModels[0] || 'gemini-3.5-flash-lite';

    for (const modelToTry of candidateModels) {
      successfulModel = modelToTry;
      try {
        console.log(`[api/parse-schedule] Chamando Gemini (${modelToTry}) via Interactions API...`);
        const interaction = await withTimeout(
          ai.interactions.create({
            model: modelToTry,
            input: prompt,
            store: false,
            ...(modelToTry !== 'gemini-3.5-flash-lite'
              ? { generation_config: { thinking_level: 'low' } }
              : {}),
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: responseSchema,
            },
          }),
          PER_MODEL_TIMEOUT_MS,
          modelToTry
        );
        responseText = interaction.output_text || '';
        if (!responseText.trim()) {
          throw new Error(`Resposta vazia do modelo ${modelToTry}`);
        }
        lastError = null;
        break;
      } catch (err) {
        lastError = err;
        console.error(`[api/parse-schedule] Falha com modelo ${modelToTry}:`, err);
      }
    }

    if (lastError) {
      if (isRateLimitError(lastError)) {
        return res.status(429).json({
          code: 'GEMINI_RATE_LIMIT',
          error:
            'Cota da API Gemini temporariamente atingida (429). Aguarde alguns segundos ou use a Leitura Rápida (Sem IA).',
          extractedText: textForModel,
        });
      }
      const errMessage = lastError instanceof Error ? lastError.message : String(lastError);
      return res.status(500).json({
        code: 'GEMINI_ERROR',
        error: `Erro ao processar com Gemini (${successfulModel}): ${errMessage}`,
        extractedText: textForModel,
      });
    }

    const parsed = JSON.parse(responseText || '{"aulas":[]}') as {
      curso?: string;
      turma?: string;
      disciplina?: string;
      professor?: string;
      aulas?: Array<{
        data?: string;
        periodo?: string;
        turma?: string;
        tema?: string;
        laboratorio?: string;
      }>;
    };

    const cleanProfessor = (rawProf: string): string => {
      let p = (rawProf || '').replace(/\s+/g, ' ').trim();
      if (!p) return '';
      p = p.replace(/^(?:professor(?:\(a\)|es)?|docente)\s*:\s*/i, '').trim();
      const slashIdx = p.indexOf('/');
      if (slashIdx !== -1) p = p.slice(0, slashIdx).trim();
      const stopKeywordRegex =
        /(?:^|[\s|;,–—(-]+)(?:turmas?|disciplinas?|cursos?|unidades?\s*curriculares?|telefones?|e-?mails?|matr[íi]culas?|semestres?|m[óo]dulos?|per[íi]odos?|hor[áa]rios?|laborat[óo]rios?|datas?|n[º°o]\s*de\s*alunos?|observa[çc][õo]es?)(?=$|[\s:;|,.\-–—/()])/i;
      const stopMatch = stopKeywordRegex.exec(p);
      if (stopMatch) p = p.slice(0, stopMatch.index).trim();
      if (/^(?:turmas?|disciplinas?|cursos?|unidades?\s*curriculares?)(?=$|[\s:;|,.\-–—/()])/i.test(p)) {
        return '';
      }
      return p.replace(/[\s:;.,/|-]+$/, '').trim();
    };

    const noiseTurmaWords = new Set([
      'tema',
      'turma',
      'turm',
      'a',
      'laboratorio',
      'semana',
      'data',
      'periodo',
      'disciplina',
      'curso',
      'professor',
      'professores',
      'semestre',
      'alunos',
      'no',
      'nº',
      'n°',
      'qtd',
      'observacoes',
      'matricula',
    ]);
    const unitSuffixes = new Set(['ml', 'mg', 'kg', 'cm', 'mm', 'hz', 'bpm', 'rpm', 'mcg', 'ui']);
    const leadingTurmaCore =
      '(?:\\d{2,3}[a-zA-Z]{1,4}\\d{0,2}|\\d[a-zA-Z]\\d+[a-zA-Z0-9]*|\\d[a-zA-Z]{2,4}\\d{0,2}|[1-9][a-ce-gi-zA-CE-GI-Z]|\\d{1,2}[ºª°]\\s*[a-zA-Z](?![a-zA-ZÀ-ÿ]))';

    const normalizeTurma = (rawTurma: string): string => {
      let t = (rawTurma || '').replace(/\s+/g, ' ').trim();
      if (!t) return '';
      t = t.replace(/^turma\s*[:\-–—]?\s*/i, '').trim();
      t = t.replace(/^\(\s*([^)]+)\s*\)$/, '$1').trim();
      t = t.replace(/^[\s–—:;.,/|-]+|[\s–—:;.,/|-]+$/g, '').trim();
      if (!t) return '';
      const normKey = t
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      if (noiseTurmaWords.has(normKey)) return '';
      if (/^(?:n[º°o]\s*(?:de\s*)?alunos?|unidade\s*curricular)$/i.test(normKey)) return '';
      if (/^[a-zA-Z0-9ºª°.\-\s]{1,12}$/.test(t) && /\d/.test(t)) {
        return t.replace(/\s+/g, '').toUpperCase();
      }
      return t;
    };

    const extractLeadingTurma = (raw: string): { turma: string; rest: string } => {
      const trimmed = (raw || '').replace(/\s+/g, ' ').trim();
      if (!trimmed) return { turma: '', rest: '' };

      const explicitRx = /^turma\s*[:\-–—]?\s*([a-zA-Z0-9ºª°]{1,10})(?:\s*[-–—:|/•·,]\s*|\s+)(?=\S)/i;
      const mExplicit = trimmed.match(explicitRx);
      if (mExplicit && mExplicit[1]) {
        const code = normalizeTurma(mExplicit[1]);
        if (code) {
          return {
            turma: code,
            rest: trimmed.slice(mExplicit[0].length).replace(/^[\s–—:;.,/|-]+(?=\S)/, '').trim(),
          };
        }
      }

      const parenRx = new RegExp(`^\\(\\s*(${leadingTurmaCore})\\s*\\)\\s*[-–—:|/•·,]?\\s*(?=\\S)`);
      const mParen = trimmed.match(parenRx);
      if (mParen && mParen[1]) {
        const code = normalizeTurma(mParen[1]);
        if (code) {
          return {
            turma: code,
            rest: trimmed.slice(mParen[0].length).replace(/^[\s–—:;.,/|-]+(?=\S)/, '').trim(),
          };
        }
      }

      const spacedRx = new RegExp(`^(${leadingTurmaCore})(?:\\s*[-–—:|/•·,]\\s*|\\s+)(?=\\S)`);
      const mSpaced = trimmed.match(spacedRx);
      if (mSpaced && mSpaced[1]) {
        const suffixMatch = mSpaced[1].match(/[a-zA-Z]+$/);
        const suffixLower = suffixMatch ? suffixMatch[0].toLowerCase() : '';
        if (!unitSuffixes.has(suffixLower)) {
          const code = normalizeTurma(mSpaced[1]);
          if (code) {
            return {
              turma: code,
              rest: trimmed.slice(mSpaced[0].length).replace(/^[\s–—:;.,/|-]+(?=\S)/, '').trim(),
            };
          }
        }
      }

      const gluedRx = /^(\d{2,3}[A-Z])(?=[A-ZÀ-Ý][A-ZÀ-Ýa-zà-ÿ]{2,})/;
      const mGlued = trimmed.match(gluedRx);
      if (mGlued && mGlued[1]) {
        const code = normalizeTurma(mGlued[1]);
        if (code) {
          return {
            turma: code,
            rest: trimmed.slice(mGlued[0].length).trim(),
          };
        }
      }

      return { turma: '', rest: trimmed };
    };

    const stripTurmaPrefix = (raw: string): string => {
      let t = (raw || '').replace(/\s+/g, ' ').trim();
      if (!t) return '';
      let prevT = '';
      while (prevT !== t) {
        prevT = t;
        const extracted = extractLeadingTurma(t);
        if (extracted.turma && extracted.rest) {
          t = extracted.rest;
        }
        t = t.replace(/^[\s–—:;.,/|-]+(?=\S)/, '').trim();
      }
      return t;
    };

    const cleanTema = (rawTema: string): string => {
      let tema = (rawTema || '').replace(/\s+/g, ' ').trim();
      if (!tema) return '';
      const leadingPatterns: RegExp[] = [
        /^\(\s*(?:matutin[oa]|vespertin[oa]|noturn[oa]|diurn[oa]|manh[ãa]|tarde|noite|(?:mat|vesp|not|diur|manh)\.?|(?:\d+\s*[ºoªa°]?\s*(?:e\s*\d+\s*[ºoªa°]?\s*)?)?(?:per[íi]odos?|peridos?|m[óo]dulos?|semestres?|turnos?))\s*\)\s*/i,
        /^(?:matutin[oa]|vespertin[oa]|noturn[oa]|diurn[oa]|manh[ãa]|tarde|noite)(?![a-zA-ZÀ-ÿ])\s*/i,
        /^(?:mat|vesp|not|diur|manh)\.?(?![a-zA-ZÀ-ÿ])\s*/i,
        /^(?:per[íi]odos?|peridos?|per\.|m[óo]dulos?|semestres?|turnos?|hor[áa]rios?)(?![a-zA-ZÀ-ÿ])\s*/i,
        /^\d+\s*[ºª°](?:\s*(?:e|,|\/|-)\s*\d+\s*[ºª°]?)*(?![a-zA-ZÀ-ÿ])\s*/i,
        /^(?:[1-9]|1[0-2])[oa](?:\s*(?:e|,|\/|-)\s*(?:[1-9]|1[0-2])[oa]?)*(?=\s+(?:per[íiÍI]odos?|peridos?|m[óoÓO]dulos?|semestres?|turnos?)(?![a-zA-ZÀ-ÿ])|\s+e\s+(?:[1-9]|1[0-2])[ºª°oa])(?![a-zA-ZÀ-ÿ])\s*/,
        /^(?:[01]?\d|2[0-3])(?:[:]\d{2}|[hH]\d{2}|h)(?:\s*[-–—aà]\s*(?:[01]?\d|2[0-3])(?:[:]\d{2}|[hH]\d{2}|h))?(?![a-zA-ZÀ-ÿ0-9])\s*/,
        /^e\s+(?=(?:\d+\s*[ºª°]|matutin[oa]|vespertin[oa]|noturn[oa]|diurn[oa]|manh[ãa]|tarde|noite|(?:mat|vesp|not)\.?|per[íi]odo|m[óo]dulo|semestre)(?![a-zA-ZÀ-ÿ]))/i,
        /^[\s–—:;.,/|-]+/,
      ];
      let prev = '';
      while (prev !== tema) {
        prev = tema;
        for (const rx of leadingPatterns) {
          tema = tema.replace(rx, '').trim();
        }
        tema = stripTurmaPrefix(tema);
      }
      tema = tema.replace(
        /\(\s*(?:matutin[oa]|vespertin[oa]|noturn[oa]|diurn[oa]|manh[ãa]|tarde|noite|(?:mat|vesp|not|diur|manh)\.?)\s*\)/gi,
        ' '
      );
      tema = tema.replace(
        /(?:^|\s)(?:[-–—/|]\s*)?(?:matutin[oa]|vespertin[oa]|noturn[oa]|diurn[oa]|manh[ãa]|tarde|noite|(?:mat|vesp|not)\.)(?=$|[\s–—:;.,/|)-])/gi,
        ' '
      );
      const trailingShiftRx =
        /(?:\s*[-–—:;.,/|]\s*|\s+)(?:matutin[oa]|vespertin[oa]|noturn[oa]|diurn[oa]|manh[ãa]|tarde|noite|(?:mat|vesp|not)\.?)(?![a-zA-ZÀ-ÿ])\s*$/i;
      prev = '';
      while (prev !== tema) {
        prev = tema;
        tema = tema.replace(trailingShiftRx, '').trim();
      }
      return stripTurmaPrefix(
        tema
          .replace(/\s*[-–—]\s*[-–—]\s*/g, ' - ')
          .replace(/^[\s–—:;.,/|-]+/, '')
          .replace(/[\s–—:;.,/|-]+$/, '')
          .replace(/\s+/g, ' ')
          .trim()
      );
    };

    const cleanedGlobalProfessor = cleanProfessor(String(parsed.professor || ''));
    const cleanedGlobalTurma = normalizeTurma(String(parsed.turma || ''));

    const lessons: ParsedScheduleLesson[] = (parsed.aulas || []).map((item) => {
      const rawShift = String(item.periodo || '').toLowerCase();
      const isNoite = /(?:^|[\s.,;()/-])(?:noite|noturn[oa]|not\.?)(?:$|[\s.,;()/-])/i.test(rawShift);
      const isTarde = /(?:^|[\s.,;()/-])(?:tarde|vespertin[oa]|vesp\.?)(?:$|[\s.,;()/-])/i.test(rawShift);
      const turno: 'manha' | 'tarde' | 'noite' = isNoite ? 'noite' : isTarde ? 'tarde' : 'manha';

      const horario = turno === 'noite' ? '19:00' : turno === 'tarde' ? '14:00' : '08:00';

      const rawTema = String(item.tema || '');
      const extractedFromTema = extractLeadingTurma(rawTema);
      const cleanedTema = cleanTema(rawTema);
      const rowTurma =
        normalizeTurma(String(item.turma || '')) ||
        extractedFromTema.turma ||
        cleanedGlobalTurma ||
        '';

      const rawLab = String(item.laboratorio || 'Anatomia').trim();
      const normalizedLab = /^anotomia$/i.test(rawLab) ? 'Anatomia' : rawLab;

      return {
        data: String(item.data || '').trim(),
        turno,
        horario,
        disciplina: String(parsed.disciplina || '').trim(),
        curso: String(parsed.curso || '').trim(),
        turma: rowTurma,
        tema: cleanedTema || 'Aula Prática',
        professor: cleanedGlobalProfessor,
        laboratorio: normalizedLab,
        materiais: [],
        observacoes: '',
      };
    });

    const uniqueRowTurmas = Array.from(
      new Set(lessons.map((l) => l.turma.trim()).filter(Boolean))
    );
    const metadataTurma = cleanedGlobalTurma || uniqueRowTurmas.join(', ');

    return res.status(200).json({
      model: successfulModel,
      truncated,
      extractedText: textForModel,
      metadata: {
        titulo: `${parsed.disciplina || 'Cronograma'} - ${metadataTurma || parsed.curso || 'UNINOVE'}`,
        disciplina: parsed.disciplina || '',
        curso: parsed.curso || '',
        professor: cleanedGlobalProfessor,
        turma: metadataTurma,
      },
      aulas: lessons,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao processar cronograma.';
    if (message.startsWith('UNAUTHENTICATED:')) {
      return res.status(401).json({ error: message.replace('UNAUTHENTICATED:', '') });
    }
    if (message.startsWith('FORBIDDEN:')) {
      return res.status(403).json({ error: message.replace('FORBIDDEN:', '') });
    }
    console.error('[api/parse-schedule] Erro não tratado:', err);
    return res.status(500).json({ error: message });
  }
}
