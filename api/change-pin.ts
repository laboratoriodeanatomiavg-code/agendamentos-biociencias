import type { VercelRequest, VercelResponse } from '@vercel/node';
import bcrypt from 'bcryptjs';
import { createAdminSupabase } from './_supabaseAdmin.js';

interface ChangePinBody {
  pinAtual?: string;
  pin_atual?: string;
  currentPin?: string;
  current_pin?: string;

  novoPin?: string;
  novo_pin?: string;
  newPin?: string;
  new_pin?: string;

  confirmarPin?: string;
  confirmar_pin?: string;
  confirmNewPin?: string;
  confirm_new_pin?: string;
  confirmPin?: string;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  let admin;
  try {
    admin = createAdminSupabase();
  } catch (configErr) {
    return res.status(500).json({
      error: `[Configuração do Servidor] ${
        configErr instanceof Error ? configErr.message : 'Variáveis do Supabase ausentes ou inválidas.'
      }`,
    });
  }

  try {
    // 1. Validar token JWT do utilizador (via cabeçalho Authorization)
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    if (!token) {
      return res.status(401).json({ error: 'Token de autenticação não fornecido. Faça login novamente.' });
    }

    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) {
      return res.status(401).json({ error: 'Sessão inválida ou expirada. Faça login novamente.' });
    }

    const authUserId = authData.user.id;
    const metaAppUserId = (authData.user.app_metadata?.app_user_id as string) || null;

    // 2. Buscar o registro em app_users correspondente
    let query = admin
      .from('app_users')
      .select('id, auth_user_id, nome, papel, pin_hash, ativo');

    if (metaAppUserId) {
      query = query.or(`auth_user_id.eq.${authUserId},id.eq.${metaAppUserId}`);
    } else {
      query = query.eq('auth_user_id', authUserId);
    }

    const { data: appUsers, error: fetchUserError } = await query.limit(1);
    const appUser = appUsers && appUsers.length > 0 ? appUsers[0] : null;

    if (fetchUserError || !appUser) {
      return res.status(404).json({ error: 'Usuário não encontrado na base de dados.' });
    }

    if (!appUser.ativo) {
      return res.status(403).json({ error: 'Usuário inativo ou desativado pelo administrador.' });
    }

    // 3. Extrair e validar os campos pinAtual e novoPin
    const body = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as ChangePinBody;

    const pinAtual = String(
      body.pinAtual ?? body.pin_atual ?? body.currentPin ?? body.current_pin ?? ''
    ).trim();

    const novoPin = String(
      body.novoPin ?? body.novo_pin ?? body.newPin ?? body.new_pin ?? ''
    ).trim();

    const confirmacao = String(
      body.confirmarPin ??
        body.confirmar_pin ??
        body.confirmNewPin ??
        body.confirm_new_pin ??
        body.confirmPin ??
        ''
    ).trim();

    if (!pinAtual) {
      return res.status(400).json({ error: 'Informe o PIN atual.' });
    }

    if (!novoPin) {
      return res.status(400).json({ error: 'Informe o novo PIN.' });
    }

    // Validar que novoPin tem pelo menos 6 dígitos
    if (novoPin.length < 6 || novoPin.length > 16) {
      return res.status(400).json({ error: 'O novo PIN deve ter pelo menos 6 dígitos.' });
    }

    if (confirmacao && confirmacao !== novoPin) {
      return res.status(400).json({ error: 'A confirmação do novo PIN não confere.' });
    }

    // Validar que não é igual ao PIN atual
    if (pinAtual === novoPin) {
      return res.status(400).json({ error: 'O novo PIN não pode ser igual ao PIN atual.' });
    }

    // 4. Validar o pinAtual contra o pin_hash do utilizador (usando bcrypt)
    if (!appUser.pin_hash) {
      return res.status(500).json({ error: 'Hash de segurança não configurado para este usuário.' });
    }

    const isCurrentPinValid = await bcrypt.compare(pinAtual, appUser.pin_hash);
    if (!isCurrentPinValid) {
      // Se estiver incorreto, retornar erro 400 com a mensagem 'PIN atual incorreto'
      return res.status(400).json({ error: 'PIN atual incorreto' });
    }

    // 5. Gerar o hash do novoPin com bcrypt
    const newPinHash = await bcrypt.hash(novoPin, 10);
    // pin_expira_em = now() + interval '90 days'
    const expiraEm90Dias = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();

    // 6. Atualizar na tabela app_users: pin_hash, pin_reset_pendente = false, pin_expira_em = now() + 90 days, updated_at = now(), updated_by = nome do utilizador
    const { error: updateError } = await admin
      .from('app_users')
      .update({
        pin_hash: newPinHash,
        pin_reset_pendente: false,
        pin_expira_em: expiraEm90Dias,
        updated_at: new Date().toISOString(),
        updated_by: appUser.nome,
      })
      .eq('id', appUser.id);

    if (updateError) {
      console.error('[api/change-pin] Erro ao atualizar pin_hash:', updateError);
      return res.status(500).json({ error: 'Erro ao salvar o novo PIN no banco de dados.' });
    }

    // 7. Retornar sucesso com uma mensagem 'PIN alterado com sucesso'
    return res.status(200).json({
      success: true,
      message: 'PIN alterado com sucesso',
    });
  } catch (err) {
    console.error('[api/change-pin] Erro interno:', err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro interno ao processar alteração de PIN.',
    });
  }
}
