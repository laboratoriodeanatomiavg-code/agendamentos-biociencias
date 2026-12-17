import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createAdminSupabase, requireAuthenticatedActor } from './_supabaseAdmin.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function handleDeleteUser(req: VercelRequest, res: VercelResponse) {
  const actor = await requireAuthenticatedActor(req);
  if (actor.papel !== 'admin') {
    return res.status(403).json({ error: 'Apenas administradores podem excluir usuários.' });
  }

  const body = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as {
    user_id?: unknown;
    id?: unknown;
  };
  const rawUserId = body.user_id ?? body.id ?? req.query.user_id ?? req.query.id ?? '';
  const userId = String(rawUserId).trim();

  if (!userId) {
    return res.status(400).json({ error: 'ID do usuário (user_id) é obrigatório.' });
  }

  if (!UUID_REGEX.test(userId)) {
    return res.status(400).json({ error: 'ID do usuário inválido.' });
  }

  if (userId === actor.id) {
    return res.status(400).json({
      error: 'Não é possível excluir o próprio usuário administrador autenticado.',
    });
  }

  const admin = createAdminSupabase();

  const { data: target, error: findError } = await admin
    .from('app_users')
    .select('id, auth_user_id, nome, papel, ativo')
    .eq('id', userId)
    .maybeSingle();

  if (findError) {
    return res.status(500).json({
      error: findError.message || 'Erro ao consultar usuário no banco de dados.',
    });
  }

  if (!target) {
    return res.status(404).json({ error: 'Usuário não encontrado.' });
  }

  if (target.papel === 'admin' && target.ativo) {
    const { data: otherAdmins, error: otherAdminErr } = await admin
      .from('app_users')
      .select('id')
      .eq('papel', 'admin')
      .eq('ativo', true)
      .neq('id', userId)
      .limit(1);

    if (otherAdminErr) {
      return res.status(500).json({ error: 'Erro ao verificar administradores ativos.' });
    }

    if (!otherAdmins || otherAdmins.length === 0) {
      return res.status(400).json({ error: 'Não é possível excluir o único administrador ativo.' });
    }
  }

  if (target.auth_user_id) {
    const { error: authDelError } = await admin.auth.admin.deleteUser(target.auth_user_id);
    if (authDelError) {
      const status = (authDelError as { status?: number }).status;
      const isNotFound = status === 404 || /not\s*found/i.test(authDelError.message || '');
      if (!isNotFound) {
        console.error('[delete-user] Erro ao excluir usuário em auth.users:', authDelError);
        return res.status(500).json({
          error: authDelError.message || 'Erro ao excluir usuário da autenticação.',
        });
      }
    }
  }

  const { data: stillExists, error: checkError } = await admin
    .from('app_users')
    .select('id')
    .eq('id', userId)
    .maybeSingle();

  if (checkError) {
    return res.status(500).json({
      error: checkError.message || 'Erro ao verificar remoção em app_users.',
    });
  }

  if (stillExists) {
    const { error: delError } = await admin.from('app_users').delete().eq('id', userId);
    if (delError) {
      console.error('[delete-user] Erro ao excluir registro em public.app_users:', delError);
      return res.status(500).json({
        error: delError.message || 'Erro ao excluir usuário.',
      });
    }
  }

  return res.status(200).json({
    success: true,
    deleted_user_id: userId,
  });
}
