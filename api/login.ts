import type { VercelRequest, VercelResponse } from '@vercel/node';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { createAdminSupabase, createAnonSupabase } from './_supabaseAdmin.js';

interface LoginBody {
  action?: 'login' | 'setup-admin';
  nome?: string;
  pin?: string;
}

const DUMMY_HASH = bcrypt.hashSync('dummy_password_for_timing_safety_314159', 10);

function escapeLike(str: string): string {
  return str.replace(/([\\%_])/g, '\\$1');
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  let admin;
  try {
    admin = createAdminSupabase();
  } catch (configErr) {
    return res.status(500).json({
      error: `[Configuração do Servidor] ${configErr instanceof Error ? configErr.message : 'Variáveis do Supabase ausentes ou inválidas.'}`,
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

      const needsSetup = !usersCheck || usersCheck.length === 0;
      return res.status(200).json({ needsSetup });
    }

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({ error: 'Método não permitido.' });
    }

    const body = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as LoginBody;
    const action = body.action === 'setup-admin' ? 'setup-admin' : 'login';
    const pin = String(body.pin || '').trim();

    if (action === 'setup-admin') {
      if (pin.length < 6 || pin.length > 16) {
        return res.status(400).json({ error: 'O PIN deve ter entre 6 e 16 caracteres.' });
      }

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

    // Ação 'login'
    if (pin.length < 4 || pin.length > 16) {
      return res.status(400).json({ error: 'O PIN deve ter entre 4 e 16 caracteres.' });
    }

    const nomeInput = String(body.nome || '').trim();
    if (nomeInput.length < 2 || nomeInput.length > 80) {
      return res.status(401).json({ error: 'Nome ou PIN incorretos.' });
    }

    const nomeChave = nomeInput.toLowerCase().trim().normalize('NFC');
    const ip = String(
      req.headers['x-real-ip'] ||
        (req.headers['x-forwarded-for']
          ? String(req.headers['x-forwarded-for']).split(',')[0].trim()
          : 'unknown')
    );

    // Verificar tentativas (brute force protection)
    const windowStart = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    // Limpar tentativas antigas (> 1 dia)
    await admin.from('login_attempts').delete().lt('created_at', oneDayAgo);

    const { count: nameCount, error: nameErr } = await admin
      .from('login_attempts')
      .select('*', { count: 'exact', head: true })
      .eq('nome_chave', nomeChave)
      .gte('created_at', windowStart);

    if (nameErr) {
      return res.status(500).json({
        error: 'Erro na verificação de tentativas. Execute o script supabase/005_hardening.sql.',
      });
    }

    const { count: ipCount, error: ipErr } = await admin
      .from('login_attempts')
      .select('*', { count: 'exact', head: true })
      .eq('ip', ip)
      .gte('created_at', windowStart);

    if (ipErr) {
      return res.status(500).json({
        error: 'Erro na verificação de tentativas. Execute o script supabase/005_hardening.sql.',
      });
    }

    if ((nameCount ?? 0) >= 8 || (ipCount ?? 0) >= 25) {
      res.setHeader('Retry-After', '900');
      return res.status(429).json({
        error: 'Muitas tentativas incorretas. Aguarde 15 minutos e tente novamente.',
      });
    }

    // Buscar usuário por nome ilike
    const escaped = escapeLike(nomeInput);
    const { data: usersFound, error: fetchError } = await admin
      .from('app_users')
      .select('id, auth_user_id, nome, papel, pin_hash, ativo')
      .ilike('nome', escaped);

    if (fetchError) {
      return res.status(500).json({ error: 'Erro ao validar usuário.' });
    }

    let selectedUser: any = null;
    if (usersFound && usersFound.length > 0) {
      if (usersFound.length === 1) {
        selectedUser = usersFound[0];
      } else {
        const exactMatches = usersFound.filter((u: any) => u.nome === nomeInput);
        if (exactMatches.length === 1) {
          selectedUser = exactMatches[0];
        } else if (exactMatches.length === 0) {
          const ciExact = usersFound.filter(
            (u: any) => u.nome.toLowerCase() === nomeInput.toLowerCase()
          );
          if (ciExact.length === 1) {
            selectedUser = ciExact[0];
          }
        }
      }
    }

    const hashToCompare = selectedUser && selectedUser.pin_hash ? selectedUser.pin_hash : DUMMY_HASH;
    const pinValid = await bcrypt.compare(pin, hashToCompare);

    if (!selectedUser || !selectedUser.ativo || !pinValid) {
      await admin.from('login_attempts').insert({ nome_chave: nomeChave, ip });
      return res.status(401).json({ error: 'Nome ou PIN incorretos.' });
    }

    // Login com PIN válido: apagar falhas anteriores daquele nome_chave
    await admin.from('login_attempts').delete().eq('nome_chave', nomeChave);

    // Consultar expiração e reset pendente do PIN após validação com bcrypt
    const { data: pinStatus, error: pinStatusError } = await admin
      .from('app_users')
      .select('pin_expira_em, pin_reset_pendente')
      .eq('id', selectedUser.id)
      .single();

    if (pinStatusError || !pinStatus) {
      return res.status(500).json({ error: 'Erro ao verificar status do PIN do usuário.' });
    }

    if (pinStatus.pin_reset_pendente === true) {
      return res.status(403).json({
        code: 'PIN_RESET_PENDENTE',
        error: 'Seu PIN foi resetado. Solicite um novo PIN ao administrador.',
      });
    }

    if (pinStatus.pin_expira_em) {
      const pinExpiraMs = new Date(pinStatus.pin_expira_em).getTime();
      if (Number.isFinite(pinExpiraMs) && pinExpiraMs < Date.now()) {
        return res.status(403).json({
          code: 'PIN_EXPIRADO',
          error: 'Seu PIN expirou. Solicite um novo PIN ao administrador.',
        });
      }
    }

    const user = selectedUser;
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
