import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createAdminSupabase } from './_supabaseAdmin.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ status: 'error', error: 'Método não permitido.' });
  }

  const now = new Date().toISOString();

  try {
    const admin = createAdminSupabase();
    const { error } = await admin.from('sectors').select('id').limit(1);

    if (error) {
      console.error('[api/health] DB error:', error);
      return res.status(503).json({
        status: 'error',
        db: 'error',
        time: now,
      });
    }

    return res.status(200).json({
      status: 'ok',
      db: 'ok',
      time: now,
    });
  } catch (err) {
    console.error('[api/health] Exception:', err);
    return res.status(503).json({
      status: 'error',
      db: 'error',
      time: now,
    });
  }
}
