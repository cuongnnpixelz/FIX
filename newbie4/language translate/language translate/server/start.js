import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { createHybridApi } from './hybridApi.js';

const root = resolve('dist');
const host = process.env.HOST || '127.0.0.1';
const password = process.env.APP_PASSWORD;
if (!['127.0.0.1', 'localhost', '::1'].includes(host) && !password) throw Error('Set APP_PASSWORD before exposing the server to a network.');
const expected = Buffer.from('Basic ' + Buffer.from(`${process.env.APP_USERNAME || 'signstudio'}:${password}`).toString('base64'));
const api = createHybridApi();
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  if (password) {
    const actual = Buffer.from(req.headers.authorization || '');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Sign Studio", charset="UTF-8"' }); res.end('Authentication required'); return;
    }
  }
  await api(req, res, async () => {
    try {
      if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405); res.end(); return; }
      const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const file = resolve(root, '.' + (path === '/' ? '/index.html' : path));
      if (!file.startsWith(root + sep) || !(await stat(file)).isFile()) throw Error('Not found');
      const data = await readFile(file);
      res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Content-Length': data.length });
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch { res.writeHead(404); res.end('Not found'); }
  });
});
server.requestTimeout = 45000;
server.headersTimeout = 15000;
server.listen(Number(process.env.PORT || 3001), host, () => console.log(`Sign Studio: http://${host}:${server.address().port}`));
