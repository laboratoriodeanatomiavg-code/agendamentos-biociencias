import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { VercelRequest } from '@vercel/node';

function isPlaceholder(val: string | undefined): boolean {
  if (!val) return true;
  const trimmed = val.trim();
  if (!trimmed) return true;
  return (
    trimmed.includes('seu-projeto.supabase.co') ||
    trimmed.includes('sua-chave-') ||
    trimmed === 'MY_SUPABASE_URL'
  );
}

export function getServerSupabaseConfig(): {
  url: string;
  serviceRoleKey: string;
  anonKey: string;
} {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY || serviceRoleKey;

  if (isPlaceholder(url) || isPlaceholder(serviceRoleKey)) {
    throw new Error(
      'Configuração do Supabase ausente no servidor (SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY).'
    );
  }

  return {
    url: url.trim(),
    serviceRoleKey: serviceRoleKey.trim(),
    anonKey: anonKey.trim(),
  };
}

export function createAdminSupabase(): SupabaseClient {
  const { url, serviceRoleKey } = getServerSupabaseConfig();
  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function createAnonSupabase(): SupabaseClient {
  const { url, anonKey } = getServerSupabaseConfig();
  return createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export interface AuthenticatedActor {
  id: string;
  auth_user_id: string;
  nome: string;
  papel: 'admin' | 'coordenador' | 'consulta';
  ativo: boolean;
}

export async function requireAuthenticatedActor(
  req: VercelRequest
): Promise<AuthenticatedActor> {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!token) {
    throw new Error('UNAUTHENTICATED:Token de sessão ausente.');
  }

  const admin = createAdminSupabase();
  const { data: authData, error: authError } = await admin.auth.getUser(token);
  if (authError || !authData.user) {
    throw new Error('UNAUTHENTICATED:Sessão inválida ou expirada.');
  }

  const { data: appUser, error: userError } = await admin
    .from('app_users')
    .select('id, auth_user_id, nome, papel, ativo')
    .eq('auth_user_id', authData.user.id)
    .maybeSingle();

  if (userError || !appUser || !appUser.ativo) {
    throw new Error('FORBIDDEN:Usuário inativo ou sem permissão de acesso.');
  }

  return appUser as AuthenticatedActor;
}
