import tailwindcss from '@tailwindcss/postcss';
import vinext from 'vinext';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { handlerFromEnvironment } from './scripts/deepseek-proxy.mjs';

function assistantProxy(environment: NodeJS.ProcessEnv): Plugin {
  const handler = handlerFromEnvironment(environment);
  return {
    name: 'gamescope-deepseek-proxy',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        Promise.resolve(handler(request, response))
          .then((handled) => {
            if (!handled) next();
          })
          .catch(next);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const environment = loadEnv(mode, process.cwd(), 'DEEPSEEK_');
  const assistantEnvironment: NodeJS.ProcessEnv = {
    ...process.env,
    ...environment,
    NODE_ENV: process.env.NODE_ENV ?? mode,
  };
  return {
    css: { postcss: { plugins: [tailwindcss()] } },
    plugins: [assistantProxy(assistantEnvironment), vinext()],
    server: { host: '127.0.0.1', port: 5173 },
  };
});
