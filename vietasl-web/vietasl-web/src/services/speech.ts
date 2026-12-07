import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { listenBilingual } from './bilingualSpeech';

export interface SpeechListenerCallbacks {
  onResult: (transcript: string) => void;
  onFinal: (transcript: string) => void;
  onError: (error: string) => void;
  onEnd: () => void;
  onStart: () => void;
  onProcessing?: () => void;
}

type NativeEvent = { id: number; type: 'start' | 'partial' | 'final' | 'error'; text?: string };
interface NativeSpeechPlugin {
  requestPermissions(): Promise<{ microphone: string }>;
  start(options: { id: number; lang: string; silenceMs: number }): Promise<void>;
  stop(options: { id: number }): Promise<void>;
  cancel(options: { id: number }): Promise<void>;
  addListener(event: 'speech', listener: (value: NativeEvent) => void): Promise<PluginListenerHandle>;
}
const nativeSpeech = registerPlugin<NativeSpeechPlugin>('VietASLSpeech');
const nativeSilenceMs = 1000;
const noSpeech = 'Chưa nghe rõ câu. Mời bạn nói lại.';
let nextSession = 0;

interface WebSpeechResult {
  isFinal: boolean;
  0: { transcript: string };
}

interface WebRecognizer {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onresult: ((event: { resultIndex: number; results: ArrayLike<WebSpeechResult> }) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export class SpeechService {
  private session = 0;
  private cancelCapture?: () => void;
  private stopCapture?: () => void;

  public startListening(lang: string, callbacks: SpeechListenerCallbacks, key = ''): boolean {
    if (this.session) return false;
    const id = ++nextSession;
    this.session = id;
    const active = () => this.session === id;
    let dispose: (() => void) | undefined;
    const finish = (text: string) => {
      if (!active()) return;
      this.clearSession();
      dispose?.();
      callbacks.onEnd();
      if (text) callbacks.onFinal(text);
      else callbacks.onError(noSpeech);
    };
    const result = (text: string, final: boolean) => {
      if (!active()) return;
      const transcript = text.trim();
      callbacks.onResult(transcript);
      if (final) finish(transcript);
    };
    const fail = (message: string, cancel = false) => {
      if (!active()) return;
      if (cancel) this.abort();
      else {
        this.clearSession();
        dispose?.();
      }
      callbacks.onError(message);
    };
    if (lang === 'auto' && (Capacitor.getPlatform() !== 'android' || key.trim())) {
      const capture = listenBilingual(
        key.trim(),
        () => { if (active()) callbacks.onStart(); },
        () => { if (active()) callbacks.onProcessing?.(); },
        text => result(text, true),
        fail,
      );
      this.cancelCapture = capture.cancel;
      this.stopCapture = capture.stop;
      return true;
    }
    if (Capacitor.getPlatform() === 'android') {
      let listener: PluginListenerHandle | undefined;
      let requested = false;
      let ready = false;
      let stopRequested = false;
      dispose = () => {
        if (listener) void listener.remove().catch(() => {});
        listener = undefined;
      };
      this.cancelCapture = () => {
        dispose?.();
        if (requested) void nativeSpeech.cancel({ id }).catch(() => {});
      };
      const stop = () => { void nativeSpeech.stop({ id }).catch(() => fail('Không dừng được micro.', true)); };
      this.stopCapture = () => {
        if (ready) stop();
        else stopRequested = true;
      };
      void (async () => {
        const permission = await nativeSpeech.requestPermissions();
        if (!active()) return;
        if (permission.microphone !== 'granted') { fail('Hãy cho phép VietASL sử dụng micro.'); return; }
        listener = await nativeSpeech.addListener('speech', event => {
          if (event.id !== id || !active()) return;
          if (event.type === 'start') callbacks.onStart();
          else if (event.type === 'error') fail(event.text || 'Không thể nhận giọng nói.');
          else result(event.text || '', event.type === 'final');
        });
        if (!active()) { dispose?.(); return; }
        requested = true;
        await nativeSpeech.start({ id, lang, silenceMs: nativeSilenceMs });
        if (!active()) return;
        ready = true;
        if (stopRequested) stop();
      })().catch(error => fail(error.message || 'Không thể bật nhận giọng nói Android.', true));
      return true;
    }

    const browser = window as Window & {
      SpeechRecognition?: new () => WebRecognizer;
      webkitSpeechRecognition?: new () => WebRecognizer;
    };
    const Recognition = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!Recognition) { fail('Trình duyệt chưa hỗ trợ nhận diện giọng nói.'); return false; }
    try {
      const rec = new Recognition();
      rec.lang = lang;
      rec.continuous = false;
      rec.interimResults = true;
      const finalSegments: string[] = [];
      dispose = () => { rec.onresult = rec.onend = rec.onerror = rec.onstart = null; };
      this.cancelCapture = () => {
        dispose?.();
        try { rec.abort(); } catch { /* Session already closed. */ }
      };
      this.stopCapture = () => {
        try { rec.stop(); } catch { fail('Không thể chốt câu. Hãy thử lại.', true); }
      };
      rec.onstart = () => { if (active()) callbacks.onStart(); };
      rec.onresult = ({ resultIndex, results }) => {
        if (!active()) return;
        const interimSegments: string[] = [];
        // Rebuild the preview because interim entries can be revised or withdrawn.
        for (let i = 0; i < results.length; i++) {
          const part = results[i];
          if (part.isFinal) {
            if (i >= resultIndex) finalSegments[i] = part[0].transcript.trim();
          } else {
            interimSegments.push(part[0].transcript.trim());
          }
        }
        callbacks.onResult([...finalSegments, ...interimSegments].filter(Boolean).join(' '));
      };
      rec.onerror = ({ error }) => fail(error === 'not-allowed' || error === 'service-not-allowed'
        ? 'Hãy cho phép trình duyệt sử dụng micro.'
        : error === 'no-speech' ? noSpeech : 'Lỗi nhận diện giọng nói: ' + error);
      rec.onend = () => finish(finalSegments.filter(Boolean).join(' '));
      rec.start();
      return active();
    } catch {
      fail('Không thể bắt đầu ghi âm. Vui lòng thử lại.');
      return false;
    }
  }

  private clearSession(): void {
    this.session = 0;
    this.cancelCapture = this.stopCapture = undefined;
  }

  public abort(): void {
    const cancel = this.cancelCapture;
    this.clearSession();
    cancel?.();
  }

  public stop(): void {
    const stop = this.stopCapture;
    this.stopCapture = undefined;
    stop?.();
  }
}

export const speechService = new SpeechService();
