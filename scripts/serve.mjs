// Dependency-free local static server. Serves only dist/client, never source files.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { spawn } from 'node:child_process';
import { handlerFromEnvironment } from './deepseek-proxy.mjs';
const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../dist/client',
);
if (!existsSync(path.join(root, 'index.html'))) {
  console.error(
    'Missing dist/client/index.html. Run npm ci, then npm run build.',
  );
  process.exit(1);
}
const arg = process.argv.find((a) => a.startsWith('--port='));
let port = arg ? Number(arg.split('=')[1]) : 8765;
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw Error('Invalid port');
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.rsc': 'text/x-component',
};
const cache = new Map();
const assistant = handlerFromEnvironment();
const server = http.createServer(async (req, res) => {
  if (await assistant(req, res)) return;
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(405);
    res.end();
    return;
  }
  try {
    const pathname = decodeURIComponent(
      new URL(req.url, 'http://localhost').pathname,
    );
    const file = path.resolve(
      root,
      '.' + pathname + (pathname.endsWith('/') ? 'index.html' : ''),
    );
    if (!file.startsWith(root + path.sep)) {
      res.writeHead(403);
      res.end();
      return;
    }
    const info = await stat(file);
    if (!info.isFile()) throw Error('Not a file');
    const ext = path.extname(file),
      type = mime[ext] || 'application/octet-stream';
    let bytes = cache.get(file);
    if (!bytes) {
      bytes = await readFile(file);
      cache.set(file, bytes);
    }
    const compress =
      String(req.headers['accept-encoding']).includes('gzip') &&
      /text|json|javascript|svg/.test(type);
    let body = bytes;
    if (compress) {
      const key = file + '.gzip';
      body = cache.get(key);
      if (!body) {
        body = gzipSync(bytes);
        cache.set(key, body);
      }
    }
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': body.length,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      ...(compress
        ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' }
        : {}),
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('File not found / 文件不存在');
  }
});
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE' && port < 8775) {
    port++;
    server.listen(port, '127.0.0.1');
  } else {
    console.error(err.message);
    process.exit(1);
  }
});
server.on('listening', () => {
  const url = 'http://127.0.0.1:' + port;
  console.log(
    '\nGameScope is ready: ' +
      url +
      '\nAI assistant: ' +
      (process.env.DEEPSEEK_API_KEY
        ? 'enabled'
        : 'disabled (add DEEPSEEK_API_KEY to .env; charts remain available)') +
      '\nKeep this window open. Press Ctrl+C to stop.',
  );
  if (process.argv.includes('--open')) {
    if (process.platform === 'win32')
      spawn('cmd.exe', ['/c', 'start', '', url], {
        windowsHide: true,
        stdio: 'ignore',
      });
    else if (process.platform === 'darwin')
      spawn('open', [url], { stdio: 'ignore' });
    else spawn('xdg-open', [url], { stdio: 'ignore' });
  }
});
server.listen(port, '127.0.0.1');
