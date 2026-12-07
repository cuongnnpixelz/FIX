import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, delimiter, dirname } from 'node:path';
import { TFTFrameStreamer } from '../src/hardware/tftFrameStreamer.js';

const candidates = [process.env.CXX, 'g++', 'clang++', 'C:/Program Files/CodeBlocks/MinGW/bin/g++.exe'].filter(Boolean);
const compiler = candidates.find(c => spawnSync(c, ['--version'], { windowsHide: true }).status === 0);
if (!compiler) {
  console.log('SKIP native TFT tests: install a C++ compiler or set CXX. Firmware hardware tests are separate.');
  process.exit(0);
}
const dir = mkdtempSync(join(tmpdir(), 'sign-tft-test-'));
try {
  const firmware = readFileSync(new URL('../testmic/testmic.ino', import.meta.url), 'utf8');
  const start = firmware.indexOf('TftResult renderTftJpeg(');
  const end = firmware.indexOf('void tftRenderTask(', start);
  if (start < 0 || end < 0) throw Error('Cannot locate renderer under test');
  writeFileSync(join(dir, 'renderer-under-test.h'), firmware.slice(start, end));
  const packets = [];
  const bridge = { connected: true, setTftStreamer() {}, send: () => true, canSendBinary: () => true,
    sendBinary: p => { packets.push(Buffer.from(p)); return true; } };
  const s = new TFTFrameStreamer({ bridge });
  s.start();
  s.handleReady({ protocol: 2, active: true, sessionId: s.sessionId, maxChunk: 4096, maxFrameSize: 65536 });
  s.sendJpegChunks(Uint8Array.from({ length: 5000 }, (_, i) => i % 251).buffer);
  writeFileSync(join(dir, 'browser-frame.bin'), Buffer.concat(packets));
  const exe = join(dir, process.platform === 'win32' ? 'tft-test.exe' : 'tft-test');
  const args = ['-std=c++17', '-Wall', '-Wextra', '-Werror', '-I', dir,
    resolve('scripts/tft-firmware.test.cpp'), '-o', exe];
  if (process.platform === 'win32') args.push('-static');
  const compiled = spawnSync(compiler, args, { encoding: 'utf8', windowsHide: true });
  if (compiled.status !== 0) throw Error(compiled.stdout + compiled.stderr);
  const result = spawnSync(exe, [join(dir, 'browser-frame.bin')], {
    encoding: 'utf8', windowsHide: true,
    env: { ...process.env, PATH: `${resolve(compiler, '..')}${delimiter}${process.env.PATH}` }
  });
  process.stdout.write(result.stdout || '');
  if (result.status !== 0) throw Error(result.stderr || `Native tests failed: ${result.status}`);
} finally {
  if (dirname(resolve(dir)) !== resolve(tmpdir())) throw Error('Unsafe temporary directory');
  rmSync(dir, { recursive: true, force: true }); // unique directory created by this test
}
