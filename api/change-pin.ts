import type { VercelRequest, VercelResponse } from '@vercel/node';
import bcrypt from 'bcryptjs';
import { createAdminSupabase } from './_supabaseAdmin.js';

interface ChangePinBody {
  currentPin?: string;
  current_pin?: string;
  pinAtual?: string;
  pin_atual?: string;

  newPin?: string;
  new_pin?: string;
  novoPin?: string;
  novo_pin?: string;

  confirmNewPin?: string;
  confirm_new_pin?: string;
  confirmPin?: string;
  confirmarPin?: string;
  confirmar_pin?: string;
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
    // 1. Validar token de autenticação (Bearer JWT)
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

    // 2. Buscar o usuário correspondente em app_users com base no auth_user_id do token
    const { data: appUser, error: fetchUserError } = await admin
      .from('app_users')
      .select('id, auth_user_id, nome, papel, pin_hash, ativo')
      .eq('auth_user_id', authUserId)
      .maybeSingle();

    if (fetchUserError || !appUser) {
      return res.status(404).json({ error: 'Usuário não encontrado na base de dados.' });
    }

    if (!appUser.ativo) {
      return res.status(403).json({ error: 'Usuário inativo ou desativado pelo administrador.' });
    }

    // 3. Extrair e sanitizar os dados da requisição
    const body = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as ChangePinBody;

    const currentPin = String(
      body.currentPin ?? body.current_pin ?? body.pinAtual ?? body.pin_atual ?? ''
    ).trim();

    const newPin = String(
      body.newPin ?? body.new_pin ?? body.novoPin ?? body.novo_pin ?? ''
    ).trim();

    const confirmNewPin = String(
      body.confirmNewPin ??
        body.confirm_new_pin ??
        body.confirmPin ??
        body.confirmarPin ??
        body.confirmar_pin ??
        ''
    ).trim();

    if (!currentPin) {
      return res.status(400).json({ error: 'Informe o PIN atual.' });
    }

    if (!newPin) {
      return res.status(400).json({ error: 'Informe o novo PIN.' });
    }

    if (newPin.length < 6 || newPin.length > 16) {
      return res.status(400).json({ error: 'O novo PIN deve ter entre 6 e 16 caracteres.' });
    }

    if (confirmNewPin && confirmNewPin !== newPin) {
      return res.status(400).json({ error: 'A confirmação do novo PIN não confere.' });
    }

    if (currentPin === newPin) {
      return res.status(400).json({ error: 'O novo PIN não pode ser igual ao PIN atual.' });
    }

    // 4. Validar se o PIN atual está correto usando bcrypt
    if (!appUser.pin_hash) {
      return res.status(500).json({ error: 'Hash de segurança não configurado para este usuário.' });
    }

    const isCurrentPinValid = await bcrypt.compare(currentPin, appUser.pin_hash);
    if (!isCurrentPinValid) {
      return res.status(400).json({ error: 'PIN atual incorreto.' });
    }

    // 5. Gerar o hash do novo PIN com bcrypt
    const newPinHash = await bcrypt.hash(newPin, 10);

    // 6. Atualizar a coluna pin_hash na tabela app_users (estritamente para o auth_user_id do token)
    const { error: updateError } = await admin
      .from('app_users')
      .update({
        pin_hash: newPinHash,
        pin_reset_pendente: false,
        pin_expira_em: null,
        updated_at: new Date().toISOString(),
        updated_by: appUser.nome,
      })
      .eq('id', appUser.id)
      .eq('auth_user_id', authUserId);

    if (updateError) {
      console.error('[api/change-pin] Erro ao atualizar pin_hash:', updateError);
      return res.status(500).json({ error: 'Erro ao salvar o novo PIN no banco de dados.' });
    }

    return res.status(200).json({
      success: true,
      message: 'PIN alterado com sucesso!',
    });
  } catch (err) {
    console.error('[api/change-pin] Erro interno:', err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro interno ao processar alteração de PIN.',
    });
  }
}
