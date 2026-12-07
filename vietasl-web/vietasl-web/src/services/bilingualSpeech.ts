import { Capacitor } from '@capacitor/core';
import { DEFAULT_MODEL, spokenAudioRequest } from './geminiRequest';

function encodeWav(chunks: Int16Array[], sampleRate: number) {
  const samples = chunks.reduce((n, chunk) => n + chunk.length, 0);
  const buffer = new Uint8Array(44 + samples * 2);
  const view = new DataView(buffer.buffer);
  const tag = (offset: number, name: string) => buffer.set(new TextEncoder().encode(name), offset);
  tag(0, 'RIFF');
  view.setUint32(4, buffer.length - 8, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, samples * 2, true);
  const pcm = new Int16Array(buffer.buffer, 44);
  let offset = 0;
  for (const chunk of chunks) { pcm.set(chunk, offset); offset += chunk.length; }
  let binary = '';
  for (let i = 0; i < buffer.length; i += 8192)
    binary += String.fromCharCode(...buffer.subarray(i, i + 8192));
  return btoa(binary);
}

async function transcribe(wav: string, key: string, signal: AbortSignal) {
  const device = Capacitor.isNativePlatform();
  const url = device ? `https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_MODEL}:generateContent` : '/api/hybrid/speech';
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (key) headers[device ? 'x-goog-api-key' : 'x-gemini-api-key'] = key;
  const response = await fetch(url, { method: 'POST', headers, signal,
    body: JSON.stringify(device ? spokenAudioRequest(wav) : { wav }) });
  const data = await response.json().catch(() => null);
  if (!device && (response.status === 404 || response.status === 405 || (response.ok && typeof data?.text !== 'string'))) {
    throw new Error('Máy chủ chưa hỗ trợ chế độ Auto. Hãy chọn Tiếng Việt hoặc English ở nút micro.');
  }
  if (!response.ok || !data) throw new Error(typeof data?.error === 'string' ? data.error : `Dịch vụ nhận giọng nói trả lỗi ${response.status}.`);
  const parts = data.candidates?.[0]?.content?.parts || [];
  return device ? parts.filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text || '').join('').trim() : data.text;
}

export function listenBilingual(key: string, started: () => void, processing: () => void,
                                result: (text: string) => void, fail: (message: string) => void) {
  const controller = new AbortController();
  let stream: MediaStream | undefined;
  let audio: AudioContext | undefined;
  let processor: ScriptProcessorNode | undefined;
  const chunks: Int16Array[] = [];
  let voice = false;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function release() {
    if (processor) { processor.onaudioprocess = null; processor.disconnect(); }
    stream?.getTracks().forEach(track => track.stop());
    if (audio && audio.state !== 'closed') void audio.close().catch(() => {});
    audio = undefined;
  }
  async function stop() {
    if (stopped || controller.signal.aborted) return;
    stopped = true;
    const rate = audio?.sampleRate;
    release();
    if (!rate || !chunks.length || !voice) { fail('Chưa nghe rõ câu. Mời bạn nói lại.'); return; }
    processing();
    timer = setTimeout(() => { controller.abort(); fail('Nhận giọng nói quá thời gian. Hãy thử lại.'); }, 30000);
    try {
      const text = await transcribe(encodeWav(chunks, rate), key, controller.signal);
      if (!controller.signal.aborted) result(text || '');
    } catch (e) {
      if (!controller.signal.aborted) fail(e instanceof Error ? e.message : 'Không nhận được giọng nói.');
    } finally { clearTimeout(timer); }
  }
  void (async () => {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Hãy mở web qua localhost hoặc HTTPS để sử dụng micro.');
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } });
    if (controller.signal.aborted || stopped) { release(); return; }
    audio = new AudioContext({ sampleRate: 16000 });
    await audio.resume();
    if (controller.signal.aborted || stopped || !audio) return;
    const source = audio.createMediaStreamSource(stream);
    processor = audio.createScriptProcessor(2048, 1, 1);
    let samples = 0;
    let lastVoice = 0;
    const rate = audio.sampleRate;
    processor.onaudioprocess = event => {
      const input = event.inputBuffer.getChannelData(0);
      const pcm = new Int16Array(input.length);
      let power = 0;
      for (let i = 0; i < input.length; i++) {
        power += input[i] * input[i];
        pcm[i] = Math.round(Math.max(-1, Math.min(1, input[i])) * 32767);
      }
      chunks.push(pcm);
      samples += pcm.length;
      if (Math.sqrt(power / pcm.length) > 0.006) { voice = true; lastVoice = samples; }
      if (samples >= 20 * rate || samples - lastVoice >= (voice ? 1.6 : 8) * rate) void stop();
    };
    source.connect(processor);
    processor.connect(audio.destination);
    started();
  })().catch(e => {
    release();
    if (!controller.signal.aborted) fail(e.name === 'NotAllowedError' ? 'Hãy cho phép VietASL sử dụng micro.' : e.message);
  });
  return { stop, cancel() { controller.abort(); clearTimeout(timer); release(); } };
}
