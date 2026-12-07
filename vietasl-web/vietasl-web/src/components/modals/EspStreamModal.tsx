import React, { useState, useEffect } from 'react';
import { X, Tv, Wifi, WifiOff, CheckCircle2, AlertCircle, RefreshCw, Activity, ShieldCheck, Mic } from 'lucide-react';
import { canvasStreamer, StreamMetrics, StreamConfig } from '../../three/CanvasStreamer';

interface EspStreamModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const EspStreamModal: React.FC<EspStreamModalProps> = ({ isOpen, onClose }) => {
  const [metrics, setMetrics] = useState<StreamMetrics>(canvasStreamer.getMetrics());
  const [ipInput, setIpInput] = useState<string>(metrics.espIp);
  const [fpsInput, setFpsInput] = useState(() => canvasStreamer.getConfig().targetFps);
  const [qualityInput, setQualityInput] = useState(() => canvasStreamer.getConfig().jpegQuality);

  useEffect(() => {
    const unsubscribe = canvasStreamer.subscribe((m) => {
      setMetrics(m);
      setIpInput(m.espIp);
    });
    return () => unsubscribe();
  }, []);

  if (!isOpen) return null;

  const isConnected = metrics.status === 'connected';
  const isReconnecting = metrics.status === 'reconnecting';
  const isConnecting = metrics.status === 'connecting' || isReconnecting;
  const hasSession = isConnected || isConnecting;
  const disconnectMessage = {
    'ack-timeout': 'ESP32 chưa xác nhận khung hình.',
    'frame-too-large': 'ESP32 từ chối khung hình quá lớn.',
    'receiver-error': 'ESP32 báo lỗi khi nhận dữ liệu.',
    'connection-lost': 'Mất kết nối với ESP32.',
  };

  const handleToggleConnect = () => {
    if (hasSession) {
      canvasStreamer.disconnect();
    } else {
      canvasStreamer.updateConfig({
        targetFps: fpsInput,
        jpegQuality: qualityInput
      });
      canvasStreamer.connect(ipInput.trim());
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden border border-slate-100 flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#1447A6] to-[#2365DE] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center">
              <Tv size={18} className="text-white" />
            </div>
            <div>
              <h3 className="font-bold text-sm tracking-wide">Truyền màn hình ESP32 (Wi-Fi)</h3>
              <p className="text-[11px] text-blue-100">Phát hoạt ảnh 3D thời gian thực xuống màn hình LCD</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-white/20 flex items-center justify-center text-white transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 space-y-4 text-slate-700">
          {/* Status Box */}
          <div className={`p-3.5 rounded-xl border flex items-center justify-between transition-all ${
            isConnected
              ? 'bg-emerald-50/80 border-emerald-200 text-emerald-800'
              : isConnecting
              ? 'bg-amber-50/80 border-amber-200 text-amber-800'
              : 'bg-slate-50 border-slate-200 text-slate-700'
          }`}>
            <div className="flex items-center gap-3">
              <div className={`w-9 h-9 rounded-full flex items-center justify-center ${
                isConnected ? 'bg-emerald-500 text-white animate-pulse' : isConnecting ? 'bg-amber-500 text-white animate-spin' : 'bg-slate-300 text-slate-600'
              }`}>
                {isConnected ? <Wifi size={18} /> : isConnecting ? <RefreshCw size={18} /> : <WifiOff size={18} />}
              </div>
              <div>
                <p className="text-xs font-bold">
                  {isConnected ? (metrics.turn ? 'Đã kết nối với găng tay' : 'Đang truyền trực tiếp tới ESP32') : isReconnecting ? 'Đang kết nối lại với ESP32…' : isConnecting ? 'Đang kết nối tới ESP32...' : 'Chưa kết nối màn hình'}
                </p>
                <p className="text-[11px] opacity-80">
                  {isConnected
                    ? `${metrics.displayMode === 'ack' ? metrics.displayedFps + ' FPS trên TFT' : metrics.fps + ' FPS gửi'} • ${metrics.kbps} Kbit/s`
                    : metrics.disconnectReason ? disconnectMessage[metrics.disconnectReason] : `Địa chỉ: ws://${ipInput}:81/ws`}
                </p>
                {isConnected && metrics.displayMode === 'ack' && (
                  <p className="text-[11px]">Từ chụp đến xác nhận LCD: {metrics.captureToAckMs === null ? 'Đang đo…' : `${metrics.captureToAckMs} ms`}</p>
                )}
                {isConnected && metrics.frameTiming && (
                  <p className="text-[11px]">Tạo ảnh {metrics.frameTiming.encodeMs} ms • Xử lý trên bo {metrics.frameTiming.prepMs} ms • Ghi TFT {metrics.frameTiming.spiMs} ms</p>
                )}
                {isConnected && metrics.displayMode === 'legacy' && (
                  <p className="text-[11px]">Cập nhật firmware ESP32 để bật xác nhận LCD.</p>
                )}
                {isConnected && metrics.effectiveJpegQuality < qualityInput && (
                  <p className="text-[11px]">Đã giảm JPEG xuống {Math.round(metrics.effectiveJpegQuality * 100)}% để vừa giới hạn của ESP32.</p>
                )}
              </div>
            </div>
          </div>

          {/* Form IP Address */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Địa chỉ IP của mạch ESP32:
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={ipInput}
                onChange={(e) => setIpInput(e.target.value)}
                disabled={hasSession}
                placeholder="Ví dụ: 192.168.1.50"
                className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-hidden focus:ring-2 focus:ring-[#2365DE] disabled:bg-slate-100 disabled:text-slate-500 font-mono"
              />
              <button
                onClick={handleToggleConnect}
                className={`px-4 py-2 rounded-lg font-semibold text-xs transition-all shadow-xs cursor-pointer flex items-center gap-1.5 ${
                  isConnected
                    ? 'bg-rose-500 hover:bg-rose-600 text-white'
                    : isConnecting
                    ? 'bg-amber-500 hover:bg-amber-600 text-white'
                    : 'bg-[#1447A6] hover:bg-[#2365DE] text-white active:scale-95'
                }`}
              >
                {isConnected ? 'Ngắt kết nối' : isConnecting ? 'Hủy kết nối' : 'Kết nối'}
              </button>
            </div>
            <p className="text-[10px] text-slate-600 mt-1">
              (IP sẽ hiển thị trên màn hình LCD của ESP32 sau khi mạch khởi động xong).
            </p>
          </div>

          {/* Live Micro INMP441 Visualizer on ESP32 */}
          {isConnected && !metrics.turn && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Mic size={14} className="text-[#2365DE]" /> Micro ESP32 (INMP441 I2S)
                </span>
                <span className="text-[10px] text-slate-500 font-mono">
                  {metrics.audioPacketsReceived} gói tin
                </span>
              </div>
              <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-gradient-to-r from-emerald-400 via-blue-500 to-indigo-600 h-full transition-all duration-75 rounded-full"
                  style={{ width: `${Math.max(4, metrics.audioLevel)}%` }}
                />
              </div>
              <p className="text-[10px] text-slate-500">
                {metrics.audioLevel > 15 ? 'Đang nhận tín hiệu giọng nói...' : 'Đang lắng nghe âm thanh từ ESP32...'}
              </p>
            </div>
          )}

          {/* Stream Parameters */}
          <div className="grid grid-cols-3 gap-2.5 pt-1">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Độ phân giải LCD:
              </label>
              <select
                value={metrics.orientation || 'portrait'}
                onChange={(e) => {
                  const ori = e.target.value as 'portrait' | 'landscape';
                  canvasStreamer.updateConfig({ orientation: ori });
                }}
                disabled={isConnected}
                className="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-700 disabled:bg-slate-100"
              >
                <option value="portrait">240x320 (Dọc)</option>
                <option value="landscape">320x240 (Ngang)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Tốc độ (FPS):
              </label>
              <select
                value={fpsInput}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setFpsInput(val);
                  canvasStreamer.updateConfig({ targetFps: val });
                }}
                disabled={isConnected}
                className="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-700 disabled:bg-slate-100"
              >
                <option value={15}>15 FPS (Pin)</option>
                <option value={20}>20 FPS (Ổn định)</option>
                <option value={25}>25 FPS (Mượt)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Chất lượng nén:
              </label>
              <select
                value={qualityInput}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setQualityInput(val);
                  canvasStreamer.updateConfig({ jpegQuality: val });
                }}
                disabled={isConnected}
                className="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-700 disabled:bg-slate-100"
              >
                <option value={0.50}>50% (~3.5 KB)</option>
                <option value={0.65}>65% (~5.5 KB)</option>
                <option value={0.80}>80% (~8.0 KB)</option>
              </select>
            </div>
          </div>

          {/* Tips */}
          <div className="p-3 bg-blue-50/70 border border-blue-100 rounded-xl text-[11px] text-blue-900 space-y-1">
            <div className="font-semibold flex items-center gap-1 text-[#1447A6]">
              <ShieldCheck size={14} /> Mẹo kết nối ổn định:
            </div>
            <ul className="list-disc list-inside space-y-0.5 text-slate-600">
              <li>Điện thoại và ESP32-S3 phải cùng bắt chung một mạng Wi-Fi.</li>
              <li>Hỗ trợ hiển thị chuẩn <span className="font-semibold">240×320 Dọc</span> cho ST7789.</li>
              <li>{metrics.turn ? 'Bấm Nói trả lời trên trang avatar để mở một lượt micro.' : 'Nhận lời nói từ micro INMP441.'}</li>
            </ul>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
