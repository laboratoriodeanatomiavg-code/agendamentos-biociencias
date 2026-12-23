import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  convertDocxBufferToPdf,
  isWordFileNameOrMime,
  MAX_DOCX_BYTES,
} from './_docxToPdf.js';
import { requireAuthenticatedActor } from './_supabaseAdmin.js';

interface ConvertDocxRequestBody {
  fileName?: string;
  mimeType?: string;
  fileBase64?: string;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  try {
    // 1. Validação de autenticação e papel via Supabase
    let actor;
    try {
      actor = await requireAuthenticatedActor(req);
    } catch (authErr) {
      const authMsg = authErr instanceof Error ? authErr.message : String(authErr);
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
        error: 'Apenas administradores e coordenadores podem converter e enviar cronogramas.',
      });
    }

    // 2. Validação do corpo da requisição
    const body = (req.body || {}) as ConvertDocxRequestBody;
    const fileName = typeof body.fileName === 'string' ? body.fileName.trim() : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : '';
    const rawBase64 = typeof body.fileBase64 === 'string' ? body.fileBase64.trim() : '';

    if (!fileName || !rawBase64) {
      return res.status(400).json({
        error: 'Parâmetros obrigatórios ausentes: fileName e fileBase64.',
      });
    }

    if (!isWordFileNameOrMime(fileName, mimeType)) {
      return res.status(400).json({
        error: 'Apenas ficheiros Word (.docx ou .doc) são aceitos para conversão em PDF.',
      });
    }

    const cleanBase64 = rawBase64.includes(',')
      ? rawBase64.split(',').pop() || ''
      : rawBase64;

    if (!cleanBase64) {
      return res.status(400).json({ error: 'Conteúdo base64 inválido.' });
    }

    // Evita alocação excessiva antes da decodificação (base64 expande ~33%)
    const maxBase64Chars = Math.ceil((MAX_DOCX_BYTES * 4) / 3) + 1024;
    if (cleanBase64.length > maxBase64Chars) {
      return res.status(413).json({
        error: 'O ficheiro excede o limite máximo de 10 MB.',
      });
    }

    const inputBuffer = Buffer.from(cleanBase64, 'base64');
    if (inputBuffer.byteLength === 0) {
      return res.status(400).json({ error: 'Não foi possível decodificar o ficheiro enviado.' });
    }

    if (inputBuffer.byteLength > MAX_DOCX_BYTES) {
      return res.status(413).json({
        error: `O ficheiro excede o limite máximo de 10 MB (tamanho atual: ${(inputBuffer.byteLength / (1024 * 1024)).toFixed(2)} MB).`,
      });
    }

    // 3. Conversão .docx/.doc -> .pdf via reamkit
    const converted = await convertDocxBufferToPdf(inputBuffer, fileName, mimeType);

    if (converted.warnings.length > 0) {
      console.warn(
        `[api/convert-docx] Avisos na conversão de ${fileName} -> ${converted.fileName}:`,
        converted.warnings
      );
    }

    return res.status(200).json({
      fileName: converted.fileName,
      mimeType: converted.mimeType,
      size: converted.size,
      pdfBase64: converted.pdfBuffer.toString('base64'),
      warnings: converted.warnings,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao converter o ficheiro Word para PDF.';
    console.error('[api/convert-docx] Falha na conversão:', err);
    const status = message.includes('excede o limite')
      ? 413
      : message.includes('TIMEOUT')
        ? 504
        : 400;
    return res.status(status).json({ error: message });
  }
}
