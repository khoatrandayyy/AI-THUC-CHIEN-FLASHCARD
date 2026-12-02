import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function localApiDevPlugin(): Plugin {
  return {
    name: 'local-api-generate-cards',
    configureServer(server) {
      server.middlewares.use('/api/generate-cards', async (req, res) => {
        try {
          const env = loadEnv(server.config.mode, process.cwd(), '');
          for (const key of ['GEMINI_API_KEY', 'GEMINI_MODEL', 'AI_ACCESS_CODE']) {
            if (key in env) {
              process.env[key] = env[key];
            }
          }

          const chunks: Buffer[] = [];
          await new Promise<void>((resolve, reject) => {
            req.on('data', (chunk: Buffer) => chunks.push(chunk));
            req.on('end', resolve);
            req.on('error', reject);
          });

          const rawBody = Buffer.concat(chunks).toString('utf8');
          let parsedBody: unknown = {};
          if (rawBody.trim().length > 0) {
            try {
              parsedBody = JSON.parse(rawBody);
            } catch {
              parsedBody = rawBody;
            }
          }

          const vercelReq = Object.assign(req, {
            body: parsedBody,
            query: {},
            cookies: {},
          });

          const vercelRes = {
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
              res.end(typeof payload === 'string' ? payload : JSON.stringify(payload));
              return vercelRes;
            },
          };

          const mod = await server.ssrLoadModule('/api/generate-cards.ts');
          await mod.default(vercelReq, vercelRes);
        } catch (err) {
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
          }
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'Local API middleware error.',
            })
          );
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localApiDevPlugin()],
});
