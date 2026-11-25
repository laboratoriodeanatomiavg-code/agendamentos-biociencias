import { GoogleGenAI, Type } from '@google/genai';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';
import * as XLSX from 'xlsx';
import { requireAuthenticatedActor } from './_supabaseAdmin.js';

const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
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
  return configured || DEFAULT_GEMINI_MODEL;
}

async function extractTextFromFile(
  fileName: string,
  mimeType: string,
  buffer: Buffer
): Promise<string> {
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.pdf') || mimeType === 'application/pdf') {
    const parser = new PDFParse({ data: buffer });
    try {
      const result = await parser.getText();
      return result.text || '';
    } finally {
      await parser.destroy();
    }
  }

  if (
    lower.endsWith('.docx') ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const result = await mammoth.extractRawText({ buffer });
    return result.value || '';
  }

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
  return msg.includes('429') || msg.toLowerCase().includes('resource_exhausted') || msg.toLowerCase().includes('quota');
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  try {
    const actor = await requireAuthenticatedActor(req);
    if (actor.papel !== 'admin' && actor.papel !== 'coordenador') {
      return res.status(403).json({ error: 'Apenas administradores e coordenadores podem importar cronogramas.' });
    }

    const body = (req.body || {}) as ParseScheduleRequestBody;
    let extractedText = (body.pastedText || '').trim();

    if (body.fileBase64) {
      const cleanBase64 = body.fileBase64.includes(',')
        ? body.fileBase64.split(',').pop() || ''
        : body.fileBase64;
      const buffer = Buffer.from(cleanBase64, 'base64');

      if (buffer.byteLength > MAX_FILE_BYTES) {
        return res.status(413).json({
          error: 'O arquivo excede o limite máximo de 10 MB.',
        });
      }

      const fromFile = await extractTextFromFile(
        body.fileName || 'cronograma',
        body.mimeType || '',
        buffer
      );
      extractedText = [fromFile.trim(), extractedText].filter(Boolean).join('\n\n');
    }

    if (!extractedText) {
      return res.status(400).json({
        error: 'Nenhum conteúdo encontrado no arquivo ou no texto colado.',
      });
    }

    const truncated = extractedText.length > MAX_EXTRACTED_CHARS;
    const textForModel = extractedText.slice(0, MAX_EXTRACTED_CHARS);

    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return res.status(503).json({
        code: 'GEMINI_NOT_CONFIGURED',
        error:
          'GEMINI_API_KEY não configurada no servidor. Utilize a importação manual por tabela colada ou configure a chave gratuita do Gemini na Vercel.',
        extractedText: textForModel,
      });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const modelName = getGeminiModel();
    const labsList = (body.availableLabs || []).join(', ') || 'Conforme documento';
    const slotsList = (body.availableTimeSlots || []).join(', ') || '8:00, 12:00, 14:00, 18:00, 19:00';

    const prompt = `Você é um assistente acadêmico especialista em extrair cronogramas de aulas práticas em laboratórios de saúde.
Analise o conteúdo abaixo e extraia TODAS as aulas encontradas no formato JSON especificado.

Regras importantes:
1. Converta datas para o formato ISO YYYY-MM-DD sempre que possível (ex: 15/08/2026 -> 2026-08-15). Se o ano não aparecer, use ${new Date().getFullYear()}.
2. Para "turno", use exclusivamente "manha", "tarde" ou "noite".
3. Para "horario", normalize para o horário inicial principal (ex: "8:00", "12:00", "14:00", "18:00", "19:00") alinhado aos horários do sistema: ${slotsList}.
4. Setor atual sugerido: ${body.sectorName || 'Não especificado'}.
5. Laboratórios cadastrados no setor: ${labsList}. Quando o texto citar um laboratório equivalente, use o nome mais próximo dessa lista.
6. Em "materiais", retorne uma lista de strings separando cada item/peça/reagente/equipamento.
7. Se algum campo não estiver no documento, retorne string vazia "" (ou [] para materiais). Nunca invente aulas que não estão no texto.

Conteúdo extraído do cronograma:
---
${textForModel}
---`;

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        titulo_sugerido: { type: Type.STRING },
        disciplina_geral: { type: Type.STRING },
        curso_geral: { type: Type.STRING },
        professor_geral: { type: Type.STRING },
        turma_geral: { type: Type.STRING },
        aulas: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              data: { type: Type.STRING },
              turno: { type: Type.STRING },
              horario: { type: Type.STRING },
              disciplina: { type: Type.STRING },
              curso: { type: Type.STRING },
              turma: { type: Type.STRING },
              tema: { type: Type.STRING },
              professor: { type: Type.STRING },
              laboratorio: { type: Type.STRING },
              materiais: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              observacoes: { type: Type.STRING },
            },
            required: ['data', 'turno', 'horario', 'tema'],
          },
        },
      },
      required: ['aulas'],
    };

    let responseText = '';
    let lastError: unknown = null;

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const result = await ai.models.generateContent({
          model: modelName,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema,
          },
        });
        responseText = result.text || '';
        lastError = null;
        break;
      } catch (err) {
        lastError = err;
        if (isRateLimitError(err) && attempt < 2) {
          await sleep(1500 * (attempt + 1));
          continue;
        }
        break;
      }
    }

    if (lastError) {
      if (isRateLimitError(lastError)) {
        return res.status(429).json({
          code: 'GEMINI_RATE_LIMIT',
          error:
            'Cota gratuita do Gemini temporariamente atingida (429). Aguarde alguns segundos ou use a importação manual/colar tabela abaixo.',
          extractedText: textForModel,
        });
      }
      throw lastError;
    }

    const parsed = JSON.parse(responseText || '{"aulas":[]}') as {
      titulo_sugerido?: string;
      disciplina_geral?: string;
      curso_geral?: string;
      professor_geral?: string;
      turma_geral?: string;
      aulas?: Partial<ParsedScheduleLesson>[];
    };

    const lessons: ParsedScheduleLesson[] = (parsed.aulas || []).map((item) => {
      const rawShift = String(item.turno || '').toLowerCase();
      const turno: 'manha' | 'tarde' | 'noite' = rawShift.includes('tarde')
        ? 'tarde'
        : rawShift.includes('noite')
          ? 'noite'
          : 'manha';

      return {
        data: String(item.data || '').trim(),
        turno,
        horario: String(item.horario || '').trim(),
        disciplina: String(item.disciplina || parsed.disciplina_geral || '').trim(),
        curso: String(item.curso || parsed.curso_geral || '').trim(),
        turma: String(item.turma || parsed.turma_geral || '').trim(),
        tema: String(item.tema || '').trim(),
        professor: String(item.professor || parsed.professor_geral || '').trim(),
        laboratorio: String(item.laboratorio || '').trim(),
        materiais: Array.isArray(item.materiais)
          ? item.materiais.map((m) => String(m).trim()).filter(Boolean)
          : [],
        observacoes: String(item.observacoes || '').trim(),
      };
    });

    return res.status(200).json({
      model: modelName,
      truncated,
      extractedText: textForModel,
      metadata: {
        titulo: parsed.titulo_sugerido || '',
        disciplina: parsed.disciplina_geral || '',
        curso: parsed.curso_geral || '',
        professor: parsed.professor_geral || '',
        turma: parsed.turma_geral || '',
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
    console.error('[api/parse-schedule]', err);
    return res.status(500).json({ error: message });
  }
}
