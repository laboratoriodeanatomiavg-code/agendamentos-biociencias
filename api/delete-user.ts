import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handleDeleteUser } from './_deleteUser.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST' && req.method !== 'DELETE') {
    res.setHeader('Allow', 'POST, DELETE');
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  try {
    return await handleDeleteUser(req, res);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro interno.';
    if (message.startsWith('UNAUTHENTICATED:')) {
      return res.status(401).json({ error: message.replace('UNAUTHENTICATED:', '') });
    }
    if (message.startsWith('FORBIDDEN:')) {
      return res.status(403).json({ error: message.replace('FORBIDDEN:', '') });
    }
    console.error('[api/delete-user]', err);
    return res.status(500).json({ error: message });
  }
}
