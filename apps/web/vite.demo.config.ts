import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** En local, comme chez l'hébergeur : toute page sous `/demo/` sert la page de la démo. */
function toDemo(req: { url?: string }, _res: unknown, next: () => void) {
  const path = req.url?.split('?')[0] ?? '';
  if (path === '/demo' || (path.startsWith('/demo/') && !path.includes('.'))) {
    req.url = '/demo/index.html';
  }
  next();
}

const demoRoutes: Plugin = {
  name: 'demo-routes',
  configureServer: (server) => void server.middlewares.use(toDemo),
  configurePreviewServer: (server) => void server.middlewares.use(toDemo),
};

/** Le site de présentation et sa démo. Construit à part : l'application n'en dépend pas. */
export default defineConfig({
  root: here('./demo/site'),
  publicDir: here('./demo/public'),
  plugins: [react(), demoRoutes],
  // Une adresse qui n'existe pas : si un appel échappait au serveur en mémoire, il n'irait nulle part.
  define: { 'import.meta.env.VITE_API_URL': JSON.stringify('https://demo.invalid') },
  server: { port: 5180, strictPort: true, fs: { allow: [here('../..')] } },
  preview: { port: 5181, strictPort: true },
  optimizeDeps: { include: ['@iamin/engine'] },
  build: {
    outDir: here('./dist-demo'),
    emptyOutDir: true,
    assetsInlineLimit: 0,
    commonjsOptions: { include: [/node_modules/, /packages[\\/]engine[\\/]dist/] },
    rollupOptions: {
      input: { accueil: here('./demo/site/index.html'), demo: here('./demo/site/demo/index.html') },
    },
  },
});
