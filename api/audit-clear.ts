import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createAdminSupabase, requireAuthenticatedActor } from './_supabaseAdmin.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'DELETE') {
    res.setHeader('Allow', 'DELETE');
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  try {
    const actor = await requireAuthenticatedActor(req);
    if (actor.papel !== 'admin') {
      return res.status(403).json({
        error: 'Apenas administradores podem limpar o histórico de auditoria.',
      });
    }

    const admin = createAdminSupabase();
    const { error } = await admin
      .from('audit_log')
      .delete()
      .not('id', 'is', null);

    if (error) {
      return res.status(500).json({
        error: error.message || 'Erro ao apagar histórico de auditoria.',
      });
    }

    return res.status(200).json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro interno.';
    if (message.startsWith('UNAUTHENTICATED:')) {
      return res.status(401).json({ error: message.replace('UNAUTHENTICATED:', '') });
    }
    if (message.startsWith('FORBIDDEN:')) {
      return res.status(403).json({ error: message.replace('FORBIDDEN:', '') });
    }
    console.error('[api/audit-clear]', err);
    return res.status(500).json({ error: message });
  }
}
