import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { SpeechService } from '../src/services/speech';
import { useSettingsStore } from '../src/stores/settingsStore';
import { getStoredSettings } from '../src/services/db';

const { platform, native } = vi.hoisted(() => ({
  platform: { value: 'web' },
  native: {
    requestPermissions: vi.fn(),
    addListener: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
    cancel: vi.fn(),
  },
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    getPlatform: () => platform.value,
    isNativePlatform: () => platform.value !== 'web',
  },
  registerPlugin: () => native,
}));
vi.mock('../src/services/db', () => ({
  getStoredSettings: vi.fn(),
  saveStoredSettings: vi.fn(),
}));

class Recognizer {
  static instances: Recognizer[] = [];
  static start = vi.fn();
  lang = '';
  continuous = true;
  interimResults = false;
  onstart?: () => void;
  onresult?: (event: { resultIndex: number; results: ReturnType<typeof part>[] }) => void;
  onend?: () => void;
  onerror?: (event: { error: string }) => void;
  onspeechend?: () => void;
  onsoundend?: () => void;
  constructor() { Recognizer.instances.push(this); }
  start() { Recognizer.start(); }
  stop = vi.fn();
  abort = vi.fn();
  emit(resultIndex: number, ...results: ReturnType<typeof part>[]) {
    this.onresult?.({ resultIndex, results });
  }
}

function part(transcript: string, isFinal = false) {
  return { 0: { transcript }, isFinal };
}

function makeCallbacks() {
  return {
    onFinal: vi.fn(), onResult: vi.fn(), onStart: vi.fn(),
    onEnd: vi.fn(), onError: vi.fn(), onProcessing: vi.fn(),
  };
}

function listen(lang = 'vi-VN') {
  const callbacks = makeCallbacks();
  const service = new SpeechService();
  expect(service.startListening(lang, callbacks)).toBe(true);
  return { service, callbacks, rec: Recognizer.instances.at(-1)! };
}

beforeEach(() => {
  platform.value = 'web';
  Recognizer.instances = [];
  Recognizer.start.mockReset();
  vi.stubGlobal('window', { SpeechRecognition: Recognizer });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.resetAllMocks();
});

it.each(['vi-VN', 'en-US'])('passes %s to Web Speech with the baseline options', (lang) => {
  // English also exercises the prefixed constructor fallback.
  if (lang === 'en-US') vi.stubGlobal('window', { webkitSpeechRecognition: Recognizer });
  const { rec } = listen(lang);
  expect(rec.lang).toBe(lang);
  expect(rec.continuous).toBe(false);
  expect(rec.interimResults).toBe(true);
});

it('previews interim text but does not deliver it for translation even at end', () => {
  const { rec, callbacks } = listen();
  rec.emit(0, part('xin'));
  expect(callbacks.onResult).toHaveBeenCalledWith('xin');
  expect(callbacks.onFinal).not.toHaveBeenCalled();
  rec.onend?.();
  expect(callbacks.onEnd).toHaveBeenCalledOnce();
  expect(callbacks.onFinal).not.toHaveBeenCalled();
  expect(callbacks.onError).toHaveBeenCalledWith(expect.stringContaining('Chưa nghe rõ'));
});

it('collects finals by index and delivers them once after end, omitting the interim tail', () => {
  const { rec, callbacks } = listen();
  const end = rec.onend!;
  rec.emit(0, part(' Xin chào ', true));
  expect(callbacks.onFinal).not.toHaveBeenCalled();
  expect(rec.abort).not.toHaveBeenCalled();
  rec.emit(1, part('Xin chào', true), part('bạn'));
  rec.emit(1, part('Xin chào', true), part(' mọi người ', true), part('hôm'));
  expect(callbacks.onResult).toHaveBeenLastCalledWith('Xin chào mọi người hôm');
  expect(callbacks.onFinal).not.toHaveBeenCalled();
  end();
  end();
  expect(callbacks.onEnd).toHaveBeenCalledOnce();
  expect(callbacks.onEnd).toHaveBeenCalledBefore(callbacks.onFinal);
  expect(callbacks.onFinal).toHaveBeenCalledExactlyOnceWith('Xin chào mọi người');
  expect(rec.abort).not.toHaveBeenCalled();
});

it('does not open a second microphone or stop via an app silence timer', () => {
  vi.useFakeTimers();
  const getUserMedia = vi.fn();
  const AudioContext = vi.fn();
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  vi.stubGlobal('window', { SpeechRecognition: Recognizer, AudioContext });
  const { rec } = listen();
  rec.onstart?.();
  rec.emit(0, part('xin'));
  rec.onspeechend?.();
  rec.onsoundend?.();
  vi.advanceTimersByTime(5000);
  expect(getUserMedia).not.toHaveBeenCalled();
  expect(AudioContext).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
  expect(rec.stop).not.toHaveBeenCalled();
});

it('lets a manual stop produce a final and ignores repeated stops', () => {
  const { service, rec, callbacks } = listen();
  rec.emit(0, part('thank'));
  service.stop();
  service.stop();
  expect(rec.stop).toHaveBeenCalledOnce();
  expect(rec.abort).not.toHaveBeenCalled();
  rec.emit(0, part('Thank you', true));
  expect(callbacks.onFinal).not.toHaveBeenCalled();
  rec.onend?.();
  expect(callbacks.onFinal).toHaveBeenCalledExactlyOnceWith('Thank you');
});

it('ignores late callbacks from an aborted session even after a new one starts', () => {
  const { rec, callbacks, service } = listen();
  const { onstart, onend, onerror, onresult } = rec;
  service.abort();
  expect(rec.abort).toHaveBeenCalledOnce();
  const next = makeCallbacks();
  expect(service.startListening('en-US', next)).toBe(true);
  onstart?.();
  onresult?.({ resultIndex: 0, results: [part('stale', true)] });
  onerror?.({ error: 'aborted' });
  onend?.();
  for (const callback of Object.values(callbacks)) expect(callback).not.toHaveBeenCalled();
  expect(next.onFinal).not.toHaveBeenCalled();
});

it('rejects repeated starts while pending, listening or waiting for the final after stop', () => {
  const { service, callbacks, rec } = listen();
  const duplicate = makeCallbacks();
  expect(service.startListening('en-US', duplicate)).toBe(false);
  rec.onstart?.();
  expect(service.startListening('en-US', duplicate)).toBe(false);
  service.stop();
  expect(service.startListening('en-US', duplicate)).toBe(false);
  expect(Recognizer.instances).toHaveLength(1);
  rec.emit(0, part('Xin chào', true));
  rec.onend?.();
  expect(callbacks.onFinal).toHaveBeenCalledOnce();
  expect(service.startListening('en-US', duplicate)).toBe(true);
});

it('reports recognizer errors, suppresses translation and releases the session for retry', () => {
  const { rec, callbacks, service } = listen();
  const end = rec.onend!;
  rec.emit(0, part('Xin chào', true));
  rec.onerror?.({ error: 'not-allowed' });
  end();
  expect(callbacks.onError).toHaveBeenCalledExactlyOnceWith('Hãy cho phép trình duyệt sử dụng micro.');
  expect(callbacks.onFinal).not.toHaveBeenCalled();
  expect(rec.abort).not.toHaveBeenCalled();
  expect(service.startListening('vi-VN', makeCallbacks())).toBe(true);
});

it('reports startup failures and allows a retry', () => {
  const service = new SpeechService();
  const callbacks = makeCallbacks();
  Recognizer.start.mockImplementationOnce(() => { throw new Error('Start failed'); });
  expect(service.startListening('vi-VN', callbacks)).toBe(false);
  expect(callbacks.onError).toHaveBeenCalledOnce();
  expect(service.startListening('vi-VN', makeCallbacks())).toBe(true);
});

function mockAutoMicrophone() {
  const stopTrack = vi.fn();
  const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] });
  const processor = { onaudioprocess: null as ((event: unknown) => void) | null, connect() {}, disconnect() {} };
  class AudioContext {
    sampleRate = 16000;
    state = 'running';
    destination = {};
    resume = vi.fn().mockResolvedValue(undefined);
    close = vi.fn().mockResolvedValue(undefined);
    createMediaStreamSource() { return { connect() {} }; }
    createScriptProcessor() { return processor; }
  }
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  vi.stubGlobal('AudioContext', AudioContext);
  return {
    getUserMedia, stopTrack,
    speak: () => processor.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(2048).fill(0.2) } }),
  };
}

it.each([503, 404, 200])('keeps Auto separate from fixed locales when the service returns %s', async (status) => {
  const { getUserMedia, speak } = mockAutoMicrophone();
  const fetch = vi.fn().mockResolvedValue({
    ok: status === 200,
    status,
    json: async () => {
      if (status !== 503) throw new SyntaxError('HTML response');
      return { error: 'Cần khóa dịch vụ để nghe tự động. Bạn cũng có thể chọn Việt hoặc English ở nút micro.' };
    },
  });
  vi.stubGlobal('fetch', fetch);
  const callbacks = makeCallbacks();
  const service = new SpeechService();
  expect(service.startListening('auto', callbacks)).toBe(true);
  await vi.waitFor(() => expect(callbacks.onStart).toHaveBeenCalledOnce());
  expect(Recognizer.instances).toHaveLength(0);
  speak();
  service.stop();
  expect(service.startListening('en-US', makeCallbacks())).toBe(false);
  await vi.waitFor(() => expect(callbacks.onError).toHaveBeenCalledWith(expect.stringContaining('hoặc English')));
  expect(callbacks.onFinal).not.toHaveBeenCalled();

  for (const lang of ['vi-VN', 'en-US']) {
    expect(service.startListening(lang, makeCallbacks(), 'test-placeholder')).toBe(true);
    expect(Recognizer.instances.at(-1)?.lang).toBe(lang);
    service.abort();
  }
  expect(getUserMedia).toHaveBeenCalledOnce();
  expect(fetch).toHaveBeenCalledOnce();
});

it('delivers one mixed-language Auto transcript and releases the microphone', async () => {
  const { speak, stopTrack } = mockAutoMicrophone();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true, status: 200, json: async () => ({ text: 'Xin chào, how are you?' }),
  }));
  const { service, callbacks } = listen('auto');
  await vi.waitFor(() => expect(callbacks.onStart).toHaveBeenCalledOnce());
  speak();
  service.stop();
  await vi.waitFor(() => expect(callbacks.onFinal).toHaveBeenCalledExactlyOnceWith('Xin chào, how are you?'));
  expect(stopTrack).toHaveBeenCalledOnce();
});

it.each(['network', 'timeout'])('clears failed Auto capture on %s and ignores a late response', async failure => {
  vi.useFakeTimers();
  const { speak } = mockAutoMicrophone();
  let complete!: (response: object) => void;
  const fetch = vi.fn(() => failure === 'network' ? Promise.reject(new Error('Network unavailable'))
    : new Promise(resolve => { complete = resolve; }));
  vi.stubGlobal('fetch', fetch);
  const { service, callbacks } = listen('auto');
  await vi.advanceTimersByTimeAsync(0);
  speak();
  service.stop();
  await vi.advanceTimersByTimeAsync(failure === 'timeout' ? 30000 : 0);
  expect(callbacks.onError).toHaveBeenCalledOnce();
  if (failure === 'timeout') {
    complete({ ok: true, status: 200, json: async () => ({ text: 'late result' }) });
    await vi.advanceTimersByTimeAsync(0);
  }
  expect(callbacks.onFinal).not.toHaveBeenCalled();
  expect(service.startListening('en-US', makeCallbacks())).toBe(true);
});

it.each(['vi-VN', 'en-US'])('passes %s directly to the Android native plugin', async (lang) => {
  platform.value = 'android';
  native.requestPermissions.mockResolvedValue({ microphone: 'granted' });
  const remove = vi.fn().mockResolvedValue(undefined);
  native.addListener.mockResolvedValue({ remove });
  native.start.mockResolvedValue(undefined);
  native.stop.mockResolvedValue(undefined);
  const { service, callbacks } = listen(lang);
  service.stop();
  await vi.waitFor(() => expect(native.start).toHaveBeenCalledOnce());
  const options = native.start.mock.calls[0][0];
  expect(options).toEqual({ id: expect.any(Number), lang, silenceMs: 1000 });
  expect(native.stop).toHaveBeenCalledExactlyOnceWith({ id: options.id });
  expect(Recognizer.instances).toHaveLength(0);
  const notify = native.addListener.mock.calls[0][1];
  notify({ id: options.id, type: 'final', text: 'Final' });
  notify({ id: options.id, type: 'final', text: 'Duplicate' });
  expect(callbacks.onFinal).toHaveBeenCalledExactlyOnceWith('Final');
  expect(native.cancel).not.toHaveBeenCalled();
  expect(remove).toHaveBeenCalledOnce();
});

it('defaults new settings to vi-VN and preserves saved Auto or English', async () => {
  const store = useSettingsStore.getState();
  expect(store.settings.speechLanguage).toBe('vi-VN');
  for (const speechLanguage of ['auto', 'en-US'] as const) {
    vi.mocked(getStoredSettings).mockResolvedValueOnce({ ...store.settings, speechLanguage });
    await store.loadSettings();
    expect(useSettingsStore.getState().settings.speechLanguage).toBe(speechLanguage);
  }
});
