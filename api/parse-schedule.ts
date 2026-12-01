import { GoogleGenAI, Type } from '@google/genai';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';
import * as XLSX from 'xlsx';
import { requireAuthenticatedActor } from './_supabaseAdmin.js';

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_EXTRACTED_CHARS = 90_000;

interface ParseScheduleRequestBody {
  fileName?: string;
  mimeType?: string;
  fileBase64?: string;
  pastedText?: string;
  sectorName?: string;
  availableLabs?: string[];
  availableTimeSlots?: string[];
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

function getGeminiModel(): string {
  const configured = (process.env.GEMINI_MODEL || '').trim();
  return configured || 'gemini-2.5-flash';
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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRateLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('429') ||
    msg.toLowerCase().includes('resource_exhausted') ||
    msg.toLowerCase().includes('quota')
  );
}

function isModelNotFoundError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('404') ||
    msg.toLowerCase().includes('not_found') ||
    msg.toLowerCase().includes('models/') ||
    msg.toLowerCase().includes('is not supported')
  );
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  // Log no início da função para verificar se as variáveis estão definidas (apenas booleanos)
  const isSupabaseUrlSet = Boolean(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL);
  const isGeminiApiKeySet = Boolean(process.env.GEMINI_API_KEY);
  const isSupabaseServiceRoleSet = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);

  console.log('[api/parse-schedule] process.env.SUPABASE_URL definida:', isSupabaseUrlSet);
  console.log('[api/parse-schedule] process.env.GEMINI_API_KEY definida:', isGeminiApiKeySet);
  console.log('[api/parse-schedule] process.env.SUPABASE_SERVICE_ROLE_KEY definida:', isSupabaseServiceRoleSet);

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

    if (body.fileBase64) {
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

    const truncated = extractedText.length > MAX_EXTRACTED_CHARS;
    const textForModel = extractedText.slice(0, MAX_EXTRACTED_CHARS);

    // 3. Inicialização do Gemini SDK lendo diretamente do process.env
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey === 'sua-chave-gemini-api') {
      return res.status(503).json({
        code: 'GEMINI_NOT_CONFIGURED',
        error:
          'GEMINI_API_KEY não configurada no servidor. Configure a variável GEMINI_API_KEY nas Environment Variables da Vercel para habilitar a extração com IA.',
        extractedText: textForModel,
      });
    }

    const ai = new GoogleGenAI({
      apiKey,
      vertexai: false,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    // Modelos candidatos: configurado no env -> gemini-2.5-flash -> gemini-4-hydrogen
    const preferredModel = getGeminiModel();
    const candidateModels = [preferredModel, 'gemini-2.5-flash', 'gemini-4-hydrogen'].filter(
      (m, i, arr) => arr.indexOf(m) === i
    );

    const prompt = `Você é um assistente acadêmico especialista em extrair cronogramas de aulas práticas em laboratórios de saúde no formato institucional da UNINOVE.
Analise o conteúdo do cronograma abaixo (que contém cabeçalho com Curso, Semestre, Turma, Quantidade de Alunos, Disciplina, Professor e uma tabela de aulas com Data, Período, Tema da Aula e Laboratório) e extraia TODAS as informações estritamente no JSON especificado.

Regras importantes:
1. Retorne APENAS um JSON válido contendo: curso, semestre, turma, qtd_alunos (número), disciplina, professor, e o array "aulas".
2. Cada objeto no array "aulas" deve possuir estritamente: data (ex: "DD/MM" ou "DD/MM/YYYY"), periodo (ex: "Manhã", "Tarde", "Noite"), tema, laboratorio.
3. Se algum campo não estiver presente no documento, retorne string vazia "" (ou 0 para qtd_alunos). Nunca invente aulas que não constam no texto.

Conteúdo extraído do documento:
---
${textForModel}
---`;

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        curso: { type: Type.STRING },
        semestre: { type: Type.STRING },
        turma: { type: Type.STRING },
        qtd_alunos: { type: Type.INTEGER },
        disciplina: { type: Type.STRING },
        professor: { type: Type.STRING },
        aulas: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              data: { type: Type.STRING },
              periodo: { type: Type.STRING },
              tema: { type: Type.STRING },
              laboratorio: { type: Type.STRING },
            },
            required: ['data', 'periodo', 'tema'],
          },
        },
      },
      required: ['aulas'],
    };

    let responseText = '';
    let lastError: unknown = null;
    let successfulModel = preferredModel;

    // Tentativas com tratamento de rate limit e fallback de modelo se 404
    for (const modelToTry of candidateModels) {
      successfulModel = modelToTry;
      let modelSucceeded = false;

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          console.log(`[api/parse-schedule] Chamando Gemini com modelo ${modelToTry} (tentativa ${attempt + 1})...`);
          const result = await ai.models.generateContent({
            model: modelToTry,
            contents: prompt,
            config: {
              responseMimeType: 'application/json',
              responseSchema,
            },
          });
          responseText = result.text || '';
          lastError = null;
          modelSucceeded = true;
          break;
        } catch (err) {
          lastError = err;
          console.error(`[api/parse-schedule] Erro na tentativa ${attempt + 1} com modelo ${modelToTry}:`, err);
          if (isRateLimitError(err) && attempt === 0) {
            await sleep(2000);
            continue;
          }
          if (isModelNotFoundError(err)) {
            // Se o modelo não foi encontrado na chave pública, quebra e tenta o próximo candidato
            break;
          }
          break;
        }
      }

      if (modelSucceeded) {
        break;
      }
    }

    if (lastError) {
      if (isRateLimitError(lastError)) {
        return res.status(429).json({
          code: 'GEMINI_RATE_LIMIT',
          error:
            'Cota da API Gemini temporariamente atingida (429). Aguarde alguns segundos ou use a importação manual.',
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
      semestre?: string;
      turma?: string;
      qtd_alunos?: number;
      disciplina?: string;
      professor?: string;
      aulas?: Array<{
        data?: string;
        periodo?: string;
        tema?: string;
        laboratorio?: string;
      }>;
    };

    const lessons: ParsedScheduleLesson[] = (parsed.aulas || []).map((item) => {
      const rawShift = String(item.periodo || '').toLowerCase();
      const turno: 'manha' | 'tarde' | 'noite' = rawShift.includes('tarde')
        ? 'tarde'
        : rawShift.includes('noite')
          ? 'noite'
          : 'manha';

      const horario = rawShift.includes('noite') ? '19:00' : rawShift.includes('tarde') ? '14:00' : '08:00';

      return {
        data: String(item.data || '').trim(),
        turno,
        horario,
        disciplina: String(parsed.disciplina || '').trim(),
        curso: String(parsed.curso || '').trim(),
        turma: String(parsed.turma || '').trim(),
        tema: String(item.tema || '').trim(),
        professor: String(parsed.professor || '').trim(),
        laboratorio: String(item.laboratorio || '').trim(),
        materiais: [],
        observacoes: parsed.semestre ? `Semestre: ${parsed.semestre} | Qtd Alunos: ${parsed.qtd_alunos || 0}` : '',
      };
    });

    return res.status(200).json({
      model: successfulModel,
      truncated,
      extractedText: textForModel,
      metadata: {
        titulo: `${parsed.disciplina || 'Cronograma'} - ${parsed.turma || parsed.curso || 'UNINOVE'}`,
        disciplina: parsed.disciplina || '',
        curso: parsed.curso || '',
        professor: parsed.professor || '',
        turma: parsed.turma || '',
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
