import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CanvasStreamer } from '../src/three/CanvasStreamer';

class Socket {
  static OPEN = 1;
  static current: Socket;
  readyState = 1;
  bufferedAmount = 0;
  send = vi.fn<(blob: Blob) => void>();
  close = vi.fn();
  onopen!: () => void;
  onclose!: (event: { code: number }) => void;
  onmessage!: (event: { data: string }) => void;

  constructor(readonly url: string) { Socket.current = this; }
  receive(message: object) { this.onmessage({ data: JSON.stringify(message) }); }
}

let clock: number;
let streamer: CanvasStreamer;
let finishEncode: BlobCallback;
let encodeQuality: number;
const drawImage = vi.fn();
const clips: number[][] = [];
const paintedLines: string[] = [];
const canvas = { width: 240, height: 320 } as HTMLCanvasElement;

function connect() {
  streamer.connect();
  const socket = Socket.current;
  socket.onopen();
  return socket;
}

beforeEach(() => {
  clock = 1000;
  vi.useFakeTimers();
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  vi.stubGlobal('WebSocket', Socket);
  const ctx = new Proxy({
    drawImage,
    measureText: (text: string) => ({ width: text.length * 10 }),
    rect: (...coords: number[]) => clips.push(coords),
    fillText: (text: string) => paintedLines.push(text),
  }, {
    get: (target, key) => Reflect.get(target, key) ?? (() => {}),
  });
  vi.stubGlobal('document', { createElement: () => ({
    getContext: () => ctx,
    toBlob: (cb: BlobCallback, _type: string, quality: number) => {
      finishEncode = cb;
      encodeQuality = quality;
    },
  }) });
  streamer = new CanvasStreamer();
});

afterEach(() => {
  streamer.disconnect();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  drawImage.mockClear();
  clips.length = paintedLines.length = 0;
});

it('follows a repeated word past the first two TFT lines and clears highlighting on finish', () => {
  connect().receive({ type: 'display_ready' });
  const sentence = 'Bạn đang học tiếng Việt hôm nay cùng với tôi. Bạn, bạn!';
  const start = sentence.lastIndexOf('bạn');
  streamer.setCaptions(sentence, 'You, you!', { start, end: start + 3 });
  streamer.captureAndSend(canvas);
  expect(paintedLines).toContain('tôi. Bạn, bạn!');
  expect(paintedLines).toContain('You, you!');
  expect(clips).toEqual([[100, 0, 30, 16]]);
  finishEncode(null);
  clips.length = 0;
  clock += 100;
  streamer.setCaptions(sentence, 'You, you!');
  streamer.captureAndSend(canvas);
  expect(clips).toEqual([]);
});

it('prepares the latest frame while the LCD draws, sending just that frame on acknowledgement', async () => {
  const socket = connect();
  socket.receive({ type: 'display_ready' });
  streamer.captureAndSend(canvas);
  finishEncode(new Blob(['jpeg']));
  expect(await socket.send.mock.calls[0][0].text()).toBe('ACK1jpeg');
  clock += 50;
  streamer.captureAndSend(canvas);
  finishEncode(new Blob(['obsolete']));
  clock += 50;
  const latest = { width: 320, height: 240 } as HTMLCanvasElement;
  streamer.captureAndSend(latest);
  expect(drawImage.mock.lastCall?.[0]).toBe(latest);
  finishEncode(new Blob(['latest']));
  expect(socket.send).toHaveBeenCalledTimes(1);
  socket.receive({ type: 'frame_done', drawn: true, prepUs: 14000, spiUs: 4200 });
  expect(await socket.send.mock.calls[1][0].text()).toBe('ACK1latest');
  expect(streamer.getMetrics()).toMatchObject({
    captureToAckMs: 100, frameTiming: { encodeMs: 0, prepMs: 14, spiMs: 4 },
  });
  vi.advanceTimersByTime(1000);
  expect(streamer.getMetrics().displayedFps).toBe(1);
});

it('discards prepared frames after a stall or a switch from avatar to glove', () => {
  const socket = connect();
  socket.receive({ type: 'display_ready', dialog: true });
  socket.receive({ type: 'turn', phase: 'avatar', id: 1 });
  const capture = () => {
    clock += 50;
    streamer.captureAndSend(canvas);
    finishEncode(new Blob(['jpeg']));
  };
  capture();
  capture();
  clock += 500;
  socket.receive({ type: 'frame_done', drawn: true });
  expect(socket.send).toHaveBeenCalledTimes(1);
  capture();
  capture();
  socket.receive({ type: 'turn', phase: 'signing', id: 2 });
  socket.receive({ type: 'frame_done', drawn: true });
  expect(socket.send).toHaveBeenCalledTimes(2);
});

it('streams plain JPEG to legacy firmware and accepts a delayed capability message', async () => {
  const socket = connect();
  clock += 800;
  streamer.captureAndSend(canvas);
  finishEncode(new Blob(['jpeg']));
  expect(await socket.send.mock.calls[0][0].text()).toBe('jpeg');
  socket.receive({ type: 'display_ready' });
  clock += 100;
  streamer.captureAndSend(canvas);
  finishEncode(new Blob(['next']));
  expect(await socket.send.mock.calls[1][0].text()).toBe('ACK1next');
  socket.receive({ type: 'frame_done', drawn: false });
  clock += 100;
  streamer.captureAndSend(canvas);
  expect(drawImage).toHaveBeenCalledTimes(3);
});

it('ignores stale socket activity and resumes the live stream after a missing ACK', () => {
  const old = connect();
  old.receive({ type: 'display_ready' });
  streamer.captureAndSend(canvas);
  const staleEncode = finishEncode;
  const socket = connect();
  socket.receive({ type: 'display_ready' });
  streamer.captureAndSend(canvas);
  staleEncode(new Blob(['old']));
  old.onclose({ code: 1006 });
  finishEncode(new Blob(['new']));
  old.receive({ type: 'frame_done', drawn: true });
  vi.advanceTimersByTime(5000);
  expect(socket.send).toHaveBeenCalledTimes(1);
  expect(streamer.getMetrics()).toMatchObject({ status: 'reconnecting', disconnectReason: 'ack-timeout' });
  vi.advanceTimersByTime(1000);
  const recovered = Socket.current;
  expect(recovered).not.toBe(socket);
  expect(recovered.url).toBe(socket.url);
  recovered.onopen();
  recovered.receive({ type: 'display_ready' });
  streamer.captureAndSend(canvas);
  finishEncode(new Blob(['live']));
  expect(recovered.send).toHaveBeenCalledTimes(1);
});

it('skips a JPEG that exceeds the advertised limit once the ACK header is added', () => {
  streamer.updateConfig({ jpegQuality: 0.8 });
  const socket = connect();
  socket.receive({ type: 'display_ready', maxFrameBytes: 12000 });
  streamer.captureAndSend(canvas);
  expect(encodeQuality).toBe(0.8);
  finishEncode(new Blob([new Uint8Array(11997)]));
  expect(socket.send).not.toHaveBeenCalled();
  clock += 80;
  streamer.captureAndSend(canvas);
  expect(encodeQuality).toBe(0.65);
  finishEncode(new Blob([new Uint8Array(11996)]));
  expect(socket.send.mock.lastCall?.[0].size).toBe(12000);
});

it('caps frames for older firmware and cancels recovery when explicitly disconnected', () => {
  const socket = connect();
  clock += 800;
  streamer.captureAndSend(canvas);
  finishEncode(new Blob([new Uint8Array(15 * 1024 + 1)]));
  expect(socket.send).not.toHaveBeenCalled();
  socket.onclose({ code: 1009 });
  expect(streamer.getMetrics()).toMatchObject({ status: 'reconnecting', disconnectReason: 'frame-too-large' });
  streamer.disconnect();
  vi.advanceTimersByTime(30000);
  expect(Socket.current).toBe(socket);
  expect(streamer.getMetrics().status).toBe('disconnected');
});


it('protects a glove sentence and sends avatar frames only for an active reply', async () => {
  const socket = connect();
  socket.receive({ type: 'display_ready', dialog: true, boardMic: true });
  const turn = (phase: string, id: number, request?: number) => socket.receive({ type: 'turn', phase, id, request });
  turn('signing', 0);
  expect(await streamer.startReply('browser')).toBeNull();
  streamer.captureAndSend(canvas);
  expect(drawImage).not.toHaveBeenCalled();
  turn('ready', 0);
  const grant = streamer.startReply('board');
  expect(socket.send).toHaveBeenCalledWith(JSON.stringify({ type: 'reply_start', source: 'board', request: 1 }));
  turn('board', 1, 1);
  const reply = await grant;
  expect(reply).toEqual({ id: 1, source: 'board' });
  const speech = vi.fn();
  streamer.subscribeSpeech(speech);
  turn('processing', 1);
  socket.receive({ type: 'speech', text: 'Xin chào', id: 0 });
  socket.receive({ type: 'speech', text: 'Cảm ơn', id: 1 });
  socket.receive({ type: 'speech', text: 'Cảm ơn', id: 1 });
  expect(speech.mock.calls).toEqual([['Cảm ơn', reply]]);
  streamer.captureAndSend(canvas);
  expect(drawImage).not.toHaveBeenCalled();
  turn('avatar', 1);
  streamer.captureAndSend(canvas);
  expect(drawImage).toHaveBeenCalledTimes(1);
  streamer.replyCommand('end', reply!, false, true);
  expect(socket.send).toHaveBeenLastCalledWith(JSON.stringify({ type: 'reply_end', id: 1, retry: false, completed: true, live: true }));
  turn('ready', 2);
  finishEncode(new Blob(['old avatar']));
  expect(socket.send).toHaveBeenCalledTimes(2);
  streamer.replyCommand('end', reply!);
  expect(socket.send).toHaveBeenCalledTimes(2);
});

it('keeps sending fresh idle canvas frames until the glove takes over', () => {
  const socket = connect();
  socket.receive({ type: 'display_ready', dialog: true, boardMic: true });
  socket.receive({ type: 'turn', id: 2, phase: 'ready', live: true });
  for (const elapsed of [100, 4500, 11000]) {
    clock += elapsed;
    vi.advanceTimersByTime(elapsed);
    streamer.captureAndSend(canvas);
    finishEncode(new Blob(['idle frame']));
    socket.receive({ type: 'frame_done', drawn: true });
  }
  expect(socket.send).toHaveBeenCalledTimes(3);
  clock += 100;
  streamer.captureAndSend(canvas);
  socket.receive({ type: 'turn', id: 2, phase: 'signing', live: false });
  finishEncode(new Blob(['late']));
  clock += 100;
  streamer.captureAndSend(canvas);
  expect(socket.send).toHaveBeenCalledTimes(3);
  expect(drawImage).toHaveBeenCalledTimes(4);
});

it('handles typed replies, unavailable microphones, timeouts and disconnects', async () => {
  const socket = connect();
  socket.receive({ type: 'display_ready', dialog: true, boardMic: false });
  const turn = (phase: string, id: number, request?: number) => socket.receive({ type: 'turn', phase, id, request });
  turn('ready', 0);
  await expect(streamer.startReply('board')).resolves.toBeNull();
  const text = streamer.startReply('text');
  turn('processing', 1, 1);
  await expect(text).resolves.toEqual({ id: 1, source: 'text' });
  turn('ready', 2);
  const denied = streamer.startReply('browser');
  socket.receive({ type: 'reply_denied', request: 2 });
  await expect(denied).resolves.toBeNull();
  const timedOut = streamer.startReply('browser');
  vi.advanceTimersByTime(4000);
  await expect(timedOut).resolves.toBeNull();
  const later = streamer.startReply('text');
  turn('browser', 3, 3);
  expect(socket.send).toHaveBeenLastCalledWith(JSON.stringify({ type: 'reply_end', id: 3, retry: false }));
  socket.receive({ type: 'reply_denied', request: 4 });
  await expect(later).resolves.toBeNull();
  turn('ready', 4);
  const pending = streamer.startReply('browser');
  socket.onclose({ code: 1006 });
  await expect(pending).resolves.toBeNull();
  expect(streamer.getMetrics().turn).toBeNull();
});

it('rejects old reply handles and speech on a new socket even when turn IDs are reused', async () => {
  const oldSocket = connect();
  oldSocket.receive({ type: 'display_ready', dialog: true, boardMic: true });
  oldSocket.receive({ type: 'turn', id: 0, phase: 'ready' });
  const oldGrant = streamer.startReply('board');
  oldSocket.receive({ type: 'turn', id: 1, phase: 'board', request: 1 });
  const oldReply = (await oldGrant)!;

  const socket = connect();
  socket.receive({ type: 'display_ready', dialog: true, boardMic: true });
  socket.receive({ type: 'turn', id: 0, phase: 'ready' });
  const grant = streamer.startReply('board');
  socket.receive({ type: 'turn', id: 1, phase: 'board', request: 2 });
  const reply = (await grant)!;
  expect(reply).not.toBe(oldReply);
  expect(streamer.isReplyActive(oldReply)).toBe(false);
  streamer.replyCommand('end', oldReply);
  expect(socket.send).toHaveBeenCalledTimes(1);

  const speech = vi.fn();
  streamer.subscribeSpeech(speech);
  oldSocket.receive({ type: 'speech', id: 1, text: 'Cũ' });
  socket.receive({ type: 'turn', id: 1, phase: 'processing' });
  socket.receive({ type: 'turn', id: 0, phase: 'browser', request: 1 });
  socket.receive({ type: 'turn', id: 1, phase: 'board', request: 2 });
  expect(streamer.getMetrics().turn).toMatchObject({ id: 1, phase: 'processing' });
  socket.receive({ type: 'speech', id: 1, text: 'Mới' });
  expect(speech).toHaveBeenCalledExactlyOnceWith('Mới', reply);
});
