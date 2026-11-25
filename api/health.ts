import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createAdminSupabase, getServerSupabaseConfig } from './_supabaseAdmin.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ status: 'error', error: 'Método não permitido.' });
  }

  const now = new Date().toISOString();

  try {
    const { keyRole } = getServerSupabaseConfig();
    const admin = createAdminSupabase();
    const { error } = await admin.from('sectors').select('id').limit(1);

    if (error) {
      return res.status(503).json({
        status: 'error',
        db: 'error',
        keyRole,
        detail: error.message || String(error),
        time: now,
      });
    }

    return res.status(200).json({
      status: 'ok',
      db: 'ok',
      keyRole,
      time: now,
    });
  } catch (err) {
    return res.status(503).json({
      status: 'error',
      db: 'error',
      detail: err instanceof Error ? err.message : 'Config error',
      time: now,
    });
  }
}
