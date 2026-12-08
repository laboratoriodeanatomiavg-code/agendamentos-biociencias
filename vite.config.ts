import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import dotenv from 'dotenv';
import fs from 'fs';
import type { IncomingMessage, ServerResponse } from 'http';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

dotenv.config();

/**
 * Adaptador leve apenas para desenvolvimento local (vite dev),
 * executando api/*.ts sem servidor Express contínuo.
 * Em produção, a Vercel executa api/*.ts diretamente como Serverless Functions.
 */
function localVercelApiDevPlugin(): Plugin {
  return {
    name: 'local-vercel-api-dev',
    configureServer(server) {
      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next) => {
        const rawUrl = req.url || '';
        if (!rawUrl.startsWith('/api/')) {
          return next();
        }

        const urlObj = new URL(rawUrl, 'http://localhost:3000');
        const routeName = urlObj.pathname.replace(/^\/api\//, '').replace(/\/+$/, '');
        const handlerPath = path.resolve(__dirname, 'api', `${routeName}.ts`);

        if (!routeName || routeName.includes('..') || !fs.existsSync(handlerPath)) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: 'Endpoint não encontrado.' }));
          return;
        }

        try {
          const chunks: Buffer[] = [];
          await new Promise<void>((resolve, reject) => {
            req.on('data', (chunk: Buffer) => chunks.push(chunk));
            req.on('end', () => resolve());
            req.on('error', reject);
          });

          const rawBody = Buffer.concat(chunks).toString('utf8');
          let parsedBody: unknown = undefined;
          const contentType = String(req.headers['content-type'] || '').toLowerCase();
          if (rawBody && contentType.includes('application/json')) {
            try {
              parsedBody = JSON.parse(rawBody);
            } catch {
              parsedBody = rawBody;
            }
          } else if (rawBody) {
            parsedBody = rawBody;
          }

          const query: Record<string, string> = {};
          urlObj.searchParams.forEach((value, key) => {
            query[key] = value;
          });

          const vercelReq = Object.assign(req, {
            query,
            body: parsedBody,
            cookies: {},
          });

          const vercelRes = Object.assign(res, {
            status(code: number) {
              res.statusCode = code;
              return vercelRes;
            },
            json(payload: unknown) {
              if (!res.headersSent) {
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
              }
              res.end(JSON.stringify(payload));
              return vercelRes;
            },
            send(payload: unknown) {
              if (typeof payload === 'object' && payload !== null && !Buffer.isBuffer(payload)) {
                return vercelRes.json(payload);
              }
              res.end(payload as string | Buffer);
              return vercelRes;
            },
          });

          const mod = await server.ssrLoadModule(`/api/${routeName}.ts`);
          const handler = mod.default;
          if (typeof handler !== 'function') {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ error: 'Handler da API inválido.' }));
            return;
          }

          await handler(vercelReq, vercelRes);
        } catch (err) {
          console.error('[local-api-dev]', err);
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(
              JSON.stringify({
                error: err instanceof Error ? err.message : 'Erro interno na função de API.',
              })
            );
          }
        }
      });
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      localVercelApiDevPlugin(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'logo-uninove.png',
          'logo-uninove.jpg',
          'icone-quadrado.png',
          'apple-touch-icon.png',
          'icon.svg',
          'favicon.ico',
        ],
        devOptions: {
          enabled: true,
          type: 'module',
        },
        manifest: {
          id: '/',
          name: 'Agendamento de Laboratórios de Saúde',
          short_name: 'LabSaúde',
          description:
            'Sistema sincronizado de agendamento de aulas em laboratórios de saúde com importação inteligente de cronogramas e edição em tempo real.',
          theme_color: '#003B6D',
          background_color: '#f8fafc',
          display: 'standalone',
          orientation: 'any',
          scope: '/',
          start_url: '/',
          icons: [
            {
              src: '/logo-uninove.png',
              sizes: '64x64',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/logo-uninove.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/logo-uninove.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/logo-uninove.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: '/logo-uninove.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          cacheId: 'uninove-labsaude-v2',
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          additionalManifestEntries: [
            { url: '/logo-uninove.png', revision: 'v2' },
          ],
        },
      }),
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            supabase: ['@supabase/supabase-js'],
            xlsx: ['xlsx'],
            icons: ['lucide-react'],
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
