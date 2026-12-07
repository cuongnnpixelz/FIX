import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const chrome = process.env.CHROME_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
if (!chrome) throw Error('Set CHROME_PATH to a Chromium browser executable');
const profile = mkdtempSync(join(tmpdir(), 'sign-tft-browser-'));
const vite = await createServer({ server: { port: 3012, strictPort: true, open: false } });
let browser, socket;
const wait = ms => new Promise(r => setTimeout(r, ms));
async function poll(fn) {
  for (let i = 0; i < 100; i++) { try { const r = await fn(); if (r) return r; } catch {} await wait(100); }
  throw Error('Browser QA timed out');
}
try {
  await vite.listen();
  await poll(async () => (await fetch('http://127.0.0.1:3012/scripts/tft-browser-qa.html')).ok);
  browser = spawn(chrome, ['--headless=new', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  const debugPort = await poll(() => Number(readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]));
  const tabs = await poll(async () => (await fetch(`http://127.0.0.1:${debugPort}/json`)).json());
  socket = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(r => socket.addEventListener('open', r, { once: true }));
  let id = 0; const pending = new Map();
  socket.addEventListener('message', event => {
    const data = JSON.parse(event.data), request = pending.get(data.id);
    if (request) { pending.delete(data.id); data.error ? request.reject(data.error) : request.resolve(data.result); }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    pending.set(++id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params }));
  });
  await send('Page.navigate', { url: 'http://127.0.0.1:3012/scripts/tft-browser-qa.html' });
  const result = await poll(async () => (await send('Runtime.evaluate', { expression: 'window.qaResult', returnByValue: true })).result.value);
  assert(result.pass, result.error); console.log('PASS real Chromium WebGL + JPEG:', JSON.stringify(result.captures));
  await send('Browser.close').catch(() => {});
} finally {
  socket?.close(); browser?.kill(); await vite.close();
  // Only this run's unique temporary profile, never a user's browser profile.
  await wait(500);
  assert.equal(dirname(resolve(profile)), resolve(tmpdir()));
  rmSync(resolve(profile), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
