import type { VercelRequest, VercelResponse } from '@vercel/node';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { createAdminSupabase, createAnonSupabase } from './_supabaseAdmin.js';

interface LoginBody {
  action?: 'login' | 'setup-admin';
  userId?: string;
  nome?: string;
  pin?: string;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  let admin;
  try {
    admin = createAdminSupabase();
  } catch (configErr) {
    return res.status(500).json({
      error: `[Configuração Vercel] ${configErr instanceof Error ? configErr.message : 'Variáveis do Supabase ausentes ou inválidas.'}`,
    });
  }

  try {
    if (req.method === 'GET') {
      const { data: usersCheck, error: countError, status, statusText } = await admin
        .from('app_users')
        .select('id')
        .limit(1);

      if (countError) {
        const isPermDenied =
          countError.code === '42501' ||
          String(countError.message || '').toLowerCase().includes('permission denied');
        return res.status(500).json({
          error: isPermDenied
            ? `[Permissão negada no Supabase] Execute novamente o script atualizado supabase/002_rls.sql (com os comandos GRANT para service_role e authenticated) no SQL Editor do Supabase.`
            : `[Supabase DB Error ${status} ${statusText}] ${countError.message || JSON.stringify(countError)}`,
        });
      }

      if (!usersCheck || usersCheck.length === 0) {
        return res.status(200).json({ needsSetup: true, users: [] });
      }

      const { data: users, error: listError, status: listStatus } = await admin
        .from('app_users')
        .select('id, nome, papel')
        .eq('ativo', true)
        .order('nome', { ascending: true });

      if (listError) {
        return res.status(500).json({
          error: `[Supabase DB Error ${listStatus}] ${listError.message || 'Erro ao carregar lista de usuários.'}`,
        });
      }

      return res.status(200).json({
        needsSetup: false,
        users: users ?? [],
      });
    }

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({ error: 'Método não permitido.' });
    }

    const body = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as LoginBody;
    const action = body.action === 'setup-admin' ? 'setup-admin' : 'login';
    const pin = String(body.pin || '').trim();

    if (pin.length < 4 || pin.length > 16) {
      return res.status(400).json({ error: 'O PIN deve ter entre 4 e 16 caracteres.' });
    }

    if (action === 'setup-admin') {
      const nome = String(body.nome || '').trim();
      if (nome.length < 2 || nome.length > 80) {
        return res.status(400).json({ error: 'Informe um nome válido (mínimo 2 caracteres).' });
      }

      const { data: existingUsers, error: countError } = await admin
        .from('app_users')
        .select('id')
        .limit(1);

      if (countError) {
        return res.status(500).json({
          error: countError.message || 'Erro ao verificar usuários existentes.',
        });
      }

      if (existingUsers && existingUsers.length > 0) {
        return res.status(403).json({ error: 'O administrador inicial já foi cadastrado.' });
      }

      const userId = crypto.randomUUID();
      const syntheticEmail = `u.${userId}@labs.internal`;
      const oneTimePassword = crypto.randomBytes(24).toString('hex');
      const pinHash = await bcrypt.hash(pin, 10);

      const { data: createdAuth, error: authCreateError } = await admin.auth.admin.createUser({
        email: syntheticEmail,
        password: oneTimePassword,
        email_confirm: true,
        app_metadata: { app_user_id: userId, papel: 'admin' },
        user_metadata: { nome },
      });

      if (authCreateError || !createdAuth.user) {
        return res.status(500).json({
          error: authCreateError?.message || 'Falha ao criar credencial de autenticação.',
        });
      }

      const { data: insertedUser, error: insertError } = await admin
        .from('app_users')
        .insert({
          id: userId,
          auth_user_id: createdAuth.user.id,
          nome,
          papel: 'admin',
          pin_hash: pinHash,
          ativo: true,
          updated_by: nome,
        })
        .select('id, nome, papel')
        .single();

      if (insertError || !insertedUser) {
        await admin.auth.admin.deleteUser(createdAuth.user.id);
        return res.status(500).json({
          error: insertError?.message || 'Falha ao registrar primeiro administrador.',
        });
      }

      const anon = createAnonSupabase();
      const { data: signInData, error: signInError } = await anon.auth.signInWithPassword({
        email: syntheticEmail,
        password: oneTimePassword,
      });

      if (signInError || !signInData.session) {
        return res.status(500).json({
          error: signInError?.message || 'Administrador criado, mas falhou ao iniciar sessão.',
        });
      }

      return res.status(201).json({
        session: {
          access_token: signInData.session.access_token,
          refresh_token: signInData.session.refresh_token,
          expires_at: signInData.session.expires_at,
        },
        user: insertedUser,
      });
    }

    // Fluxo padrão de login por userId + PIN
    const userId = String(body.userId || '').trim();
    if (!userId) {
      return res.status(400).json({ error: 'Selecione o usuário antes de entrar.' });
    }

    const { data: user, error: fetchError } = await admin
      .from('app_users')
      .select('id, auth_user_id, nome, papel, pin_hash, ativo')
      .eq('id', userId)
      .maybeSingle();

    if (fetchError) {
      return res.status(500).json({ error: 'Erro ao validar usuário.' });
    }

    if (!user || !user.ativo) {
      return res.status(401).json({ error: 'Usuário não encontrado ou desativado.' });
    }

    const pinValid = await bcrypt.compare(pin, user.pin_hash);
    if (!pinValid) {
      return res.status(401).json({ error: 'PIN incorreto.' });
    }

    const oneTimePassword = crypto.randomBytes(24).toString('hex');
    let syntheticEmail = `u.${user.id}@labs.internal`;
    let authUserId = user.auth_user_id as string | null;

    if (authUserId) {
      const { data: existingAuth, error: getAuthError } = await admin.auth.admin.getUserById(
        authUserId
      );
      if (getAuthError || !existingAuth.user) {
        authUserId = null;
      } else {
        syntheticEmail = existingAuth.user.email || syntheticEmail;
        const { error: updateAuthError } = await admin.auth.admin.updateUserById(authUserId, {
          password: oneTimePassword,
          email_confirm: true,
          ban_duration: 'none',
          app_metadata: { app_user_id: user.id, papel: user.papel },
          user_metadata: { nome: user.nome },
        });
        if (updateAuthError) {
          return res.status(500).json({ error: 'Falha ao atualizar sessão do usuário.' });
        }
      }
    }

    if (!authUserId) {
      const { data: createdAuth, error: createAuthError } = await admin.auth.admin.createUser({
        email: syntheticEmail,
        password: oneTimePassword,
        email_confirm: true,
        app_metadata: { app_user_id: user.id, papel: user.papel },
        user_metadata: { nome: user.nome },
      });

      if (createAuthError || !createdAuth.user) {
        return res.status(500).json({
          error: createAuthError?.message || 'Falha ao provisionar autenticação.',
        });
      }

      authUserId = createdAuth.user.id;
      await admin.from('app_users').update({ auth_user_id: authUserId }).eq('id', user.id);
    }

    const anon = createAnonSupabase();
    const { data: signInData, error: signInError } = await anon.auth.signInWithPassword({
      email: syntheticEmail,
      password: oneTimePassword,
    });

    if (signInError || !signInData.session) {
      return res.status(500).json({
        error: signInError?.message || 'Erro ao gerar sessão autenticada.',
      });
    }

    return res.status(200).json({
      session: {
        access_token: signInData.session.access_token,
        refresh_token: signInData.session.refresh_token,
        expires_at: signInData.session.expires_at,
      },
      user: {
        id: user.id,
        nome: user.nome,
        papel: user.papel,
      },
    });
  } catch (err) {
    console.error('[api/login]', err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro interno no serviço de autenticação.',
    });
  }
}
