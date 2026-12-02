import { SupabaseClient } from '@supabase/supabase-js';
import { Cronograma } from '../types';

export async function openCronogramaFile(
  supabase: SupabaseClient | null,
  crono: Cronograma | undefined,
  forceDownload = false
) {
  if (!supabase) {
    console.error('Supabase client is not initialized.');
    alert('Erro: Cliente Supabase não inicializado.');
    return;
  }
  if (!crono) {
    console.error('Cronograma object is missing.');
    alert('Erro: Cronograma não encontrado.');
    return;
  }
  if (!crono.arquivo_path) {
    console.error('Cronograma arquivo_path is missing:', crono);
    alert('Este cronograma não possui arquivo original no armazenamento.');
    return;
  }

  const fileNameLower = (crono.arquivo_nome || crono.arquivo_path).toLowerCase();
  const isDocx = fileNameLower.endsWith('.docx');
  const shouldDownload = forceDownload || isDocx;

  try {
    // Gera URL assinada no momento do clique, sem cache, expiresIn de 300 segundos (5 minutos)
    const { data, error } = await supabase.storage
      .from('cronogramas')
      .createSignedUrl(crono.arquivo_path, 300, {
        download: shouldDownload ? (crono.arquivo_nome || true) : undefined,
      });

    if (error || !data?.signedUrl) {
      const rawMsg = error?.message || '';
      console.error('Erro ao gerar URL assinada no Supabase:', { error, data, arquivo_path: crono.arquivo_path });

      if (rawMsg.includes('Object not found') || (error as any)?.statusCode === '404' || (error as any)?.code === 'NoSuchKey') {
        alert(
          `Arquivo não encontrado no Storage (Object not found).\n\nO arquivo "${crono.arquivo_nome || crono.arquivo_path}" não existe mais no bucket do Supabase (pode ter sido excluído ou o registro está órfão).`
        );
      } else {
        alert(`Erro ao gerar URL no Supabase: ${rawMsg || 'A URL assinada retornou vazia (null).'}`);
      }
      return;
    }

    const urlAssinada = data.signedUrl;

    // Abordagem à prova de falhas para mobile e desktop:
    // Criação de elemento âncora <a> com target="_blank" (ou atributo download para .docx) e acionamento programático (.click()),
    // que é o método mais compatível e menos propenso a bloqueios em navegadores móveis (Safari iOS / Chrome Android).
    const anchor = document.createElement('a');
    anchor.href = urlAssinada;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';

    if (shouldDownload) {
      anchor.download = crono.arquivo_nome || 'cronograma';
    }

    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);

    // Fallback secundário opcional se o navegador bloquear o click programático
    setTimeout(() => {
      try {
        const fallbackWindow = window.open(urlAssinada, '_blank');
        if (fallbackWindow) {
          fallbackWindow.focus();
        }
      } catch {
        // Ignora se bloqueado
      }
    }, 300);

  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    console.error('Exceção ao tentar abrir/baixar cronograma:', err);
    alert(`Erro ao abrir cronograma no navegador: ${errMsg}`);
  }
}
