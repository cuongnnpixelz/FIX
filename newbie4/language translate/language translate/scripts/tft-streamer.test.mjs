import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TFTFrameStreamer, TFT_HEADER_SIZE, TFT_PROTOCOL_VERSION } from '../src/hardware/tftFrameStreamer.js';
import { ESP32Bridge } from '../src/hardware/esp32Bridge.js';

function fixture() {
  let now = 0;
  const messages = [], packets = [], stats = [], errors = [];
  const bridge = { connected: true, bufferedAmount: 0, allow: true,
    setTftStreamer() {}, send(m) { messages.push(m); return this.connected; },
    canSendBinary(n) { return this.connected && this.allow && this.bufferedAmount + n <= 81920; },
    sendBinary(b) { packets.push(b); return this.connected; }, disconnect() { this.connected = false; }
  };
  const s = new TFTFrameStreamer({ bridge, now: () => now, onStats: x => stats.push(x), onError: x => errors.push(x) });
  const ready = () => s.handleReady({ protocol: 2, sessionId: s.sessionId, active: true, maxChunk: 4096, maxFrameSize: 65536 });
  const ack = (extra = {}) => s.handleAck({ sessionId: s.sessionId, frameId: s.pendingAck?.frameId, renderMs: 42, ...extra });
  s.start(); ready();
  return { s, bridge, messages, packets, stats, errors, ready, ack, tick: ms => { now += ms; } };
}

test('one in-flight frame; exact session/frame ACK; duplicate and stale ACKs ignored', () => {
  const f = fixture(), { s, packets, ack } = f;
  assert(s.sendJpegChunks(new ArrayBuffer(5000)));
  assert.equal(packets.length, 2);
  assert(!s.sendJpegChunks(new ArrayBuffer(1)));
  ack({ frameId: 999 }); ack({ sessionId: s.sessionId - 1 });
  assert.equal(s.state, 'WAITING_ACK');
  f.tick(50); ack();
  assert.equal(s.state, 'READY'); assert.equal(s.counts.acked, 1);
  assert.equal(s.timings.ackRttMs, 50);
  ack({ frameId: 1 }); assert.equal(s.counts.acked, 1);
  s.sendJpegChunks(new ArrayBuffer(1));
  ack({ frameId: 1 }); assert.equal(s.state, 'WAITING_ACK');
});

test('wire header v2 and negotiated payload chunks', () => {
  const { s, packets } = fixture();
  s.chunkSize = 1024;
  const data = Uint8Array.from({ length: 2500 }, (_, i) => i % 251);
  s.sendJpegChunks(data.buffer);
  assert.equal(TFT_HEADER_SIZE, 20); assert.equal(TFT_PROTOCOL_VERSION, 2);
  const reassembled = [];
  packets.forEach((packet, i) => {
    const v = new DataView(packet);
    assert.equal(v.getUint16(0, false), 0x5446);
    assert.equal(v.getUint8(2), 2); assert.equal(v.getUint8(3), 1);
    assert.equal(v.getUint32(4, true), 1); assert.equal(v.getUint16(8, true), i);
    assert.equal(v.getUint16(10, true), 3); assert.equal(v.getUint32(12, true), 2500);
    assert.equal(v.getUint32(16, true), s.sessionId);
    reassembled.push(...new Uint8Array(packet, 20));
  });
  assert.deepEqual(new Uint8Array(reassembled), data);
});

test('wire header v1 compatibility mode and un-sessioned ACK', () => {
  let now = 0;
  const packets = [];
  const bridge = { connected: true, bufferedAmount: 0,
    setTftStreamer() {}, send() { return true; },
    canSendBinary(n) { return this.bufferedAmount + n <= 81920; },
    sendBinary(b) { packets.push(b); return true; }
  };
  const s = new TFTFrameStreamer({ bridge, now: () => now });
  s.start();
  assert.equal(s.state, 'STARTING');
  // Older firmware sends tft_ready without protocol/session on connect
  s.handleReady({ width: 320, height: 240, maxChunk: 1024 });
  assert.equal(s.state, 'READY');
  assert.equal(s.protocolVersion, 1);
  assert.equal(s.headerSize, 16);

  const data = Uint8Array.from({ length: 2500 }, (_, i) => i % 251);
  s.sendJpegChunks(data.buffer);
  assert.equal(packets.length, 3);
  const reassembled = [];
  packets.forEach((packet, i) => {
    assert.equal(packet.byteLength, 16 + (i < 2 ? 1024 : 452));
    const v = new DataView(packet);
    assert.equal(v.getUint16(0, false), 0x5446); // TF
    assert.equal(v.getUint8(2), 1); // version 1
    assert.equal(v.getUint8(3), 1); // msg chunk
    assert.equal(v.getUint32(4, true), 1); // frameId 1
    assert.equal(v.getUint16(8, true), i); // chunkIndex
    assert.equal(v.getUint16(10, true), 3); // totalChunks
    assert.equal(v.getUint32(12, true), 2500); // totalSize
    reassembled.push(...new Uint8Array(packet, 16));
  });
  assert.deepEqual(new Uint8Array(reassembled), data);
  assert.equal(s.state, 'WAITING_ACK');

  // Firmware v1 sends ACK without sessionId
  s.handleAck({ frameId: 1, renderMs: 38 });
  assert.equal(s.state, 'READY');
  assert.equal(s.counts.acked, 1);
  assert.equal(s.timings.renderMs, 38);
});

test('ACK timeout requires fresh confirmed session; retries bounded with no new JPEG', () => {
  const f = fixture(), { s, packets } = f;
  s.sendJpegChunks(new ArrayBuffer(1));
  const old = s.sessionId;
  f.tick(2001); s.update();
  assert.equal(s.state, 'STARTING'); assert.notEqual(s.sessionId, old);
  f.ack({ sessionId: old, frameId: 1 });
  s.handleReady({ sessionId: old, active: true, protocol: 2 });
  assert.equal(s.state, 'STARTING'); assert(!s.sendJpegChunks(new ArrayBuffer(1)));
  f.tick(2001); s.update(); f.tick(2001); s.update();
  assert.equal(s.state, 'ERROR'); assert.equal(s.enabled, false); assert.equal(packets.length, 1);
  assert.equal(f.messages.filter(x => x.type === 'tft_stream_start').length, 3);
});

test('frame error, disconnect, reconnect, repeated start/stop cannot unlock old sessions', () => {
  const f = fixture(), { s } = f;
  s.sendJpegChunks(new ArrayBuffer(1));
  const old = s.sessionId;
  s.handleError({ sessionId: old, frameId: 7, error: 'BAD' });
  assert.equal(s.state, 'WAITING_ACK');
  s.handleError({ sessionId: old, frameId: 1, error: 'DECODE_FAILED' });
  assert.equal(s.state, 'STARTING'); f.ready();
  s.handleDisconnected(); assert.equal(s.pendingAck, null); assert.equal(s.enabled, false);
  for (let i = 0; i < 5; i++) { s.start(); f.ready(); s.stop(); }
  s.start(); f.ready(); s.sendJpegChunks(new ArrayBuffer(1));
  f.ack({ sessionId: old, frameId: 1 }); assert.equal(s.state, 'WAITING_ACK');
});

test('backpressure drops encoded frame before first packet; partial send needs recovery', () => {
  const f = fixture(), { s, bridge, packets } = f;
  bridge.allow = false;
  assert(!s.sendJpegChunks(new ArrayBuffer(5000))); assert.equal(packets.length, 0);
  assert.equal(s.counts.dropped, 1);
  bridge.allow = true;
  let calls = 0; bridge.sendBinary = () => ++calls !== 2;
  s.sendJpegChunks(new ArrayBuffer(5000));
  assert.equal(s.state, 'STARTING'); assert.equal(s.pendingAck, null);
});

function mockCapture(s) {
  const callbacks = [];
  s.offscreenCtx = { putImageData() {} };
  s.imageData = { data: new Uint8Array(s.width * s.height * 4) };
  s.offscreenCanvas = { toBlob(cb) { callbacks.push(cb); } };
  const targets = [];
  const renderer = { getRenderTarget: () => 'main', setRenderTarget: t => targets.push(t),
    render() {}, readRenderTargetPixels() {} };
  return { callbacks, targets, renderer };
}
const flush = () => new Promise(resolve => setImmediate(resolve));

test('no encode while waiting; late toBlob and arrayBuffer after stop/start never send', async () => {
  const f = fixture(), { s, packets } = f;
  const m = mockCapture(s);
  const capture = s.captureAndStreamFrame(m.renderer, {});
  await flush(); assert.equal(m.callbacks.length, 1);
  s.stop(); s.start(); f.ready();
  await s.captureAndStreamFrame(m.renderer, {});
  assert.equal(m.callbacks.length, 1, 'old operation keeps resource ownership');
  m.callbacks.shift()({ arrayBuffer: async () => new ArrayBuffer(10) });
  await capture; assert.equal(packets.length, 0);
  let finishBuffer;
  const second = s.captureAndStreamFrame(m.renderer, {}); await flush();
  m.callbacks.shift()({ arrayBuffer: () => new Promise(r => { finishBuffer = r; }) });
  await flush(); s.stop(); s.start(); f.ready(); finishBuffer(new ArrayBuffer(10));
  await second; assert.equal(packets.length, 0);
  s.sendJpegChunks(new ArrayBuffer(1));
  await s.captureAndStreamFrame(m.renderer, {}); assert.equal(m.callbacks.length, 0);
});

test('render target restored on failure and before async readback; sync fallback', async () => {
  const f = fixture(), { s } = f, m = mockCapture(s);
  let reject;
  m.renderer.readRenderTargetPixelsAsync = () => new Promise((_, r) => { reject = r; });
  const work = s.captureAndStreamFrame(m.renderer, {});
  assert.equal(m.targets.at(-1), 'main'); reject(new Error('unsupported'));
  await work; assert.equal(s.asyncReadback, false); assert.equal(s.isEncoding, false);
  f.ready(); m.renderer.render = () => { throw new Error('lost context'); };
  await s.captureAndStreamFrame(m.renderer, {});
  assert.equal(m.targets.at(-1), 'main'); assert.equal(s.isEncoding, false);
});

test('slow encoding discards stale image and resumes with newest pose', async () => {
  const f = fixture(), m = mockCapture(f.s);
  const work = f.s.captureAndStreamFrame(m.renderer, {}); await flush();
  f.tick(300);
  m.callbacks.shift()({ arrayBuffer: async () => new ArrayBuffer(10) });
  await work;
  assert.equal(f.packets.length, 0); assert.equal(f.s.counts.dropped, 1);
  assert.equal(f.s.state, 'READY'); assert.equal(f.s.isEncoding, false);
});

test('replaced sockets cannot deliver old ACKs or disconnect the new connection', () => {
  const sockets = [];
  class Socket {
    static OPEN = 1;
    constructor() { this.readyState = 1; sockets.push(this); }
    close() {}
  }
  globalThis.WebSocket = Socket;
  const b = new ESP32Bridge({}); let acked = 0, disconnected = 0;
  b.setTftStreamer({ handleAck() { acked++; }, handleDisconnected() { disconnected++; } });
  b.connect('test'); sockets[0].onopen();
  const staleMessage = sockets[0].onmessage, staleClose = sockets[0].onclose, staleOpen = sockets[0].onopen;
  b.connect('new'); sockets[1].onopen();
  staleMessage({ data: JSON.stringify({ type: 'tft_frame_ack' }) }); staleClose(); staleOpen();
  assert.equal(acked, 0); assert.equal(b.connected, true); assert.equal(disconnected, 1);
  b.disconnect(); assert.equal(disconnected, 2);
});

test('metrics report zero displays without completions; stalled rates decay; settings clamp', () => {
  const f = fixture(), { s, stats } = f;
  s.setFPS(99); s.setQuality(1); assert.equal(s.fps, 30); assert.equal(s.quality, .9);
  s.sendJpegChunks(new ArrayBuffer(1)); f.tick(1000); s.reportStats();
  assert.equal(stats.at(-1).sendFps, 1); assert.equal(stats.at(-1).fps, 0);
  f.ack(); s.handleDeviceStats({ sessionId: s.sessionId, displayFps: 1 });
  f.tick(1000); s.reportStats(); assert.equal(stats.at(-1).fps, 1);
  f.tick(3000); s.reportStats(); assert.equal(stats.at(-1).fps, 0); assert.equal(stats.at(-1).sendFps, 0);
});

test('bridge caps binary bytes, reserves control space, rejects closed sockets and send failures', () => {
  globalThis.WebSocket = { OPEN: 1 };
  const b = new ESP32Bridge({}); let sent = 0;
  b.connected = true; b.ws = { readyState: 1, bufferedAmount: 81920, send() { sent++; } };
  assert(!b.sendBinary(new ArrayBuffer(1))); assert.equal(b.lastSendError, 'BACKPRESSURE');
  assert(b.send({ type: 'tft_stream_stop' })); assert.equal(sent, 1);
  b.ws.bufferedAmount = 98304; assert(!b.send({ type: 'stop' }));
  b.ws.bufferedAmount = 0; b.ws.send = () => { throw Error(); };
  assert(!b.sendBinary(new ArrayBuffer(1))); assert.equal(b.lastSendError, 'SEND_FAILED');
  b.ws.readyState = 3; assert(!b.canSendBinary(0)); assert(!b.send({}));
});

test('ten-minute simulated slow receiver never accumulates frames or increasing latency', () => {
  const f = fixture(), { s } = f;
  let captures = 0, due = Infinity, newestPose = 0;
  s.offscreenCtx = {};
  s.captureAndStreamFrame = () => {
    captures++; newestPose++;
    assert(s.sendJpegChunks(new ArrayBuffer(100)));
    due = 80; // synthetic transport+render, not a hardware benchmark
  };
  let maxPending = 0;
  for (let elapsed = 0; elapsed < 600000; elapsed += 10) {
    f.tick(10); due -= 10;
    if (due <= 0) { f.ack(); due = Infinity; }
    s.update({}, {});
    maxPending = Math.max(maxPending, s.pendingAck ? 1 : 0);
    assert(s.timings.captureToAckMs === undefined || s.timings.captureToAckMs === 80);
  }
  assert.equal(maxPending, 1); assert.equal(captures, newestPose);
  assert.equal(s.counts.sent - s.counts.acked, 1);
  assert(captures > 7000);
});
