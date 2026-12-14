import type { VercelRequest, VercelResponse } from '@vercel/node';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { createAdminSupabase, requireAuthenticatedActor } from './_supabaseAdmin.js';

interface CreateUserBody {
  nome?: string;
  papel?: 'admin' | 'coordenador' | 'consulta';
  pin?: string;
}

interface UpdateUserBody {
  id?: string;
  nome?: string;
  papel?: 'admin' | 'coordenador' | 'consulta';
  pin?: string;
  ativo?: boolean;
}

const VALID_ROLES = new Set(['admin', 'coordenador', 'consulta']);

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  try {
    const actor = await requireAuthenticatedActor(req);
    if (actor.papel !== 'admin') {
      return res.status(403).json({ error: 'Apenas administradores podem gerenciar usuários.' });
    }

    const admin = createAdminSupabase();

    if (req.method === 'GET') {
      const { data, error } = await admin
        .from('app_users')
        .select('id, nome, papel, ativo, pin_reset_pendente, pin_expira_em, created_at, updated_at, updated_by')
        .order('nome', { ascending: true });

      if (error) {
        return res.status(500).json({ error: 'Erro ao carregar usuários.' });
      }
      return res.status(200).json({ users: data ?? [] });
    }

    if (req.method === 'POST') {
      const body = (req.body || {}) as CreateUserBody;
      const nome = String(body.nome || '').trim();
      const papel = body.papel;
      const pin = String(body.pin || '').trim();

      if (nome.length < 2 || nome.length > 80) {
        return res.status(400).json({ error: 'Nome deve ter entre 2 e 80 caracteres.' });
      }
      if (!papel || !VALID_ROLES.has(papel)) {
        return res.status(400).json({ error: 'Papel inválido.' });
      }
      if (pin.length < 6 || pin.length > 16) {
        return res.status(400).json({ error: 'PIN deve ter entre 6 e 16 caracteres.' });
      }

      const userId = crypto.randomUUID();
      const syntheticEmail = `u.${userId}@labs.internal`;
      const oneTimePassword = crypto.randomBytes(24).toString('hex');
      const pinHash = await bcrypt.hash(pin, 10);

      const { data: authCreated, error: authError } = await admin.auth.admin.createUser({
        email: syntheticEmail,
        password: oneTimePassword,
        email_confirm: true,
        app_metadata: { app_user_id: userId, papel },
        user_metadata: { nome },
      });

      if (authError || !authCreated.user) {
        return res.status(500).json({
          error: authError?.message || 'Erro ao criar usuário de autenticação.',
        });
      }

      const { data: created, error: insertError } = await admin
        .from('app_users')
        .insert({
          id: userId,
          auth_user_id: authCreated.user.id,
          nome,
          papel,
          pin_hash: pinHash,
          ativo: true,
          pin_reset_pendente: false,
          updated_by: actor.nome,
        })
        .select('id, nome, papel, ativo, pin_reset_pendente, pin_expira_em, created_at, updated_at, updated_by')
        .single();

      if (insertError || !created) {
        await admin.auth.admin.deleteUser(authCreated.user.id);
        const isDuplicate = insertError?.code === '23505';
        return res.status(isDuplicate ? 409 : 500).json({
          error: isDuplicate
            ? 'Já existe um usuário cadastrado com esse nome.'
            : insertError?.message || 'Erro ao cadastrar usuário.',
        });
      }

      return res.status(201).json({ user: created });
    }

    if (req.method === 'PATCH') {
      const body = (req.body || {}) as UpdateUserBody;
      const targetId = String(body.id || '').trim();
      if (!targetId) {
        return res.status(400).json({ error: 'ID do usuário é obrigatório.' });
      }

      const { data: target, error: findError } = await admin
        .from('app_users')
        .select('id, auth_user_id, nome, papel, ativo')
        .eq('id', targetId)
        .maybeSingle();

      if (findError || !target) {
        return res.status(404).json({ error: 'Usuário não encontrado.' });
      }

      const nextRole = body.papel ?? target.papel;
      const nextActive = typeof body.ativo === 'boolean' ? body.ativo : target.ativo;

      if (!VALID_ROLES.has(nextRole)) {
        return res.status(400).json({ error: 'Papel inválido.' });
      }

      // Impedir remoção ou desativação do último admin ativo
      if (target.papel === 'admin' && (nextRole !== 'admin' || !nextActive)) {
        const { data: otherAdmins, error: otherAdminErr } = await admin
          .from('app_users')
          .select('id')
          .eq('papel', 'admin')
          .eq('ativo', true)
          .neq('id', targetId)
          .limit(1);

        if (otherAdminErr || !otherAdmins || otherAdmins.length === 0) {
          return res.status(400).json({
            error: 'Não é possível desativar ou rebaixar o único administrador ativo.',
          });
        }
      }

      const updates: Record<string, unknown> = {
        papel: nextRole,
        ativo: nextActive,
        updated_by: actor.nome,
      };

      if (typeof body.nome === 'string') {
        const cleanNome = body.nome.trim();
        if (cleanNome.length < 2 || cleanNome.length > 80) {
          return res.status(400).json({ error: 'Nome deve ter entre 2 e 80 caracteres.' });
        }
        updates.nome = cleanNome;
      }

      if (typeof body.pin === 'string' && body.pin.trim() !== '') {
        const cleanPin = body.pin.trim();
        if (cleanPin.length < 6 || cleanPin.length > 16) {
          return res.status(400).json({ error: 'PIN deve ter entre 6 e 16 caracteres.' });
        }
        updates.pin_hash = await bcrypt.hash(cleanPin, 10);
        updates.pin_reset_pendente = false;
        updates.pin_expira_em = null;
      }

      const { data: updated, error: updateError } = await admin
        .from('app_users')
        .update(updates)
        .eq('id', targetId)
        .select('id, nome, papel, ativo, pin_reset_pendente, pin_expira_em, created_at, updated_at, updated_by')
        .single();

      if (updateError || !updated) {
        const isDuplicate = updateError?.code === '23505';
        return res.status(isDuplicate ? 409 : 500).json({
          error: isDuplicate
            ? 'Já existe outro usuário com esse nome.'
            : updateError?.message || 'Erro ao atualizar usuário.',
        });
      }

      if (target.auth_user_id) {
        await admin.auth.admin.updateUserById(target.auth_user_id, {
          ban_duration: nextActive ? 'none' : '876000h',
          app_metadata: { app_user_id: target.id, papel: nextRole },
          user_metadata: { nome: updated.nome },
        });
      }

      return res.status(200).json({ user: updated });
    }

    if (req.method === 'DELETE') {
      const targetId = String(req.query.id || req.body?.id || '').trim();
      if (!targetId) {
        return res.status(400).json({ error: 'ID do usuário é obrigatório.' });
      }

      const { data: target, error: findError } = await admin
        .from('app_users')
        .select('id, auth_user_id, nome, papel, ativo')
        .eq('id', targetId)
        .maybeSingle();

      if (findError || !target) {
        return res.status(404).json({ error: 'Usuário não encontrado.' });
      }

      if (target.papel === 'admin') {
        const { data: otherAdmins } = await admin
          .from('app_users')
          .select('id')
          .eq('papel', 'admin')
          .eq('ativo', true)
          .neq('id', targetId)
          .limit(1);

        if (!otherAdmins || otherAdmins.length === 0) {
          return res.status(400).json({ error: 'Não é possível excluir o único administrador ativo.' });
        }
      }

      const { error: delError } = await admin.from('app_users').delete().eq('id', targetId);
      if (delError) {
        return res.status(500).json({ error: delError.message || 'Erro ao excluir usuário.' });
      }

      if (target.auth_user_id) {
        await admin.auth.admin.deleteUser(target.auth_user_id).catch(() => {});
      }

      return res.status(200).json({ success: true });
    }

    res.setHeader('Allow', 'GET, POST, PATCH, DELETE');
    return res.status(405).json({ error: 'Método não permitido.' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro interno.';
    if (message.startsWith('UNAUTHENTICATED:')) {
      return res.status(401).json({ error: message.replace('UNAUTHENTICATED:', '') });
    }
    if (message.startsWith('FORBIDDEN:')) {
      return res.status(403).json({ error: message.replace('FORBIDDEN:', '') });
    }
    console.error('[api/users]', err);
    return res.status(500).json({ error: message });
  }
}
