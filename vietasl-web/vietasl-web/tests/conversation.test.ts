import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ConversationCoordinator, microphoneStatus } from '../src/services/conversation';
import type { SpeechListenerCallbacks } from '../src/services/speech';
import { useAppStore } from '../src/stores/appStore';
import { usePlayerStore } from '../src/stores/playerStore';
import { useTranslationStore } from '../src/stores/translationStore';
import { CanvasStreamer, type TurnPhase } from '../src/three/CanvasStreamer';
import type { ASLCompilationResult } from '../src/types';

vi.mock('../src/three/AvatarCanvas', () => ({ globalRigController: { stop: vi.fn() } }));

class Socket {
  static OPEN = 1;
  static current: Socket;
  readyState = Socket.OPEN;
  onopen!: () => void;
  onclose!: (event: { code: number }) => void;
  onmessage!: (event: { data: string }) => void;
  send = vi.fn<(data: string) => void>();
  close = vi.fn();
  constructor() { Socket.current = this; }
  receive(data: object) { this.onmessage({ data: JSON.stringify(data) }); }
  turn(phase: TurnPhase, id: number, request?: number) {
    this.receive({ type: 'turn', phase, id, request });
  }
  commands(type: string) {
    return this.send.mock.calls.map(([data]) => JSON.parse(data)).filter(command => command.type === type);
  }
}

const rendered = { clip: { tokens: [] }, segments: [], tokens: [] } as unknown as ASLCompilationResult;
const translate = vi.fn().mockResolvedValue(rendered);
const realTranslate = useTranslationStore.getState().translateText;
const callbacks: SpeechListenerCallbacks[] = [];
const speech = {
  startListening: vi.fn((_lang: string, events: SpeechListenerCallbacks) => {
    callbacks.push(events);
    return true;
  }),
  stop: vi.fn(),
  abort: vi.fn(),
};
let streamer: CanvasStreamer;
let coordinator: ConversationCoordinator;
let initialTrigger: number;

function open(phase?: TurnPhase) {
  streamer.connect();
  const socket = Socket.current;
  socket.onopen();
  if (phase) {
    socket.receive({ type: 'display_ready', dialog: true, boardMic: true });
    socket.turn(phase, 0);
  }
  return socket;
}

function openV2() {
  const socket = open();
  socket.receive({ type: 'display_ready', dialog: true, boardMic: true, bootId: 42,
    protocolVersion: 2, capabilities: { deviceState: true, speakerHold: true } });
  return socket;
}

function deviceState(socket: Socket, seq: number, speaker = 'idle', bootId = 42) {
  socket.receive({ type: 'device_state', bootId, seq, speaker, glove: 'recognizing',
    mic: 'idle', display: 'playing', gloveId: 1, speakerId: 0, micId: 0, displayId: 2 });
}

async function final(text: string) {
  const events = callbacks.at(-1)!;
  events.onEnd();
  events.onFinal(text);
  await Promise.resolve();
  await Promise.resolve();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', Socket);
  streamer = new CanvasStreamer();
  coordinator = new ConversationCoordinator(streamer, speech);
  initialTrigger = usePlayerStore.getState().playTrigger;
  useTranslationStore.setState({ translateText: translate, inputText: '' });
  useAppStore.getState().clearToast();
});

afterEach(() => {
  coordinator.dispose();
  streamer.disconnect();
  usePlayerStore.getState().setStatus('idle');
  useTranslationStore.setState({ translateText: realTranslate });
  callbacks.length = 0;
  vi.clearAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('starts a single capture and plays locally with no device or TFT connection', async () => {
  expect(coordinator.startBrowser()).toBe(true);
  expect(coordinator.startBrowser()).toBe(false);
  expect(microphoneStatus(coordinator.state.getState().microphone)).toBe('Đang mở micro…');
  callbacks[0].onStart();
  callbacks[0].onResult('Xin');
  expect(useTranslationStore.getState().inputText).toBe('');
  expect(coordinator.state.getState().microphone).toEqual({ phase: 'listening', source: 'browser', partial: 'Xin' });
  coordinator.stopBrowser();
  coordinator.stopBrowser();
  expect(speech.stop).toHaveBeenCalledOnce();
  expect(coordinator.state.getState().microphone.phase).toBe('processing');
  await final('Xin chào');
  expect(useTranslationStore.getState().inputText).toBe('Xin chào');
  expect(translate).toHaveBeenCalledExactlyOnceWith('Xin chào', true);
  expect(usePlayerStore.getState().playTrigger).toBe(initialTrigger + 1);
});

it('keeps a recording active through newly managed turns, a turn change and loss of the socket', async () => {
  coordinator.startBrowser();
  callbacks[0].onStart();
  const socket = open('ready');
  socket.turn('signing', 1);
  socket.turn('speaking', 1);
  expect(coordinator.state.getState().speaker).toBe('speaking');
  socket.onclose({ code: 1006 });
  expect(coordinator.state.getState()).toMatchObject({
    connection: 'reconnecting', speaker: 'unknown', turn: null,
    microphone: { phase: 'listening' },
  });
  await final('Cảm ơn');
  expect(speech.abort).not.toHaveBeenCalled();
  expect(useTranslationStore.getState().inputText).toBe('Cảm ơn');
  expect(usePlayerStore.getState().playTrigger).toBe(initialTrigger + 1);
  expect(socket.send).not.toHaveBeenCalled();
});

it('starts before firmware ACK and declines new capture only when acoustic resources conflict', async () => {
  const socket = open();
  expect(coordinator.startBrowser()).toBe(false);
  expect(speech.startListening).not.toHaveBeenCalled();
  socket.receive({ type: 'display_ready', dialog: true, boardMic: true });
  socket.turn('speaking', 1);
  expect(coordinator.startBrowser()).toBe(false);
  socket.turn('signing', 1);
  expect(coordinator.state.getState().glove).toBe('recognizing');
  expect(coordinator.startBrowser()).toBe(true);
  expect(socket.send).not.toHaveBeenCalled();
  coordinator.cancel();
  socket.turn('ready', 1);
  coordinator.startBrowser();
  expect(speech.startListening).toHaveBeenCalledTimes(2);
  expect(speech.startListening.mock.invocationCallOrder[1]).toBeLessThan(socket.send.mock.invocationCallOrder[0]);
  expect(socket.commands('reply_start')).toEqual([{ type: 'reply_start', source: 'browser', request: 1 }]);
  socket.receive({ type: 'reply_denied', request: 1 });
  await final('Hello');
  expect(usePlayerStore.getState().playTrigger).toBe(initialTrigger + 1);
});

it('lets a timely but late grant mirror a running avatar without replaying it', async () => {
  const socket = open('ready');
  coordinator.startBrowser();
  await final('Hello');
  expect(usePlayerStore.getState().playTrigger).toBe(initialTrigger + 1);
  socket.turn('browser', 1, 1);
  await Promise.resolve();
  socket.turn('processing', 1);
  socket.turn('avatar', 1);
  socket.turn('avatar', 1);
  expect(socket.commands('reply_processing')).toEqual([{ type: 'reply_processing', id: 1, retry: false }]);
  expect(socket.commands('reply_play')).toEqual([{ type: 'reply_play', id: 1, retry: false }]);
  expect(usePlayerStore.getState().playTrigger).toBe(initialTrigger + 1);
  socket.onclose({ code: 1011 });
  vi.advanceTimersByTime(1000);
  const recovered = Socket.current;
  recovered.onopen();
  recovered.receive({ type: 'display_ready', dialog: true, boardMic: true });
  recovered.turn('ready', 1);
  expect(usePlayerStore.getState().status).toBe('playing');
  expect(usePlayerStore.getState().playTrigger).toBe(initialTrigger + 1);
  usePlayerStore.getState().setStatus('finished');
  expect(recovered.send).not.toHaveBeenCalled();
});

it('releases expired or completed grants without playing again', async () => {
  const socket = open('ready');
  coordinator.startBrowser();
  await final('Thank you');
  vi.advanceTimersByTime(3500);
  await Promise.resolve();
  socket.turn('browser', 1, 1);
  expect(socket.commands('reply_end')).toEqual([{ type: 'reply_end', id: 1, retry: false }]);
  socket.turn('ready', 2);
  usePlayerStore.getState().setStatus('finished');
  coordinator.replay();
  usePlayerStore.getState().setStatus('finished');
  socket.turn('processing', 3, 2);
  await Promise.resolve();
  expect(socket.commands('reply_end')).toHaveLength(2);
  expect(socket.commands('reply_play')).toHaveLength(0);
  expect(usePlayerStore.getState().playTrigger).toBe(initialTrigger + 2);
});

it('keeps typed text and starts local playback when the device disappears during translation', async () => {
  const socket = open('ready');
  let resolve!: (result: ASLCompilationResult) => void;
  translate.mockImplementationOnce(() => new Promise<ASLCompilationResult>(finish => { resolve = finish; }));
  const playback = coordinator.submit('  Xin chào  ');
  expect(useTranslationStore.getState().inputText).toBe('Xin chào');
  socket.turn('processing', 1, 1);
  await Promise.resolve();
  socket.onclose({ code: 1006 });
  resolve(rendered);
  await expect(playback).resolves.toBe(true);
  expect(usePlayerStore.getState().playTrigger).toBe(initialTrigger + 1);
  expect(useTranslationStore.getState().inputText).toBe('Xin chào');
});

it('ignores callbacks from canceled operations and duplicate finals', async () => {
  coordinator.startBrowser();
  const stale = callbacks[0];
  coordinator.cancel();
  expect(speech.abort).toHaveBeenCalledOnce();
  coordinator.startBrowser();
  stale.onStart();
  stale.onResult('stale');
  stale.onError('stale');
  stale.onFinal('stale');
  expect(coordinator.state.getState().microphone.phase).toBe('starting');
  await final('Water');
  callbacks[1].onFinal('Water');
  expect(translate).toHaveBeenCalledExactlyOnceWith('Water', true);
  expect(usePlayerStore.getState().playTrigger).toBe(initialTrigger + 1);
});

it('keeps an active browser capture after a granted turn is replaced', async () => {
  const socket = open('ready');
  coordinator.startBrowser();
  socket.turn('browser', 1, 1);
  await Promise.resolve();
  callbacks[0].onStart();
  socket.turn('ready', 2);
  await final('Hello');
  expect(speech.abort).not.toHaveBeenCalled();
  expect(socket.commands('reply_play')).toHaveLength(0);
  expect(usePlayerStore.getState().playTrigger).toBe(initialTrigger + 1);
});

it('accepts board speech only for a confirmed capture and only once', async () => {
  const socket = open('ready');
  coordinator.startBoard();
  expect(coordinator.startBrowser()).toBe(false);
  expect(coordinator.state.getState().microphone.phase).toBe('starting');
  socket.receive({ type: 'speech', id: 1, text: 'before ACK' });
  expect(translate).not.toHaveBeenCalled();
  socket.turn('board', 1, 1);
  await Promise.resolve();
  expect(coordinator.state.getState().microphone.phase).toBe('listening');
  socket.turn('processing', 1);
  expect(coordinator.state.getState().microphone.phase).toBe('processing');
  socket.receive({ type: 'speech', id: 0, text: 'stale' });
  socket.receive({ type: 'speech', id: 1, text: 'Xin chào' });
  socket.receive({ type: 'speech', id: 1, text: 'duplicate' });
  await Promise.resolve();
  expect(translate).toHaveBeenCalledExactlyOnceWith('Xin chào', true);
  expect(speech.startListening).not.toHaveBeenCalled();
  expect(usePlayerStore.getState().playTrigger).toBe(initialTrigger + 1);
});

it('releases a lost board capture without clearing the last valid text', async () => {
  useTranslationStore.setState({ inputText: 'Câu trước' });
  const socket = open('ready');
  coordinator.startBoard();
  socket.turn('board', 1, 1);
  await Promise.resolve();
  socket.onclose({ code: 1006 });
  expect(coordinator.state.getState()).toMatchObject({ busy: false, microphone: { phase: 'error' } });
  expect(useTranslationStore.getState().inputText).toBe('Câu trước');
  expect(translate).not.toHaveBeenCalled();
});

it('uses v2 speaker snapshots independently of the legacy turn and discards stale snapshots', () => {
  const socket = openV2();
  socket.turn('signing', 0);
  expect(coordinator.startBrowser()).toBe(false);
  deviceState(socket, 2, 'cooldown');
  expect(coordinator.startBrowser()).toBe(false);
  deviceState(socket, 1);
  deviceState(socket, 3, 'idle', 41);
  expect(coordinator.state.getState()).toMatchObject({ speaker: 'speaking', glove: 'recognizing' });
  deviceState(socket, 3);
  vi.advanceTimersByTime(2000);
  deviceState(socket, 3);
  expect(coordinator.startBrowser()).toBe(false);
  deviceState(socket, 4);
  expect(coordinator.startBrowser()).toBe(true);
  expect(socket.commands('reply_start')).toEqual([{ type: 'reply_start', request: 1, source: 'browser', protocolVersion: 2 }]);
});

it('renews the speaker hold and releases it after capture ends, including manual stop', async () => {
  const socket = openV2();
  socket.turn('signing', 0);
  deviceState(socket, 1);
  coordinator.startBrowser();
  expect(socket.commands('speaker_hold')).toEqual([{ type: 'speaker_hold', id: 1, bootId: 42 }]);
  callbacks[0].onStart();
  socket.receive({ type: 'speaker_hold_ack', id: 1, bootId: 42, granted: true });
  vi.advanceTimersByTime(10000);
  expect(socket.commands('speaker_hold')).toHaveLength(2);
  socket.receive({ type: 'speaker_hold_ack', id: 1, bootId: 42, granted: true });
  coordinator.stopBrowser();
  expect(socket.commands('speaker_release')).toHaveLength(0);
  await final('Hello');
  expect(socket.commands('speaker_release')).toEqual([{ type: 'speaker_release', id: 1, bootId: 42 }]);
  vi.advanceTimersByTime(20000);
  expect(socket.commands('speaker_hold')).toHaveLength(2);
  expect(usePlayerStore.getState().playTrigger).toBe(initialTrigger + 1);
});

it.each(['denied', 'timeout'])('retains browser speech when the speaker hold is %s', async failure => {
  const socket = openV2();
  socket.turn('ready', 0);
  deviceState(socket, 1);
  coordinator.startBrowser();
  callbacks[0].onStart();
  socket.receive({ type: 'speaker_hold_ack', id: 1, bootId: 41, granted: false });
  expect(socket.commands('speaker_release')).toHaveLength(0);
  if (failure === 'denied') socket.receive({ type: 'speaker_hold_ack', id: 1, bootId: 42, granted: false });
  else vi.advanceTimersByTime(3500);
  expect(socket.commands('speaker_release')).toHaveLength(1);
  socket.onclose({ code: 1006 });
  await final('Xin chào');
  expect(speech.abort).not.toHaveBeenCalled();
  expect(translate).toHaveBeenCalledExactlyOnceWith('Xin chào', true);
});

it('validates boot ID for board speech after acknowledging the matching turn', async () => {
  const socket = openV2();
  socket.turn('signing', 0);
  deviceState(socket, 1);
  coordinator.startBoard();
  socket.turn('board', 1, 1);
  await Promise.resolve();
  socket.turn('processing', 1);
  socket.receive({ type: 'speech', id: 1, bootId: 41, text: 'Cũ' });
  expect(translate).not.toHaveBeenCalled();
  socket.receive({ type: 'speech', id: 1, bootId: 42, text: 'Mới' });
  await Promise.resolve();
  expect(translate).toHaveBeenCalledExactlyOnceWith('Mới', true);
});
