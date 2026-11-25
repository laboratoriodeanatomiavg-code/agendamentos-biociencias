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

function detectKeyRole(key: string): string {
  if (key.startsWith('sb_secret_')) return 'sb_secret';
  if (key.startsWith('sb_publishable_')) return 'sb_publishable';
  const parts = key.split('.');
  if (parts.length === 3 && key.startsWith('eyJ')) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
        role?: string;
      };
      return payload.role ? `jwt:${payload.role}` : 'jwt:unknown';
    } catch {
      return 'jwt:invalid';
    }
  }
  return 'unknown';
}

export function getServerSupabaseConfig(): {
  url: string;
  serviceRoleKey: string;
  anonKey: string;
  keyRole: string;
} {
  const url = process.env.SUPABASE_URL || process.env.URL_SUPABASE || process.env.VITE_SUPABASE_URL || '';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || serviceRoleKey;

  if (isPlaceholder(url) || isPlaceholder(serviceRoleKey)) {
    throw new Error(
      'Configuração do Supabase ausente no servidor (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY ou SUPABASE_SECRET_KEY).'
    );
  }

  const trimmedUrl = url.trim().replace(/\/+$/, '');
  if (!trimmedUrl.startsWith('https://')) {
    throw new Error(`SUPABASE_URL inválida ("${trimmedUrl}"). Deve começar com https://`);
  }

  const trimmedKey = serviceRoleKey.trim();
  if (trimmedKey.length < 20) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY parece inválida ou incompleta.');
  }

  const keyRole = detectKeyRole(trimmedKey);
  if (keyRole === 'sb_publishable' || keyRole === 'jwt:anon') {
    throw new Error(
      'A variável SUPABASE_SERVICE_ROLE_KEY está configurada com uma chave pública (anon/publishable). Use a chave secreta (service_role ou sb_secret_...).'
    );
  }

  return {
    url: trimmedUrl,
    serviceRoleKey: trimmedKey,
    anonKey: anonKey.trim(),
    keyRole,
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
