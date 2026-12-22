import { SupabaseClient } from '@supabase/supabase-js';
import { Cronograma } from '../types';

export function isCronogramaPdf(
  crono: Pick<Cronograma, 'arquivo_nome' | 'arquivo_path' | 'arquivo_tipo'> | undefined | null
): boolean {
  if (!crono) return false;
  const tipo = (crono.arquivo_tipo || '').toLowerCase();
  const name = (crono.arquivo_nome || crono.arquivo_path || '').toLowerCase();
  return tipo === 'application/pdf' || name.endsWith('.pdf');
}

export function isCronogramaDownloadOnly(
  crono: Pick<Cronograma, 'arquivo_nome' | 'arquivo_path' | 'arquivo_tipo'> | undefined | null
): boolean {
  if (!crono) return false;
  const tipo = (crono.arquivo_tipo || '').toLowerCase();
  const name = (crono.arquivo_nome || crono.arquivo_path || '').toLowerCase();
  return (
    name.endsWith('.doc') ||
    name.endsWith('.docx') ||
    name.endsWith('.xls') ||
    name.endsWith('.xlsx') ||
    tipo.includes('msword') ||
    tipo.includes('wordprocessingml') ||
    tipo.includes('ms-excel') ||
    tipo.includes('spreadsheetml')
  );
}

export async function getCronogramaSignedUrl(
  supabase: SupabaseClient | null,
  crono: Cronograma | undefined,
  forceDownload = false,
  expiresInSeconds = 1800
): Promise<
  | { url: string; shouldDownload: boolean }
  | { errorTitle: string; errorMessage: string }
> {
  if (!supabase) {
    return {
      errorTitle: 'Erro de conexão',
      errorMessage: 'Cliente Supabase não inicializado.',
    };
  }
  if (!crono) {
    return {
      errorTitle: 'Erro',
      errorMessage: 'Cronograma não encontrado.',
    };
  }
  if (!crono.arquivo_path) {
    return {
      errorTitle: 'Arquivo indisponível',
      errorMessage: 'Este cronograma não possui arquivo original no armazenamento.',
    };
  }

  const shouldDownload = forceDownload || isCronogramaDownloadOnly(crono);

  try {
    const { data, error } = await supabase.storage
      .from('cronogramas')
      .createSignedUrl(crono.arquivo_path, expiresInSeconds, {
        // Quando download for false, o Supabase preserva Content-Disposition: inline permitindo iframe no Chrome
        download: shouldDownload ? (crono.arquivo_nome || true) : false,
      });

    if (error || !data?.signedUrl) {
      const rawMsg = error?.message || '';
      console.error('Erro ao gerar URL assinada no Supabase:', {
        error,
        data,
        arquivo_path: crono.arquivo_path,
      });

      const statusCode = (error as { statusCode?: string | number } | null)?.statusCode;
      const errCode = (error as { code?: string } | null)?.code;

      if (
        rawMsg.includes('Object not found') ||
        statusCode === '404' ||
        statusCode === 404 ||
        errCode === 'NoSuchKey'
      ) {
        return {
          errorTitle: 'Arquivo não encontrado no Storage',
          errorMessage: `O arquivo "${crono.arquivo_nome || crono.arquivo_path}" não existe mais no bucket do Supabase.`,
        };
      }

      return {
        errorTitle: 'Erro ao gerar URL no Supabase',
        errorMessage: rawMsg || 'A URL assinada retornou vazia (null).',
      };
    }

    let signedUrl = data.signedUrl;
    if (!shouldDownload && signedUrl.includes('download=')) {
      try {
        const parsed = new URL(signedUrl);
        parsed.searchParams.delete('download');
        signedUrl = parsed.toString();
      } catch {
        // ignore
      }
    }

    return { url: signedUrl, shouldDownload };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    console.error('Exceção ao tentar gerar URL assinada:', err);
    return {
      errorTitle: 'Erro ao abrir cronograma',
      errorMessage: errMsg,
    };
  }
}

export async function openCronogramaFile(
  supabase: SupabaseClient | null,
  crono: Cronograma | undefined,
  forceDownload = false,
  onError?: (title: string, message: string) => void
) {
  const notifyError = (title: string, message: string) => {
    if (onError) {
      onError(title, message);
    } else {
      console.error(`[openCronogramaFile] ${title}: ${message}`);
    }
  };

  if (!supabase) {
    console.error('Supabase client is not initialized.');
    notifyError('Erro de conexão', 'Cliente Supabase não inicializado.');
    return;
  }
  if (!crono) {
    console.error('Cronograma object is missing.');
    notifyError('Erro', 'Cronograma não encontrado.');
    return;
  }
  if (!crono.arquivo_path) {
    console.error('Cronograma arquivo_path is missing:', crono);
    notifyError('Arquivo indisponível', 'Este cronograma não possui arquivo original no armazenamento.');
    return;
  }

  // O Word (.doc/.docx) e planilhas (.xls/.xlsx) não abrem nativamente no navegador, então forçamos o download.
  // O PDF abre no navegador, a menos que o utilizador clique explicitamente em "Baixar".
  const shouldDownload = forceDownload || isCronogramaDownloadOnly(crono);

  // Abre a nova aba de forma síncrona ainda dentro do gesto de clique do usuário
  // para evitar bloqueio de pop-up em celulares (iOS Safari / Android), Chromebooks e PCs.
  // Não passamos 'noopener' na string de features para manter a referência da janela
  // (e definimos opener = null manualmente).
  let preOpenedWindow: Window | null = null;
  if (!shouldDownload && typeof window !== 'undefined') {
    try {
      preOpenedWindow = window.open('', '_blank');
      if (preOpenedWindow) {
        try {
          preOpenedWindow.opener = null;
          preOpenedWindow.document.title = crono.arquivo_nome || 'Abrindo arquivo...';
          preOpenedWindow.document.body.innerHTML =
            '<div style="font-family:system-ui,-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;color:#334155;font-size:14px;">Carregando arquivo...</div>';
        } catch {
          // Ignora caso o acesso ao document da janela filha seja restrito
        }
      }
    } catch {
      preOpenedWindow = null;
    }
  }

  const result = await getCronogramaSignedUrl(supabase, crono, forceDownload, 300);

  if ('errorTitle' in result) {
    if (preOpenedWindow && !preOpenedWindow.closed) {
      try {
        preOpenedWindow.close();
      } catch {
        // ignore
      }
    }
    notifyError(result.errorTitle, result.errorMessage);
    return;
  }

  const urlAssinada = result.url;

  if (result.shouldDownload) {
    const anchor = document.createElement('a');
    anchor.href = urlAssinada;
    anchor.download = crono.arquivo_nome || 'cronograma';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    setTimeout(() => {
      if (anchor.parentNode) {
        anchor.parentNode.removeChild(anchor);
      }
    }, 1000);
  } else if (preOpenedWindow && !preOpenedWindow.closed) {
    preOpenedWindow.location.replace(urlAssinada);
  } else {
    const anchor = document.createElement('a');
    anchor.href = urlAssinada;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    setTimeout(() => {
      if (anchor.parentNode) {
        anchor.parentNode.removeChild(anchor);
      }
    }, 1000);
  }
}