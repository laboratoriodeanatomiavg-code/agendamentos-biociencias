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
  // O Word (.docx) NUNCA abre no navegador, então forçamos o download.
  // O PDF abre no navegador, a menos que o utilizador clique explicitamente em "Baixar".
  const shouldDownload = forceDownload || isDocx;

  try {
    // Gera URL assinada de 5 minutos
    const { data, error } = await supabase.storage
      .from('cronogramas')
      .createSignedUrl(crono.arquivo_path, 300, {
        // AQUI ESTAVA O ERRO: Só passamos o download se shouldDownload for true.
        // Se for false, passamos undefined para o Supabase devolver o link limpo.
        download: shouldDownload ? (crono.arquivo_nome || true) : undefined,
      });

    if (error || !data?.signedUrl) {
      const rawMsg = error?.message || '';
      console.error('Erro ao gerar URL assinada no Supabase:', { error, data, arquivo_path: crono.arquivo_path });

      if (rawMsg.includes('Object not found') || (error as any)?.statusCode === '404' || (error as any)?.code === 'NoSuchKey') {
        alert(
          `Arquivo não encontrado no Storage (Object not found).\n\nO arquivo "${crono.arquivo_nome || crono.arquivo_path}" não existe mais no bucket do Supabase.`
        );
      } else {
        alert(`Erro ao gerar URL no Supabase: ${rawMsg || 'A URL assinada retornou vazia (null).'}`);
      }
      return;
    }

    const urlAssinada = data.signedUrl;

    // Abordagem simplificada: apenas um window.open para visualização ou download
    if (shouldDownload) {
      // Se for download forçado, cria o link <a>
      const anchor = document.createElement('a');
      anchor.href = urlAssinada;
      anchor.download = crono.arquivo_nome || 'cronograma';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
    } else {
      // Se for visualização (PDF), abre numa nova aba diretamente
      window.open(urlAssinada, '_blank');
    }

  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    console.error('Exceção ao tentar abrir/baixar cronograma:', err);
    alert(`Erro ao abrir cronograma no navegador: ${errMsg}`);
  }
}