import { Ream, WrongPasswordError } from 'reamkit';

export const MAX_DOCX_BYTES = 10 * 1024 * 1024; // 10 MB
const CONVERSION_TIMEOUT_MS = 45_000;

export interface ConvertedPdfResult {
  pdfBuffer: Buffer;
  fileName: string;
  mimeType: 'application/pdf';
  size: number;
  warnings: string[];
}

export function isWordFileNameOrMime(fileName: string, mimeType = ''): boolean {
  const lowerName = (fileName || '').trim().toLowerCase();
  const lowerMime = (mimeType || '').trim().toLowerCase();
  return (
    lowerName.endsWith('.docx') ||
    lowerName.endsWith('.doc') ||
    lowerMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    lowerMime === 'application/msword' ||
    lowerMime.includes('wordprocessingml')
  );
}

/**
 * Converte o nome do ficheiro Word (.docx / .doc) para .pdf,
 * removendo caminhos e caracteres de controle.
 */
export function toPdfFileName(originalName: string): string {
  const baseName = (originalName || 'cronograma.docx')
    .replace(/\\/g, '/')
    .split('/')
    .pop() || 'cronograma.docx';

  const cleaned = baseName
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/\.+$/g, '')
    .trim();

  const withoutWordExt = cleaned.replace(/\.(docx|doc)$/i, '');
  const safeBase = (withoutWordExt || 'cronograma').slice(0, 180);
  return `${safeBase}.pdf`;
}

function hasDocxOrDocMagicBytes(buffer: Buffer): boolean {
  if (buffer.length < 4) return false;
  // OOXML (.docx) é um ficheiro ZIP que inicia com "PK" (0x50 0x4B)
  const isZip = buffer[0] === 0x50 && buffer[1] === 0x4b;
  // Word legado (.doc) é OLE2 Compound File (0xD0 0xCF 0x11 0xE0)
  const isOle =
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0;
  return isZip || isOle;
}

function isPdfBuffer(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 5 &&
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d // -
  );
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

/**
 * Converte um buffer .docx (ou .doc) em PDF usando reamkit (TypeScript puro / sem LibreOffice).
 */
export async function convertDocxBufferToPdf(
  buffer: Buffer,
  originalFileName: string,
  mimeType = ''
): Promise<ConvertedPdfResult> {
  if (!buffer || buffer.byteLength === 0) {
    throw new Error('Ficheiro Word vazio.');
  }

  if (buffer.byteLength > MAX_DOCX_BYTES) {
    throw new Error(
      `O ficheiro excede o limite máximo de 10 MB (tamanho atual: ${(buffer.byteLength / (1024 * 1024)).toFixed(2)} MB).`
    );
  }

  if (!isWordFileNameOrMime(originalFileName, mimeType)) {
    throw new Error('Apenas ficheiros Word (.docx ou .doc) podem ser convertidos nesta rota.');
  }

  if (!hasDocxOrDocMagicBytes(buffer)) {
    throw new Error('O conteúdo do ficheiro não corresponde a um documento Word válido (.docx ou .doc).');
  }

  const pdfFileName = toPdfFileName(originalFileName);

  let parsedDoc: Ream;
  try {
    parsedDoc = Ream.parse(new Uint8Array(buffer));
  } catch (err) {
    if (err instanceof WrongPasswordError) {
      throw new Error('O ficheiro Word está protegido por senha e não pode ser convertido automaticamente.');
    }
    throw new Error(
      `Falha ao ler o documento Word: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (parsedDoc.format !== 'docx' && parsedDoc.format !== 'doc') {
    throw new Error(`Formato inesperado detectado (${parsedDoc.format}). Envie um ficheiro .docx ou .doc válido.`);
  }

  const { bytes, losses } = await withTimeout(
    parsedDoc.convertWithReport('pdf', {
      layoutProfile: 'word',
    }),
    CONVERSION_TIMEOUT_MS,
    'conversão DOCX para PDF'
  );

  if (!isPdfBuffer(bytes)) {
    throw new Error('A conversão não gerou um ficheiro PDF válido.');
  }

  if (bytes.byteLength > MAX_DOCX_BYTES) {
    throw new Error(
      `O PDF resultante excede o limite máximo de 10 MB do armazenamento (${(bytes.byteLength / (1024 * 1024)).toFixed(2)} MB).`
    );
  }

  const pdfBuffer = Buffer.from(bytes);
  const warnings = losses
    .filter((l) => l.severity === 'dropped' || l.severity === 'degraded')
    .slice(0, 10)
    .map((l) => `[${l.severity}] ${l.feature}: ${l.detail}`);

  return {
    pdfBuffer,
    fileName: pdfFileName,
    mimeType: 'application/pdf',
    size: pdfBuffer.byteLength,
    warnings,
  };
}
