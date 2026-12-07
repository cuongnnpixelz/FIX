import * as THREE from 'three';

// v2 adds session identity; v1 provides backward-compatibility with older firmware.
export const TFT_HEADER_SIZE_V1 = 16;
export const TFT_HEADER_SIZE = 20;
export const TFT_MAGIC_0 = 0x54;
export const TFT_MAGIC_1 = 0x46;
export const TFT_PROTOCOL_VERSION_V1 = 1;
export const TFT_PROTOCOL_VERSION = 2;
export const TFT_MSG_FRAME_CHUNK = 1;
let nextSession = (Math.random() * 0xffffffff) >>> 0;

export class TFTFrameStreamer {
  constructor({ bridge, onStats, onError, onFrame, now = () => performance.now() } = {}) {
    Object.assign(this, { bridge, onStats, onError, onFrame, now });
    this.isCustomClock = Boolean(arguments[0]?.now);
    this.width = 320;
    this.height = 240;
    this.fps = 20;
    this.quality = 0.45;
    this.chunkSize = 4096;
    this.maxFrameSize = 65536;
    this.ackTimeoutMs = 2000;
    this.maxFrameAgeMs = 250;
    this.maxRecoveryAttempts = 2;
    this.enabled = false;
    this.state = 'IDLE';
    this.sessionId = 0;
    this.frameId = 1;
    this.pendingAck = null;
    this.isEncoding = false;
    this.asyncReadback = true;
    this.protocolVersion = 2;
    this.headerSize = 20;
    this.v1FallbackTimer = null;
    this.v1Detected = false;
    this.v2Detected = false;
    this.resetStats();
    this.tftCamera = new THREE.PerspectiveCamera(34, this.width / this.height, 0.1, 40);
    this.tftCamera.position.set(0, 0.88, 2.75);
    this.tftCamera.lookAt(0, 0.85, 0);
    this.renderTarget = new THREE.WebGLRenderTarget(this.width, this.height, {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat
    });
    this.pixelBuffer = new Uint8Array(this.width * this.height * 4);
    this.offscreenCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (this.offscreenCanvas) {
      this.offscreenCanvas.width = this.width;
      this.offscreenCanvas.height = this.height;
      this.offscreenCtx = this.offscreenCanvas.getContext('2d');
      this.imageData = this.offscreenCtx.createImageData(this.width, this.height);
    }
    bridge?.setTftStreamer(this);
  }

  resetStats() {
    this.counts = { web: 0, captured: 0, sent: 0, acked: 0, dropped: 0, failed: 0, skipped: 0 };
    this.rates = { webFps: 0, captureFps: 0, sendFps: 0, ackFps: 0 };
    this.sampleCounts = { ...this.counts };
    this.lastStatsTime = this.now();
    this.totalBytesSent = 0;
    this.timings = {};
    this.deviceStats = {};
  }

  setFPS(fps) { this.fps = Math.max(1, Math.min(30, Number(fps) || 20)); }
  setQuality(q) { this.quality = Math.max(0.3, Math.min(0.9, Number(q) || 0.45)); }
  setInvert(invert) { this.control({ type: 'tft_invert', invert: Boolean(invert) }); }
  setRotation(rotation) { this.control({ type: 'tft_rotation', rotation: Number(rotation) }); }
  control(data) {
    if (!this.bridge?.send(data)) this.onError?.('Không gửi được lệnh TFT: kết nối đang bận hoặc đã ngắt.');
  }

  start() {
    if (this.enabled) return true;
    if (!this.bridge?.connected || this.disposed) return false;
    this.enabled = true;
    this.resetStats();
    this.recoveryAttempts = 0;
    return this.beginSession();
  }

  beginSession() {
    this.sessionId = nextSession = (nextSession + 1) >>> 0 || 1;
    this.frameId = 1;
    this.pendingAck = null;
    this.state = 'STARTING';
    this.deadline = this.now() + this.ackTimeoutMs;
    this.lastCaptureTime = -Infinity;
    if (this.v1FallbackTimer) {
      clearTimeout(this.v1FallbackTimer);
      this.v1FallbackTimer = null;
    }
    const sent = this.bridge.send({ type: 'tft_stream_start', protocol: TFT_PROTOCOL_VERSION,
      sessionId: this.sessionId, width: this.width, height: this.height, chunkSize: this.chunkSize });
    if (!sent) { this.fail('Không gửi được yêu cầu bắt đầu TFT.'); return false; }

    // If v1 device was confirmed and is NOT a v2 device
    if (this.v1Detected && !this.v2Detected) {
      this.protocolVersion = 1;
      this.headerSize = 16;
      this.state = 'READY';
      this.reportStats(true);
      return true;
    }

    // Only if device has never announced v2, allow a fallback timer
    if (!this.v2Detected && !this.isCustomClock && typeof setTimeout !== 'undefined') {
      this.v1FallbackTimer = setTimeout(() => {
        if (this.enabled && this.state === 'STARTING' && !this.v2Detected) {
          console.log('[TFT] Chuyển sang giao thức v1 tương thích cho thiết bị hiện tại.');
          this.v1Detected = true;
          this.protocolVersion = 1;
          this.headerSize = 16;
          this.state = 'READY';
          this.reportStats(true);
        }
      }, 800);
    }

    this.reportStats(true);
    return true;
  }

  handleReady(data) {
    if (!data) return;

    // Detect v2 protocol announcement or session ready handshake
    if (data.protocol === 2 || data.protocol === TFT_PROTOCOL_VERSION) {
      this.v2Detected = true;
      this.v1Detected = false;
      this.protocolVersion = 2;
      this.headerSize = 20;
      if (this.v1FallbackTimer) {
        clearTimeout(this.v1FallbackTimer);
        this.v1FallbackTimer = null;
      }
      if (Number.isInteger(data.maxChunk) && data.maxChunk >= 256) {
        this.chunkSize = Math.min(4096, data.maxChunk);
      }
      if (Number.isInteger(data.maxFrameSize) && data.maxFrameSize >= 1) {
        this.maxFrameSize = Math.min(65536, data.maxFrameSize);
      }
      if (this.enabled && this.state === 'STARTING' && data.sessionId === this.sessionId && data.active) {
        this.state = 'READY';
        this.reportStats(true);
      }
      return;
    }

    // Detect v1 announcement (sent without protocol field or explicit protocol 1)
    if (data.protocol === 1 || (data.protocol === undefined && data.sessionId === undefined)) {
      this.v1Detected = true;
      this.v2Detected = false;
      this.protocolVersion = 1;
      this.headerSize = 16;
      if (this.v1FallbackTimer) {
        clearTimeout(this.v1FallbackTimer);
        this.v1FallbackTimer = null;
      }
      if (Number.isInteger(data.maxChunk) && data.maxChunk >= 256) {
        this.chunkSize = Math.min(4096, data.maxChunk);
      }
      if (this.enabled && this.state === 'STARTING') {
        this.state = 'READY';
        this.reportStats(true);
      }
      return;
    }
  }

  stop() {
    if (!this.enabled) return;
    if (this.v1FallbackTimer) {
      clearTimeout(this.v1FallbackTimer);
      this.v1FallbackTimer = null;
    }
    const sessionId = this.sessionId;
    this.enabled = false;
    this.pendingAck = null;
    this.state = 'IDLE';
    // Keep the lock until outstanding GPU/encoder work actually finishes.
    if (this.bridge?.connected && !this.bridge.send({ type: 'tft_stream_stop', sessionId })) this.bridge.disconnect();
    this.reportStats(true);
  }

  fail(message) {
    this.stop();
    this.state = 'ERROR';
    this.onError?.(message);
    this.reportStats(true);
  }

  recover(reason) {
    if (!this.enabled) return;
    if (this.v1FallbackTimer) {
      clearTimeout(this.v1FallbackTimer);
      this.v1FallbackTimer = null;
    }
    this.counts.failed++;
    this.pendingAck = null;
    if (++this.recoveryAttempts > this.maxRecoveryAttempts) {
      this.fail(`TFT đã dừng sau lỗi ${reason}. Kiểm tra thiết bị rồi bật lại.`);
      return;
    }
    // A confirmed new session drains/cancels old work. Timeout never unlocks JPEG sending.
    this.beginSession();
  }

  update(renderer, scene) {
    this.counts.web++;
    this.pollGpuTimer();
    if (this.pendingAck && this.pendingAck.queueDrainMs === undefined && this.bridge?.bufferedAmount === 0) {
      this.pendingAck.queueDrainMs = this.now() - this.pendingAck.sentAt;
      this.timings.queueDrainObservedMs = this.pendingAck.queueDrainMs;
    }
    this.reportStats();
    if (!this.enabled) return;
    if (!this.bridge?.connected) { this.handleDisconnected(); return; }
    const now = this.now();
    if ((this.state === 'STARTING' || this.state === 'WAITING_ACK') && now >= this.deadline) {
      this.recover('timeout');
      return;
    }
    if (now - this.lastCaptureTime < 1000 / this.fps) return;
    if (this.state !== 'READY' || this.isEncoding || !this.bridge.canSendBinary(0)) {
      this.lastCaptureTime = now;
      this.counts.skipped++;
      return;
    }
    if (!renderer || !scene || !this.offscreenCtx) return;
    this.lastCaptureTime = now;
    void this.captureAndStreamFrame(renderer, scene);
  }

  isCurrent(session) { return this.enabled && this.sessionId === session && this.bridge?.connected; }

  async captureAndStreamFrame(renderer, scene) {
    if (this.isEncoding || this.state !== 'READY' || !this.enabled) return;
    this.isEncoding = true;
    this.state = 'CAPTURING';
    const session = this.sessionId;
    const capturedAt = this.now();
    this.counts.captured++;
    try {
      const currentTarget = renderer.getRenderTarget();
      const face = renderer.getActiveCubeFace?.();
      const mip = renderer.getActiveMipmapLevel?.();
      let readback;
      let readStarted;
      try {
        renderer.setRenderTarget(this.renderTarget);
        const timer = this.beginGpuTimer(renderer);
        try { renderer.render(scene, this.tftCamera); }
        finally { if (timer) timer.gl.endQuery(timer.ext.TIME_ELAPSED_EXT); }
        this.timings.renderSubmitMs = this.now() - capturedAt; // CPU submission, not GPU elapsed time
        readStarted = this.now();
        if (this.asyncReadback && typeof renderer.readRenderTargetPixelsAsync === 'function') {
          try {
            readback = renderer.readRenderTargetPixelsAsync(this.renderTarget, 0, 0, this.width, this.height, this.pixelBuffer);
          } catch (error) { this.asyncReadback = false; throw error; }
        } else {
          renderer.readRenderTargetPixels(this.renderTarget, 0, 0, this.width, this.height, this.pixelBuffer);
        }
      } finally {
        renderer.setRenderTarget(currentTarget, face, mip); // restore before awaiting
      }
      try { await readback; }
      catch (err) { this.asyncReadback = false; throw err; }
      this.timings.readbackMs = this.now() - readStarted;
      if (this.asyncReadback && this.timings.readbackMs > 60) {
        this.asyncReadback = false;
      }
      if (!this.isCurrent(session)) return;
      if (this.now() - capturedAt > this.maxFrameAgeMs) { this.counts.dropped++; return; }
      const flipStarted = this.now();
      const rowBytes = this.width * 4;
      for (let y = 0; y < this.height; y++) {
        const offset = (this.height - 1 - y) * rowBytes;
        this.imageData.data.set(this.pixelBuffer.subarray(offset, offset + rowBytes), y * rowBytes);
      }
      this.offscreenCtx.putImageData(this.imageData, 0, 0);
      this.onFrame?.(this.offscreenCanvas);
      this.timings.flipMs = this.now() - flipStarted;
      this.state = 'ENCODING';
      const encodeStarted = this.now();
      const blob = await new Promise(resolve => this.offscreenCanvas.toBlob(resolve, 'image/jpeg', this.quality));
      if (!this.isCurrent(session)) return;
      if (!blob) throw new Error('JPEG encoder returned no image');
      const buffer = await blob.arrayBuffer();
      if (!this.isCurrent(session)) return;
      this.timings.encodeMs = this.now() - encodeStarted;
      if (this.now() - capturedAt > this.maxFrameAgeMs) { this.counts.dropped++; return; }
      this.sendJpegChunks(buffer, capturedAt);
    } catch (err) {
      if (this.isCurrent(session)) this.recover(err.message);
    } finally {
      this.isEncoding = false;
      if (this.isCurrent(session) && ['CAPTURING', 'ENCODING'].includes(this.state)) this.state = 'READY';
      if (this.disposed) this.releaseResources();
    }
  }

  sendJpegChunks(arrayBuffer, capturedAt = this.now()) {
    if (!this.enabled || !this.bridge?.connected || this.pendingAck ||
        !['READY', 'ENCODING'].includes(this.state)) return false;
    const headerSize = this.headerSize || (this.protocolVersion === 1 ? 16 : TFT_HEADER_SIZE);
    const protocolVersion = this.protocolVersion || TFT_PROTOCOL_VERSION;
    const totalSize = arrayBuffer.byteLength;
    if (!totalSize || totalSize > this.maxFrameSize) { this.recover('JPEG vượt giới hạn'); return false; }
    const totalChunks = Math.ceil(totalSize / this.chunkSize);
    if (!this.bridge.canSendBinary(totalSize + totalChunks * headerSize)) {
      this.counts.dropped++;
      this.state = 'READY';
      return false;
    }
    if (this.frameId > 0xffffffff) { this.beginSession(); return false; }
    const frameId = this.frameId++;
    const sessionId = this.sessionId;
    const started = this.now();
    this.state = 'SENDING';
    for (let i = 0; i < totalChunks; i++) {
      const offset = i * this.chunkSize;
      const length = Math.min(this.chunkSize, totalSize - offset);
      const packet = new Uint8Array(headerSize + length);
      const view = new DataView(packet.buffer);
      view.setUint8(0, TFT_MAGIC_0); view.setUint8(1, TFT_MAGIC_1);
      view.setUint8(2, protocolVersion); view.setUint8(3, TFT_MSG_FRAME_CHUNK);
      view.setUint32(4, frameId, true);
      view.setUint16(8, i, true); view.setUint16(10, totalChunks, true);
      view.setUint32(12, totalSize, true);
      if (protocolVersion >= 2) {
        view.setUint32(16, sessionId, true);
      }
      packet.set(new Uint8Array(arrayBuffer, offset, length), headerSize);
      if (!this.bridge.sendBinary(packet.buffer)) { this.recover('gửi frame không hoàn tất'); return false; }
    }
    const sentAt = this.now();
    this.timings.packetSendMs = sentAt - started;
    this.pendingAck = { frameId, sessionId, capturedAt, sentAt };
    this.deadline = sentAt + this.ackTimeoutMs;
    this.state = 'WAITING_ACK';
    this.counts.sent++;
    this.totalBytesSent += totalSize;
    return true;
  }

  handleAck(data) {
    const pending = this.pendingAck;
    if (!this.enabled || this.state !== 'WAITING_ACK' || !pending) return;
    if (this.protocolVersion >= 2 && data.sessionId !== undefined && data.sessionId !== pending.sessionId) return;
    if (data.frameId !== pending.frameId) return;
    this.timings.ackRttMs = this.now() - pending.sentAt;
    this.timings.captureToAckMs = this.now() - pending.capturedAt;
    this.timings.renderMs = Number(data.renderMs) || 0;
    this.timings.decodeMs = Number(data.decodeMs) || 0;
    this.timings.spiMs = Number(data.spiMs) || 0;
    this.lastAckedFrameId = data.frameId;
    this.pendingAck = null;
    this.counts.acked++;
    this.recoveryAttempts = 0;
    this.state = 'READY';
    this.lastCaptureTime = Math.min(this.lastCaptureTime, pending.capturedAt);
  }

  handleError(data) {
    if (!this.enabled) return;
    if (this.protocolVersion >= 2 && data.sessionId !== undefined && data.sessionId !== this.sessionId) return;
    if (this.state === 'STARTING' || data.frameId === this.pendingAck?.frameId) this.recover(data.error || 'frame error');
  }

  handleDeviceStats(data) {
    if (this.enabled && (data.sessionId === undefined || data.sessionId === this.sessionId)) {
      this.deviceStats = data;
      this.deviceStatsAt = this.now();
    }
  }

  handleDisconnected() {
    if (this.v1FallbackTimer) {
      clearTimeout(this.v1FallbackTimer);
      this.v1FallbackTimer = null;
    }
    this.enabled = false;
    this.pendingAck = null;
    this.state = 'DISCONNECTED';
    this.reportStats(true);
  }

  beginGpuTimer(renderer) {
    if (this.gpuTimer) return null;
    const gl = renderer.getContext?.();
    const ext = gl?.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!ext || !gl.createQuery || gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) return null;
    const query = gl.createQuery();
    if (!query) return null;
    gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
    this.gpuTimer = { gl, ext, query };
    return this.gpuTimer;
  }

  pollGpuTimer() {
    const timer = this.gpuTimer;
    if (!timer) return;
    const { gl, ext, query } = timer;
    if (gl.isContextLost()) { this.gpuTimer = null; return; }
    const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
    if (!disjoint && !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return;
    this.timings.gpuRenderMs = disjoint ? null : gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
    gl.deleteQuery(query);
    this.gpuTimer = null;
  }

  reportStats(force = false) {
    const now = this.now();
    const elapsed = now - this.lastStatsTime;
    if (elapsed < 1000 && !force) return;
    if (elapsed >= 1000) {
      for (const [key, counter] of Object.entries({ webFps: 'web', captureFps: 'captured', sendFps: 'sent', ackFps: 'acked' })) {
        this.rates[key] = Math.round((this.counts[counter] - this.sampleCounts[counter]) * 10000 / elapsed) / 10;
      }
      this.sampleCounts = { ...this.counts };
      this.lastStatsTime = now;
    }
    const device = now - (this.deviceStatsAt ?? -Infinity) < 2500 ? this.deviceStats : {};
    this.onStats?.({ status: this.state, enabled: this.enabled, targetFps: this.fps,
      ...this.rates, fps: device.displayFps ?? 0, displayFps: device.displayFps ?? 0,
      ...this.counts, ...this.timings, device,
      bufferedBytes: this.bridge?.bufferedAmount || 0,
      avgSizeKb: this.counts.sent ? +(this.totalBytesSent / this.counts.sent / 1024).toFixed(1) : 0 });
  }

  releaseResources() {
    if (this.gpuTimer) {
      this.gpuTimer.gl.deleteQuery(this.gpuTimer.query);
      this.gpuTimer = null;
    }
    this.renderTarget?.dispose();
    this.pixelBuffer = null;
    this.offscreenCanvas = null;
  }
  dispose() {
    if (this.v1FallbackTimer) {
      clearTimeout(this.v1FallbackTimer);
      this.v1FallbackTimer = null;
    }
    this.stop();
    this.disposed = true;
    if (!this.isEncoding) this.releaseResources();
  }
}
