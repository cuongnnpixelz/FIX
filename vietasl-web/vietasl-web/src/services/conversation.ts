import { create } from 'zustand';
import { speechService, type SpeechService } from './speech';
import { useAppStore } from '../stores/appStore';
import { usePlayerStore } from '../stores/playerStore';
import { useSettingsStore } from '../stores/settingsStore';
import { useTranslationStore } from '../stores/translationStore';
import { globalRigController } from '../three/AvatarCanvas';
import { canvasStreamer, canReserveReply, type CanvasStreamer, type DeviceReply, type ReplySource, type StreamMetrics } from '../three/CanvasStreamer';
import type { ASLCompilationResult } from '../types';

type MicrophonePhase = 'idle' | 'starting' | 'listening' | 'processing' | 'error';
type MicrophoneState = {
  phase: MicrophonePhase;
  source?: 'browser' | 'board';
  partial?: string;
};
interface ConversationState {
  microphone: MicrophoneState;
  connection: StreamMetrics['status'];
  glove: 'idle' | 'recognizing' | 'unknown';
  speaker: 'idle' | 'speaking' | 'unknown' | 'unmonitored';
  turn: StreamMetrics['turn'];
  boardMic: boolean;
  canReserve: boolean;
  busy: boolean;
  playing: boolean;
  canReplay: boolean;
}
interface RenderedReply { text: string; result: ASLCompilationResult }
interface Operation {
  source: ReplySource;
  device?: DeviceReply;
  processing?: boolean;
  hasText?: boolean;
  releaseSpeaker?: () => void;
}
interface Playback { operation: Operation; trigger: number; rendered: RenderedReply }

export function microphoneStatus({ phase, partial, source }: MicrophoneState): string {
  if (phase === 'starting') return source === 'board' ? 'Đang chờ micro trên găng…' : 'Đang mở micro…';
  if (phase === 'listening') return partial || (source === 'board' ? 'Mời nói vào micro trên găng' : 'Đang lắng nghe…');
  if (phase === 'processing') return 'Đang nhận giọng nói…';
  return '';
}

function deviceState({ status, turn, boardMic, protocolVersion, device }: StreamMetrics) {
  const speaker: ConversationState['speaker'] = status === 'disconnected' ? 'unmonitored'
    : status !== 'connected' ? 'unknown'
    : protocolVersion >= 2 ? !device ? 'unknown' : device.speaker === 'idle' ? 'idle' : 'speaking'
    : !turn || turn.phase === 'warmup' ? 'unknown'
    : turn.phase === 'speaking' ? 'speaking' : 'idle';
  const glove: ConversationState['glove'] = device ? device.glove === 'warmup' ? 'unknown' : device.glove
    : !turn || turn.phase === 'warmup' ? 'unknown'
    : turn.phase === 'signing' ? 'recognizing' : 'idle';
  return { connection: status, turn, boardMic, speaker, glove, canReserve: canReserveReply(turn, protocolVersion) };
}

export class ConversationCoordinator {
  readonly state = create<ConversationState>(() => ({
    connection: 'disconnected',
    glove: 'unknown',
    speaker: 'unmonitored',
    turn: null,
    boardMic: false,
    canReserve: false,
    microphone: { phase: 'idle' },
    busy: false,
    playing: false,
    canReplay: false,
  }));
  private active?: Operation;
  private playback?: Playback;
  private lastReply?: RenderedReply;
  private readonly unsubscribes: (() => void)[];

  constructor(
    private readonly stream: Pick<CanvasStreamer, 'subscribe' | 'subscribeSpeech' | 'startReply' | 'isReplyActive' | 'replyCommand' | 'holdSpeaker'>,
    private readonly speech: Pick<SpeechService, 'startListening' | 'stop' | 'abort'>,
  ) {
    this.unsubscribes = [
      stream.subscribe(metrics => {
        const current = this.state.getState();
        const next = deviceState(metrics);
        if (next.connection !== current.connection || next.turn !== current.turn || next.boardMic !== current.boardMic ||
            next.speaker !== current.speaker || next.glove !== current.glove || next.canReserve !== current.canReserve) {
          this.state.setState(next);
        }
        const operation = this.active;
        if (operation?.source !== 'board' || !operation.device || operation.hasText) return;
        if (!stream.isReplyActive(operation.device)) this.fail(operation, 'Micro trên găng đã mất kết nối hoặc hết lượt.');
        else if (metrics.turn?.phase === 'processing') this.setMicrophone(operation, 'processing');
      }),
      stream.subscribeSpeech((text, device) => {
        const operation = this.active;
        if (device) {
          if (operation?.source === 'board' && operation.device === device && stream.isReplyActive(device)) {
            void this.translate(operation, text);
          }
        } else if (!operation) {
          // Older devices can send untagged speech without a dialog.
          void this.submit(text, false);
        }
      }),
      usePlayerStore.subscribe(({ playTrigger, status }) => {
        const playback = this.playback;
        if (!playback) return;
        if (playTrigger !== playback.trigger || status === 'idle' || status === 'finished') {
          this.finishPlayback(playTrigger === playback.trigger && status === 'finished');
        }
      }),
    ];
  }

  startBrowser(onPlayback?: () => void): boolean {
    if (this.active) return false;
    const { speaker, turn, canReserve } = this.state.getState();
    if (speaker === 'speaking' || speaker === 'unknown' || turn?.phase === 'board') {
      useAppStore.getState().showToast(speaker === 'speaking' ? 'Chờ găng đọc xong rồi mở micro.'
        : speaker === 'unknown' ? 'Chưa rõ trạng thái loa. Hãy chờ kết nối ổn định hoặc ngắt kết nối để dùng micro cục bộ.'
        : 'Micro trên găng đang thu âm.');
      return false;
    }

    const operation = this.begin('browser');
    operation.releaseSpeaker = this.stream.holdSpeaker(() => {
      if (this.active === operation && !operation.processing) {
        useAppStore.getState().showToast('Găng chưa xác nhận giữ loa. Micro trình duyệt vẫn đang hoạt động.');
      }
    });
    const { speechLanguage, geminiApiKey } = useSettingsStore.getState().settings;
    const started = this.speech.startListening(speechLanguage, {
      onStart: () => {
        if (!operation.processing) this.setMicrophone(operation, 'listening');
      },
      onResult: partial => {
        if (this.active === operation) {
          const { microphone } = this.state.getState();
          this.state.setState({ microphone: { ...microphone, partial } });
        }
      },
      onProcessing: () => this.processing(operation),
      onEnd: () => this.processing(operation),
      onFinal: text => {
        void this.translate(operation, text).then(played => { if (played) onPlayback?.(); });
      },
      onError: message => this.fail(operation, message),
    }, geminiApiKey);
    if (!started) {
      if (this.active === operation) this.fail(operation, 'Micro đang bận. Hãy thử lại.');
      return false;
    }
    // The device reservation can protect against echo and enable TFT display when granted.
    // Start the local recognizer from the original user gesture.
    if (canReserve) void this.attachDevice(operation);
    return true;
  }

  startBoard(): void {
    if (this.active) return;
    const { canReserve, boardMic, speaker } = this.state.getState();
    if (!boardMic || !canReserve || speaker !== 'idle') return;
    void this.attachDevice(this.begin('board'));
  }

  stopBrowser(): void {
    const operation = this.active;
    if (operation?.source !== 'browser' || this.state.getState().microphone.phase !== 'listening') return;
    this.setMicrophone(operation, 'processing');
    this.speech.stop();
  }

  async submit(input: string, mirror = true): Promise<boolean> {
    const text = input.trim();
    if (!text || this.active) return false;
    const operation = this.begin('text');
    if (mirror && this.state.getState().canReserve) void this.attachDevice(operation);
    return this.translate(operation, text);
  }

  replay(): void {
    if (!this.lastReply || this.active) return;
    const operation = this.begin('text');
    if (this.state.getState().canReserve) void this.attachDevice(operation);
    this.play(operation, this.lastReply);
  }

  cancel(): void {
    const operation = this.active;
    if (operation) {
      const capture = operation.source === 'browser' && !operation.hasText;
      if (capture) this.speech.abort();
      this.end(operation);
    } else if (this.playback) {
      this.finishPlayback(false);
      globalRigController?.stop();
      usePlayerStore.getState().setStatus('idle');
    }
  }

  dispose(): void {
    this.cancel();
    this.finishPlayback(false);
    this.unsubscribes.forEach(unsubscribe => unsubscribe());
  }

  private begin(source: ReplySource): Operation {
    const operation = { source };
    this.active = operation;
    this.state.setState({ busy: true, microphone: source === 'text' ? { phase: 'idle' } : { phase: 'starting', source } });
    return operation;
  }

  private setMicrophone(operation: Operation, phase: MicrophonePhase): void {
    if (this.active !== operation || operation.source === 'text') return;
    const { microphone } = this.state.getState();
    if (microphone.phase !== phase) this.state.setState({ microphone: { phase, source: operation.source } });
  }

  private processing(operation: Operation): void {
    if (this.active !== operation || operation.processing) return;
    operation.processing = true;
    operation.releaseSpeaker?.();
    operation.releaseSpeaker = undefined;
    this.setMicrophone(operation, 'processing');
    if (operation.device) this.stream.replyCommand('processing', operation.device);
  }

  private async attachDevice(operation: Operation): Promise<void> {
    const device = await this.stream.startReply(operation.source);
    if (this.active !== operation && this.playback?.operation !== operation) {
      if (device) this.stream.replyCommand('end', device);
      return;
    }
    if (!device || !this.stream.isReplyActive(device)) {
      if (operation.source === 'board') this.fail(operation, 'Găng chưa xác nhận micro. Hãy thử lại hoặc chọn micro trình duyệt.');
      return;
    }
    operation.device = device;
    if (operation.source === 'board') this.setMicrophone(operation, 'listening');
    if (operation.source === 'browser' && operation.processing) this.stream.replyCommand('processing', device);
    if (this.playback?.operation === operation) this.stream.replyCommand('play', device);
  }

  private async translate(operation: Operation, input: string): Promise<boolean> {
    if (this.active !== operation || operation.hasText) return false;
    const text = input.trim();
    if (!text) { this.fail(operation, 'Chưa nhận được nội dung. Hãy thử lại.'); return false; }
    operation.hasText = true;
    if (operation.source === 'browser') this.processing(operation);
    this.state.setState({ microphone: { phase: 'idle' } });
    const translation = useTranslationStore.getState();
    translation.setInputText(text);
    try {
      const result = await translation.translateText(text, true);
      if (this.active !== operation) return false;
      if (!result.clip && !result.tokens?.length) {
        this.fail(operation, 'Chưa có ký hiệu cho câu này. Bạn có thể thử câu khác.');
        return false;
      }
      this.play(operation, { text, result });
      return true;
    } catch {
      this.fail(operation, 'Chưa dịch được câu. Hãy thử lại.');
      return false;
    }
  }

  private play(operation: Operation, rendered: RenderedReply): void {
    this.finishPlayback(false);
    this.active = undefined;
    const player = usePlayerStore.getState();
    this.playback = { operation, rendered, trigger: player.playTrigger + 1 };
    const { result, text } = rendered;
    player.playClipNow(result.clip, text, result.segments[0]?.gloss, result.tokens);
    if (operation.device) this.stream.replyCommand('play', operation.device);
    this.state.setState({ busy: false, playing: true });
  }

  private finishPlayback(completed: boolean): void {
    const playback = this.playback;
    if (!playback) return;
    this.playback = undefined;
    if (completed) this.lastReply = playback.rendered;
    if (playback.operation.device) this.stream.replyCommand('end', playback.operation.device, false, completed);
    this.state.setState({ playing: false, canReplay: !!this.lastReply });
  }

  private end(operation: Operation, retry = false): void {
    this.active = undefined;
    operation.releaseSpeaker?.();
    if (operation.device) this.stream.replyCommand('end', operation.device, retry);
    this.state.setState({ busy: false, microphone: { phase: retry && !operation.hasText ? 'error' : 'idle' } });
  }

  private fail(operation: Operation, message: string): void {
    if (this.active !== operation) return;
    this.end(operation, true);
    useAppStore.getState().showToast(message);
  }
}

export const conversation = new ConversationCoordinator(canvasStreamer, speechService);
