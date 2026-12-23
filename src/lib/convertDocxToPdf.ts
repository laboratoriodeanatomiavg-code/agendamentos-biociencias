import type { SupabaseClient } from '@supabase/supabase-js';

export function isWordScheduleFile(file: Pick<File, 'name' | 'type'> | null | undefined): boolean {
  if (!file) return false;
  const lowerName = (file.name || '').trim().toLowerCase();
  const lowerType = (file.type || '').trim().toLowerCase();
  return (
    lowerName.endsWith('.docx') ||
    lowerName.endsWith('.doc') ||
    lowerType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    lowerType === 'application/msword' ||
    lowerType.includes('wordprocessingml')
  );
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',').pop() || '' : result;
      if (!base64) {
        reject(new Error('Falha ao codificar o ficheiro Word para envio.'));
        return;
      }
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Erro ao ler o ficheiro selecionado.'));
    reader.readAsDataURL(file);
  });
}

function base64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function getSupabaseAccessToken(supabase: SupabaseClient): Promise<string> {
  const { data: sessionData } = await supabase.auth.getSession();
  let token = sessionData.session?.access_token;
  if (!token) {
    const { data: refreshData } = await supabase.auth.refreshSession();
    token = refreshData.session?.access_token;
  }
  if (!token) {
    throw new Error('Sessão expirada. Faça login novamente para enviar o cronograma.');
  }
  return token;
}

/**
 * Se o ficheiro for Word (.docx ou .doc), converte-o para PDF via /api/convert-docx
 * antes do envio ao Supabase Storage. Outros formatos (PDF, Excel, etc.) são mantidos intactos.
 */
export async function ensurePdfForWordUpload(
  file: File,
  supabase: SupabaseClient,
  accessToken?: string
): Promise<{ file: File; convertedFromWord: boolean; warnings: string[] }> {
  if (!isWordScheduleFile(file)) {
    return { file, convertedFromWord: false, warnings: [] };
  }

  const token = accessToken || (await getSupabaseAccessToken(supabase));
  const fileBase64 = await fileToBase64(file);

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 55_000);

  try {
    const response = await fetch('/api/convert-docx', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        fileName: file.name,
        mimeType: file.type,
        fileBase64,
      }),
      signal: controller.signal,
    });

    const rawText = await response.text();
    let payload: {
      error?: string;
      fileName?: string;
      mimeType?: string;
      pdfBase64?: string;
      warnings?: string[];
    } = {};

    try {
      payload = JSON.parse(rawText);
    } catch {
      payload = {};
    }

    if (!response.ok || !payload.pdfBase64 || !payload.fileName) {
      throw new Error(
        payload.error ||
          `Falha ao converter "${file.name}" para PDF (HTTP ${response.status}).`
      );
    }

    const pdfBytes = base64ToUint8Array(payload.pdfBase64);
    const pdfFile = new File([pdfBytes], payload.fileName, {
      type: 'application/pdf',
    });

    return {
      file: pdfFile,
      convertedFromWord: true,
      warnings: Array.isArray(payload.warnings) ? payload.warnings : [],
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`Tempo esgotado ao converter "${file.name}" para PDF. Tente novamente.`);
    }
    throw err;
  } finally {
    window.clearTimeout(timeoutId);
  }
}
