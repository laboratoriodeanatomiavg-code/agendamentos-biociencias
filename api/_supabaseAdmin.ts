import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { VercelRequest } from '@vercel/node';
import dotenv from 'dotenv';

try {
  dotenv.config();
  dotenv.config({ path: '.env.local' });
} catch {
  // Ignora se não puder ler arquivos .env no ambiente de produção da Vercel
}

function cleanEnv(val: string | undefined): string {
  if (!val) return '';
  return val.trim().replace(/^["']|["']$/g, '').trim();
}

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
  const url = cleanEnv(
    process.env.SUPABASE_URL ||
    process.env.SUPABASE_PROJECT_URL ||
    process.env.URL_SUPABASE ||
    process.env.VITE_SUPABASE_URL
  ).replace(/\/+$/, '');

  const serviceRoleKey = cleanEnv(
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    process.env.SUPABASE_ADMIN_KEY
  );

  const anonKey = cleanEnv(
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_PUBLIC_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    serviceRoleKey
  );

  if (!url || isPlaceholder(url) || !serviceRoleKey || isPlaceholder(serviceRoleKey)) {
    throw new Error(
      'Configuração do Supabase ausente no servidor. Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY nas variáveis de ambiente da Vercel.'
    );
  }

  if (!url.startsWith('https://') && !url.startsWith('http://localhost')) {
    throw new Error(`SUPABASE_URL inválida ("${url}"). Deve começar com https://`);
  }

  if (serviceRoleKey.length < 20) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY parece inválida ou incompleta.');
  }

  const keyRole = detectKeyRole(serviceRoleKey);
  if (keyRole === 'sb_publishable' || keyRole === 'jwt:anon') {
    throw new Error(
      'A variável SUPABASE_SERVICE_ROLE_KEY está configurada com uma chave pública (anon/publishable). Use a chave secreta (service_role ou sb_secret_...).'
    );
  }

  return {
    url,
    serviceRoleKey,
    anonKey,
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

  console.log(`[requireAuthenticatedActor] Authorization header presente: ${Boolean(authHeader)}, token length: ${token.length}`);

  if (!token) {
    throw new Error('UNAUTHENTICATED:Token de sessão ausente.');
  }

  const admin = createAdminSupabase();
  const { data: authData, error: authError } = await admin.auth.getUser(token);
  if (authError || !authData.user) {
    console.error('[requireAuthenticatedActor] Erro ao validar token com Supabase Auth:', authError);
    throw new Error('UNAUTHENTICATED:Sessão inválida ou expirada.');
  }

  const { data: appUser, error: userError } = await admin
    .from('app_users')
    .select('id, auth_user_id, nome, papel, ativo')
    .eq('auth_user_id', authData.user.id)
    .maybeSingle();

  if (userError || !appUser || !appUser.ativo) {
    console.error('[requireAuthenticatedActor] Usuário não encontrado em app_users ou inativo:', userError);
    throw new Error('FORBIDDEN:Usuário inativo ou sem permissão de acesso.');
  }

  return appUser as AuthenticatedActor;
}
