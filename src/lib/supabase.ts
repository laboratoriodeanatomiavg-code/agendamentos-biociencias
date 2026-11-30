import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const rawUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const rawAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) as string | undefined;

function isInvalidEnv(val: string | undefined): boolean {
  if (!val) return true;
  const trimmed = val.trim();
  if (!trimmed) return true;
  if (
    trimmed.includes('seu-projeto.supabase.co') ||
    trimmed.includes('sua-chave-') ||
    trimmed === 'MY_SUPABASE_URL'
  ) {
    return true;
  }
  return false;
}

const missingVars: string[] = [];
if (isInvalidEnv(rawUrl)) missingVars.push('VITE_SUPABASE_URL');
if (isInvalidEnv(rawAnonKey)) missingVars.push('VITE_SUPABASE_ANON_KEY');

export const isSupabaseConfigured = missingVars.length === 0;
export const missingSupabaseVars = missingVars;

export const SUPABASE_STORAGE_KEY = 'lab_saude_supabase_session';

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(rawUrl!.trim(), rawAnonKey!.trim(), {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storageKey: SUPABASE_STORAGE_KEY,
        storage: typeof window !== 'undefined' ? window.localStorage : undefined,
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    })
  : null;
