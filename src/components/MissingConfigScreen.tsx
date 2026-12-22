import { AlertTriangle, Database } from 'lucide-react';
import { missingSupabaseVars } from '../lib/supabase';

export function MissingConfigScreen() {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-lg border border-rose-200 bg-white p-3.5 sm:p-4 shadow-2xs">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-700">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-normal text-rose-700">
              Erro de Ambiente
            </p>
            <h1 className="mt-1 text-base sm:text-lg font-semibold text-slate-900">
              Configuração do Supabase ausente
            </h1>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              O aplicativo não pode iniciar sem conexão real com o banco de dados Supabase. Não há
              dados locais ou modo offline de fallback habilitado.
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-slate-200/80 bg-slate-50 p-2.5 sm:p-3">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-normal text-slate-700">
            <Database className="h-3.5 w-3.5 text-slate-500" />
            Variáveis ausentes ou com valor de exemplo
          </div>
          <ul className="mt-2 space-y-1 font-mono text-xs text-rose-700">
            {missingSupabaseVars.map((varName) => (
              <li key={varName} className="rounded bg-white px-2.5 py-1 border border-rose-200">
                {varName}
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-4 text-xs text-slate-600 space-y-1.5 leading-relaxed">
          <p className="font-semibold text-slate-800">Como resolver:</p>
          <p>
            1. Crie um projeto gratuito no Supabase e execute os 4 scripts da pasta{' '}
            <code className="font-mono bg-slate-100 px-1 py-0.5 rounded">supabase/</code>.
          </p>
          <p>
            2. Configure as variáveis no arquivo{' '}
            <code className="font-mono bg-slate-100 px-1 py-0.5 rounded">.env</code> (local) ou em{' '}
            <strong>Settings → Environment Variables</strong> na Vercel.
          </p>
          <p>3. Reinicie o servidor de desenvolvimento ou refaça o deploy.</p>
        </div>
      </div>
    </div>
  );
}
