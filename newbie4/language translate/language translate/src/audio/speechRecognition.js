import { requestHybridApi } from '../nlp/hybridClient.js';
// Browser recognition owns the microphone for the entire utterance.
const messages = {
  'not-allowed': 'Micro bị chặn. Hãy cho phép dùng micro trong cài đặt trang web của điện thoại/trình duyệt rồi thử lại.',
  'service-not-allowed': 'Trình duyệt đã chặn dịch vụ nhận dạng giọng nói. Kiểm tra quyền micro/đọc chính tả trong Cài đặt.',
  'audio-capture': 'Không mở được micro. Kiểm tra thiết bị đầu vào và quyền micro của trình duyệt.',
  'network': 'Không kết nối được dịch vụ nhận dạng giọng nói. Kiểm tra mạng rồi nhấn micro để thử lại.',
  'no-speech': 'Chưa nghe thấy tiếng nói. Nhấn micro và nói khi trạng thái chuyển sang đang nghe.',
  'recognition-timeout': 'Micro không phản hồi hoặc đã hết thời gian nghe. Nhấn micro để thử lại; nếu vẫn lỗi, dùng micro trên bàn phím để nhập câu.',
  'language-not-supported': 'Dịch vụ nhận dạng chưa hỗ trợ ngôn ngữ đang chọn. Hãy nhập văn bản hoặc đổi ngôn ngữ.',
  'unsupported': 'Trình duyệt này chưa hỗ trợ nhận giọng nói. Bạn có thể dùng đọc chính tả của bàn phím hoặc nhập văn bản.',
  'insecure': 'Micro cần kết nối an toàn (HTTPS hoặc localhost). Hãy mở trang qua HTTPS hoặc Cloudflare Tunnel.',
  'aborted': 'Trình duyệt đã ngắt nhận dạng. Nhấn micro để thử lại.'
};

export function speechErrorMessage(code) {
  return messages[code] || 'Dịch vụ nhận dạng gặp lỗi. Nhấn micro để thử lại hoặc nhập văn bản.';
}

export class SpeechHandler {
  constructor(options = {}) {
    this.generation = 0;
    this.lang = options.lang || 'en-US';
    this.onInterim = options.onInterim || (() => {});
    this.onFinal = options.onFinal || (() => {});
    this.onError = options.onError || (() => {});
    this.onStatusChange = options.onStatusChange || (() => {});
    this.Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    // Keep one native session across iOS utterances instead of reopening the
    // microphone after every result. Audio uploads remain explicit opt-in only.
    const device = globalThis.navigator;
    this.continuous = options.continuous ??
      (/iPad|iPhone|iPod/.test(device?.userAgent || '') ||
       (device?.platform === 'MacIntel' && device?.maxTouchPoints > 1));
    this.preferRecording = options.preferRecording === true;
    this.session = null;
    this.mediaRecorder = null;
    this.isRecordingAudio = false;
    this.startingRecording = false;
    this.activeStream = null;
  }

  get isListening() {
    return this.session !== null || this.isRecordingAudio || this.startingRecording;
  }

  get canRecordAudio() {
    return !!globalThis.navigator?.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
  }

  get usesRecordedAudio() {
    return this.canRecordAudio && this.preferRecording;
  }

  setLanguage(langCode) {
    this.cancelListening();
    this.lang = langCode;
  }

  startListening() {
    if (this.isListening || this.uploadController) {
      this.cancelListening();
    }
    if (!window.isSecureContext) return this.onError('insecure');
    if (this.usesRecordedAudio) return this.startMediaRecording();
    if (!this.Recognition) return this.onError('unsupported');

    try {
      const session = new this.Recognition();
      this.session = session;
      session.lang = this.lang;
      session.continuous = this.continuous;
      session.interimResults = true;
      this.stopping = false;
      let latestTranscript = '';
      let hasFinalTranscript = false;
      const deliveredResults = new Set();

      const finish = (error, transcript, ended = false) => {
        if (this.session !== session) return;
        this.clearRecognitionTimers();
        this.session = null;
        this.finishRecognition = null;
        this.stopping = false;
        // Normal results finish on `end`, after the browser releases the mic.
        // Abort only when recovering from a missing event or an error.
        if (!ended) {
          try { session.abort(); } catch {}
        }
        this.onStatusChange(transcript ? 'PROCESSING' : 'IDLE');
        if (transcript) this.onFinal(transcript);
        else if (error) this.onError(error);
      };
      this.finishRecognition = error => finish(error, latestTranscript);

      const armListeningTimeout = milliseconds => {
        clearTimeout(this.recognitionTimer);
        this.recognitionTimer = setTimeout(() => finish('recognition-timeout', latestTranscript), milliseconds);
      };

      session.onstart = () => {
        if (this.session !== session || this.stopping) return;
        // Detect a silent iOS restart promptly instead of showing LISTENING forever.
        armListeningTimeout(this.continuous ? 15000 : 60000);
        this.onStatusChange('LISTENING');
      };

      session.onresult = event => {
        if (this.session !== session) return;
        if (this.continuous) {
          const results = Array.from(event.results);
          const finalWords = [];
          // Final entries are stable by index. Ignore duplicate callbacks, but
          // allow the same phrase at a new index (a genuinely new utterance).
          results.forEach((result, index) => {
            if (!result.isFinal || deliveredResults.has(index)) return;
            deliveredResults.add(index);
            const text = result[0]?.transcript?.trim();
            if (text) finalWords.push(text);
          });
          latestTranscript = results.filter(result => !result.isFinal)
            .map(result => result[0]?.transcript?.trim()).filter(Boolean).join(' ');
          if (!this.stopping) armListeningTimeout(60000);
          if (finalWords.length) this.onFinal(finalWords.join(' '));
          if (this.session === session && latestTranscript) this.onInterim(latestTranscript);
          return;
        }
        const results = Array.from(event.results).slice(event.resultIndex);
        const words = final => results.filter(item => item.isFinal === final)
          .map(item => item[0]?.transcript?.trim()).filter(Boolean).join(' ');

        const finalText = words(true);
        if (finalText) {
          latestTranscript = finalText;
          hasFinalTranscript = true;
          this.stopListening();
        } else if (!hasFinalTranscript) {
          const interimText = words(false);
          if (interimText) {
            latestTranscript = interimText;
            this.onInterim(interimText);
          }
        }
      };

      session.onerror = event => {
        const err = event.error;
        if (latestTranscript && ['aborted', 'no-speech', 'network'].includes(err)) {
          finish(null, latestTranscript);
          return;
        }
        finish((this.stopping && ['aborted', 'no-speech'].includes(err)) ||
          (deliveredResults.size && err === 'no-speech') ? null : err);
      };

      session.onend = () => {
        finish(this.stopping || deliveredResults.size ? null : 'no-speech', latestTranscript, true);
      };
      // Some mobile sessions stop capturing without producing a final result.
      // Ask for the result and bound the wait instead of leaving LISTENING on.
      session.onspeechend = () => {
        if (this.session === session && !this.continuous) this.stopListening();
      };
      session.onaudioend = () => {
        if (this.session === session) this.stopListening();
      };

      this.onStatusChange('MIC_STARTING');
      this.recognitionTimer = setTimeout(() => finish('recognition-timeout'), 12000);
      session.start();
    } catch (error) {
      this.clearRecognitionTimers();
      this.session = null;
      this.finishRecognition = null;
      this.stopping = false;
      this.onStatusChange('IDLE');
      this.onError(error.name === 'NotAllowedError' ? 'not-allowed' : error.name);
    }
  }

  stopListening() {
    if (this.startingRecording) { this.cancelListening(); this.onStatusChange('IDLE'); return; }
    if (this.isRecordingAudio) {
      this.stopMediaRecording();
      return;
    }
    const session = this.session;
    if (!session || this.stopping) return;
    this.stopping = true;
    clearTimeout(this.recognitionTimer);
    this.onStatusChange('MIC_STOPPING');
    // Give final results time to arrive; retain interim text if `end` is lost.
    this.recognitionStopTimer = setTimeout(() => {
      if (this.session === session) this.finishRecognition?.(null);
    }, 2000);
    try {
      session.stop();
    } catch {
      this.finishRecognition?.(null);
    }
  }

  clearRecognitionTimers() {
    clearTimeout(this.recognitionTimer);
    clearTimeout(this.recognitionStopTimer);
  }

  cancelListening() {
    this.generation++;
    this.clearRecognitionTimers();
    this.finishRecognition = null;
    this.uploadController?.abort();
    this.uploadController = null;
    this.startingRecording = false;
    this.stopping = false;
    this.cleanupMediaRecording();
    const session = this.session;
    this.session = null;
    if (session) {
      try {
        session.abort();
      } catch {}
    }
    this.onStatusChange('IDLE');
  }

  async startMediaRecording() {
    if (this.session || this.isRecordingAudio || this.startingRecording) return;
    if (!window.isSecureContext) return this.onError('insecure');
    if (!this.canRecordAudio) {
      return this.onError('unsupported');
    }

    const generation = ++this.generation;
    this.startingRecording = true;
    this.recordingPermissionTimer = setTimeout(() => {
      if (generation !== this.generation) return;
      this.cancelListening();
      this.onError('recognition-timeout');
    }, 15000);
    try {
      this.onStatusChange('MIC_STARTING');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (generation !== this.generation) { stream.getTracks().forEach(t => t.stop()); return; }
      clearTimeout(this.recordingPermissionTimer);
      this.startingRecording = false;
      this.activeStream = stream;
      const chunks = [];
      const formats = this.preferRecording
        ? ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm']
        : ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'];
      const mimeType = formats.find(type => MediaRecorder.isTypeSupported(type)) || '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      this.mediaRecorder = recorder;
      this.isRecordingAudio = true;
      this.stopping = false;
      const isCurrent = () => generation === this.generation && this.mediaRecorder === recorder;

      recorder.ondataavailable = e => {
        if (isCurrent() && e.data && e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstart = () => {
        if (!isCurrent() || this.stopping) return;
        this.onStatusChange('RECORDING');
        this.onInterim('Đang thu âm... Nhấn lại micro khi nói xong.');
      };

      recorder.onerror = () => {
        if (!isCurrent()) return;
        this.cleanupMediaRecording();
        this.onStatusChange('IDLE');
        this.onError('audio-capture');
      };

      recorder.onstop = async () => {
        if (!isCurrent()) return;
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunks, { type: finalMime });
        this.cleanupMediaRecording();
        if (blob.size === 0) {
          this.onStatusChange('IDLE');
          this.onError('no-speech');
          return;
        }
        await this.transcribeAudioBlob(blob, finalMime);
      };

      recorder.start();
      this.recordingTimer = setTimeout(() => this.stopMediaRecording(), 60000);
    } catch (err) {
      if (generation !== this.generation) return;
      this.startingRecording = false;
      this.cleanupMediaRecording();
      this.onStatusChange('IDLE');
      this.onError(err.name === 'NotAllowedError' ? 'not-allowed' : 'audio-capture');
    }
  }

  stopMediaRecording() {
    const recorder = this.mediaRecorder;
    if (!recorder || this.stopping) return;
    this.stopping = true;
    clearTimeout(this.recordingTimer);
    this.onStatusChange('MIC_STOPPING');
    const failed = () => {
      if (this.mediaRecorder !== recorder) return;
      this.cleanupMediaRecording();
      this.onStatusChange('IDLE');
      this.onError('audio-capture');
    };
    this.recordingStopTimer = setTimeout(failed, 5000);
    try { if (recorder.state !== 'inactive') recorder.stop(); } catch { failed(); }
  }

  cleanupMediaRecording() {
    clearTimeout(this.recordingTimer);
    clearTimeout(this.recordingPermissionTimer);
    clearTimeout(this.recordingStopTimer);
    this.isRecordingAudio = false;
    this.startingRecording = false;
    this.stopping = false;
    const recorder = this.mediaRecorder;
    this.mediaRecorder = null;
    if (recorder) {
      recorder.onstart = recorder.ondataavailable = recorder.onerror = recorder.onstop = null;
      try { if (recorder.state !== 'inactive') recorder.stop(); } catch {}
    }
    if (this.activeStream) {
      try { this.activeStream.getTracks().forEach(t => t.stop()); } catch {}
      this.activeStream = null;
    }
  }

  async transcribeAudioBlob(blob, mimeType) {
    this.uploadController?.abort();
    const controller = this.uploadController = new AbortController();
    const generation = this.generation;
    const sourceLanguage = this.lang;
    this.onStatusChange('PROCESSING');
    try {
      if (blob.size > 6 * 1024 * 1024) throw new Error('Audio tối đa 6 MB. Hãy ghi âm dưới 60 giây.');
      const audio = await this.blobToBase64(blob);
      if (controller.signal.aborted) return;
      const data = await requestHybridApi('transcribe', { method: 'POST', signal: controller.signal,
        body: { audio, mimeType, sourceLanguage } });
      if (generation !== this.generation || controller.signal.aborted) return;
      if (data.text?.trim()) this.onFinal(data.text.trim());
      else { this.onStatusChange('IDLE'); this.onError('no-speech'); }
    } catch (error) {
      if (generation === this.generation && !controller.signal.aborted) {
        this.onStatusChange('IDLE');
        this.onError(error);
      }
    } finally {
      if (this.uploadController === controller) this.uploadController = null;
    }
  }

  async transcribeAudioFile(file) {
    if (file) return this.transcribeAudioBlob(file, file.type || 'audio/wav');
  }

  blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = reader.result;
        const b64 = res.includes(',') ? res.split(',')[1] : res;
        resolve(b64);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  /**
   * Fallback simulator for headless or environments without physical microphone
   */
  simulateSpeechInput(sampleText) {
    const defaultPhrases = {
      'en-US': 'What is your name?',
      'vi-VN': 'Bạn tên là gì?',
    };

    const text = sampleText || defaultPhrases[this.lang] || 'Hello, nice to meet you';
    this.onStatusChange('LISTENING');

    // Simulate real-time word-by-word streaming
    const words = text.split(' ');
    let current = '';
    let index = 0;

    const interval = setInterval(() => {
      if (index < words.length) {
        current += (index > 0 ? ' ' : '') + words[index];
        this.onInterim(current);
        index++;
      } else {
        clearInterval(interval);
        setTimeout(() => {
          this.onStatusChange('PROCESSING');
          this.onFinal(text);
        }, 300);
      }
    }, 280);
  }
}
