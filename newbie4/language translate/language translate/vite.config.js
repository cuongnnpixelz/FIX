import { defineConfig, loadEnv } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { createHybridApi } from './server/hybridApi.js';

export default defineConfig(({ mode }) => {
  const isHttps = process.argv.includes('--https') || process.env.HTTPS === 'true';
  return {
    build: {
      rollupOptions: { input: { main: 'index.html', animationLab: 'asl-animation-lab.html' } }
    },
    plugins: [
      isHttps ? basicSsl() : null,
      {
        name: 'sign-studio-hybrid',
        configureServer(server) {
          server.middlewares.use(createHybridApi({ env: { ...loadEnv(mode, process.cwd(), ''), ...process.env } }));
        },
        configurePreviewServer(server) {
          server.middlewares.use(createHybridApi({ env: { ...loadEnv(mode, process.cwd(), ''), ...process.env } }));
        }
      }
    ].filter(Boolean),
    server: {
      port: 3001,
      strictPort: true,
      open: false,
      host: '0.0.0.0',
      allowedHosts: ['.trycloudflare.com', ...(process.env.ALLOWED_HOSTS || '').split(',').filter(Boolean)]
    },
    preview: {
      host: '0.0.0.0',
      allowedHosts: ['.trycloudflare.com', ...(process.env.ALLOWED_HOSTS || '').split(',').filter(Boolean)]
    }
  };
});
