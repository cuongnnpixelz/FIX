// Serve the mobile app over HTTPS tunnel so mobile browsers (Safari / Chrome) get full microphone access.
import http from 'node:http';
import { createReadStream, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join, resolve, extname } from 'node:path';
import { createInterface } from 'node:readline';

const dist = resolve('dist');
const publicDir = resolve('public');
mkdirSync(publicDir, { recursive: true });

// Check if Vite or another server is already running on port 3001
async function isPortOpen(port) {
  return new Promise(res => {
    const s = http.get(`http://127.0.0.1:${port}/`, () => res(true));
    s.on('error', () => res(false));
    s.setTimeout(1000, () => { s.destroy(); res(false); });
  });
}

const viteRunning = await isPortOpen(3001);
let targetPort = 3001;
let localServer = null;

if (!viteRunning) {
  if (!existsSync(join(dist, 'index.html'))) {
    console.log('Chưa build dist, đang chạy npm run build...');
    const { execSync } = await import('node:child_process');
    execSync('npm run build', { stdio: 'inherit' });
  }

  const types = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
    '.glb': 'model/gltf-binary', '.fbx': 'application/octet-stream', '.json': 'application/json', '.png': 'image/png'
  };
  const files = new Map();
  for (const entry of readdirSync(dist, { recursive: true })) {
    const name = entry.replaceAll('\\', '/');
    if (types[extname(name)] && statSync(join(dist, entry)).isFile()) {
      files.set('/' + name, join(dist, entry));
    }
  }

  localServer = http.createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const path = (req.url || '/').split('?')[0];
    const file = files.get(path === '/' ? '/index.html' : path);
    if (!file || !['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' });
    if (req.method === 'HEAD') {
      res.end();
    } else {
      createReadStream(file).pipe(res);
    }
  });

  await new Promise((ok, fail) => localServer.once('error', fail).listen(0, '127.0.0.1', ok));
  targetPort = localServer.address().port;
  console.log(`Đang chạy máy chủ tệp tĩnh tại cổng ${targetPort}`);
} else {
  console.log(`Đã phát hiện máy chủ Vite đang chạy ở cổng 3001, kết nối Cloudflare Tunnel vào cổng 3001.`);
}

const tunnel = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--protocol', 'http2', '--url',
  'http://127.0.0.1:' + targetPort], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });

let publicOrigin = null;

function announce(line) {
  const origin = line.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/i)?.[0];
  if (publicOrigin || !origin) return;
  publicOrigin = origin;

  const discoveryData = JSON.stringify({ available: true, url: origin });
  try { writeFileSync(join(publicDir, 'mobile-mic.json'), discoveryData); } catch {}
  if (existsSync(dist)) {
    try { writeFileSync(join(dist, 'mobile-mic.json'), discoveryData); } catch {}
  }

  const htmlContent = `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Micro · Sign Studio</title>
<style>body{font:18px/1.5 system-ui,sans-serif;max-width:32rem;margin:10vh auto;padding:1.5rem;color:#1e293b;text-align:center}
.btn{display:inline-block;background:#0284c7;color:white;padding:.85rem 1.4rem;border-radius:.6rem;text-decoration:none;font-weight:600;margin-top:1rem}
.card{background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:2rem}
</style>
<div class="card">
<h1>🎙️ Micro Sign Studio</h1>
<p>Phiên bản kết nối HTTPS an toàn qua Cloudflare Tunnel. Trình duyệt Safari và Chrome trên điện thoại có thể bật micro trực tiếp.</p>
<a class="btn" href="${origin}/?phoneMic=vi-VN">Mở Sign Studio Tiếng Việt</a>
<br><br>
<a style="color:#64748b;font-size:14px" href="${origin}/?phoneMic=en-US">Open in English</a>
</div></html>`;

  try { writeFileSync(join(publicDir, 'mobile-mic.html'), htmlContent); } catch {}
  if (existsSync(dist)) {
    try { writeFileSync(join(dist, 'mobile-mic.html'), htmlContent); } catch {}
  }

  console.log('\n======================================================');
  console.log('🎉 ĐƯỜNG DẪN HTTPS CHO ĐIỆN THOẠI ĐÃ SẴN SÀNG!');
  console.log('Mở đường dẫn này trên điện thoại (Safari hoặc Chrome):');
  console.log(`👉 ${origin}/?phoneMic=vi-VN`);
  console.log('======================================================\n');
}

for (const pipe of [tunnel.stdout, tunnel.stderr]) {
  createInterface({ input: pipe }).on('line', announce);
}

function cleanUp() {
  try { rmSync(join(publicDir, 'mobile-mic.json'), { force: true }); } catch {}
  try { rmSync(join(publicDir, 'mobile-mic.html'), { force: true }); } catch {}
  if (existsSync(dist)) {
    try { rmSync(join(dist, 'mobile-mic.json'), { force: true }); } catch {}
    try { rmSync(join(dist, 'mobile-mic.html'), { force: true }); } catch {}
  }
}

process.on('exit', () => {
  tunnel.kill();
  if (localServer) localServer.close();
  cleanUp();
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => process.exit(0));
}

tunnel.on('error', err => {
  console.error('Cloudflare Tunnel Error:', err.message);
  process.exit(1);
});

tunnel.on('exit', code => {
  console.log('Cloudflare Tunnel đã dừng.');
  process.exit(code ?? 0);
});
