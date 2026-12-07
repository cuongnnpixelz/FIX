# Vì sao avatar trên TFT ST7789 chậm và giật — phân tích nguyên nhân và cách xử lý

Phân tích dựa trên mã nguồn hiện tại (nhánh làm việc, sau đợt sửa "v2" đã mô tả trong
[`docs/tft-streaming.md`](tft-streaming.md)). Mọi con số thời gian dưới đây là **ước lượng
từ mã nguồn và thông số phần cứng**, không phải benchmark trên board của bạn. Các trường
số đo thật đã được firmware/badge thu sẵn — xem mục 2.

---

## TL;DR — bốn nguyên nhân, xếp theo mức tác động

| # | Nguyên nhân | Bản chất | Ảnh hưởng |
|---|---|---|---|
| 1 | **Giao thức khoá tuần tự 1 khung in-flight** (`src/hardware/tftFrameStreamer.js:227-264`, `:144-153`) | FPS = 1 / **tổng** mọi giai đoạn, không phải 1 / giai đoạn lớn nhất | Mất 20–40 % FPS lẽ ra có được |
| 2 | **Trần thiết bị: decode JPEG + ghi SPI 40 MHz** (`testmic/testmic.ino:383-415`) | 153.600 byte RGB565 ⇒ **30,7 ms SPI cố định** + decode không tăng tốc phần cứng | Trần cứng ~45–95 ms/khung ⇒ **≤ 12–20 fps** |
| 3 | **Web render cảnh 2 lần mỗi frame, lần thứ hai render lại shadow map 2048²** (`src/main.js:84-85`, `:768-771`, `tftFrameStreamer.js:175-190`) | `shadowMap.autoUpdate = true` ⇒ mỗi `render()` vẽ lại toàn bộ shadow map | Vòng lặp web tụt FPS, kéo theo mục 3.4 |
| 4 | **Đồng hồ animation bị kẹp `Math.min(delta, 0.05)`** (`src/main.js:746`, `src/avatar/animationMixer.js:130`) | Dưới 20 fps, animation **chạy chậm thật** so với đồng hồ thực | Đúng hiện tượng "biểu diễn chậm" |

Ngoài ra còn hai lỗi nhỏ nhưng âm thầm làm tệ thêm: async readback tự hạ cấp **vĩnh viễn**
sang readback đồng bộ (`tftFrameStreamer.js:194-196`), và vòng lặp stream chỉ chạy trong
`requestAnimationFrame` nên **tab bị ẩn/che là gần như đứng hình**.

---

## 1. Một khung hình đi qua những đâu

```
main RAF (60 fps)
├─ renderer.render(scene, camera)        ← main view + shadow map 2048²
└─ tftStreamer.update()
   └─ captureAndStreamFrame()
      ├─ renderer.render(scene, tftCamera)   ← LẦN 2, lại render shadow map 2048²
      ├─ readRenderTargetPixelsAsync()        ← GPU → CPU, poll setTimeout 4 ms
      ├─ flip 240 dòng + putImageData
      ├─ canvas.toBlob('image/jpeg', 0.45)    ← encode trên main thread
      └─ sendJpegChunks()  → 3 message WS 4096 B  →  WAITING_ACK  (khoá!)
                                                        │
ESP32 loop (Core 1)  ── webSocket.loop() ── nhận chunk ──▶ Receiver (64 KB PSRAM)
                                                        │ đủ frame
                                    tftJobs[1] ──▶ tftRenderTask (Core 1)
                                                        ├─ JpegDec.decodeArray + read() từng MCU
                                                        ├─ memcpy dải 320×16 vào tftStripe (RAM nội)
                                                        └─ tft.writePixels() 31 ms SPI đồng bộ
                                                        │
                                    tftResults[1] ──▶ loop() gửi tft_frame_ack
                                                        │
browser nhận ACK ──▶ READY ──▶ mới được capture khung kế tiếp
```

Điểm mấu chốt: **ACK là điều kiện để capture khung kế tiếp**. Vì vậy toàn bộ chuỗi nằm trên
một đường thẳng, không có gì chồng lên nhau.

---

## 2. Công thức và ngân sách thời gian

```
FPS_TFT ≈ 1 / (T_capture + T_encode + T_send + T_decode + T_spi + T_ack)
```

| Giai đoạn | Chạy ở | Ước lượng | Đọc số thật ở đâu |
|---|---|---|---|
| render khung TFT + shadow map | browser/GPU | 4–12 ms | `renderSubmitMs`, `gpuRenderMs` |
| readback async (Three.js poll 4 ms) | browser/GPU | 6–12 ms | `readbackMs` |
| flip + `putImageData` | browser | 1–2 ms | `flipMs` |
| JPEG encode (`toBlob`) | browser | 4–10 ms | `encodeMs` |
| gửi 2–3 message WS + WiFi | browser→ESP32 | 5–20 ms | `packetSendMs` |
| **decode JPEG 320×240** | ESP32-S3 @240 MHz | **30–70 ms** | `decodeMs` |
| **ghi SPI 40 MHz** | ESP32-S3 | **31–40 ms** | `spiMs` |
| ACK về | WiFi | 1–5 ms | `ackRttMs` |

Tổng: **~85–160 ms ⇒ 6–12 fps**, khớp với hiện tượng bạn gặp.

Hai trần cứng cần nhớ:

- **Trần SPI**: 320 × 240 × 2 byte = 153.600 byte; ở 40 MHz là **30,72 ms** ⇒ tối đa lý
  thuyết **32,6 fps** cho *riêng* việc đẩy điểm ảnh, chưa tính decode. Ở 80 MHz là 15,36 ms.
  Đây là lý do mọi nỗ lực "tăng FPS mục tiêu" trên giao diện đều vô ích nếu chưa giảm chi phí
  thiết bị.
- **Trần decode**: ESP32-S3 **không có bộ giải mã JPEG phần cứng**; `JPEGDecoder` 2.0.0 chạy
  thuần CPU. Decode 320×240 tốn cùng bậc với SPI, nên hai giai đoạn này cộng lại thành
  ~70 % thời gian mỗi khung.

### Cách đọc số đo (rê chuột lên badge TFT, hoặc Serial Monitor)

| Dấu hiệu | Kết luận |
|---|---|
| `decodeMs + spiMs` ≈ 70–95 ms | Thiết bị là nút cổ chai → làm mục 4.P2 |
| `readbackMs + encodeMs` > 40 ms | Browser là nút cổ chai → làm mục 4.P0 |
| `webFps` < 30 | Vòng lặp web quá tải → animation sẽ bị chậm (mục 3.4) |
| `captureFps` cao nhưng `sendFps` thấp | Đang chờ ACK/mạng → mục 4.P1, P3 |
| `dropped` tăng liên tục | Ảnh bị bỏ vì cũ quá 250 ms (`maxFrameAgeMs`) |
| `ackRttMs` dao động mạnh | WiFi 2,4 GHz yếu/nhiễu → đổi kênh, lại gần router |

---

## 3. Nguyên nhân gốc — chi tiết

### 3.1 Khoá tuần tự một khung (nguyên nhân kiến trúc lớn nhất)

`sendJpegChunks()` đặt `this.pendingAck` (`tftFrameStreamer.js:258`), và `update()` chỉ cho
capture khi `state === 'READY'` (`:149`). Trong `WAITING_ACK` không capture, không encode —
`scripts/tft-streamer.test.mjs:106-123` ("no encode while waiting") khẳng định đúng hành vi
này, nên nó là **hợp đồng thiết kế**, không phải sơ suất.

Hệ quả: mọi giai đoạn **cộng** vào nhau. Nếu thiết bị mất 80 ms và browser mất 30 ms, FPS là
1/110 ms ≈ 9 fps, chứ không phải 1/80 ≈ 12,5 fps. Bản thân test mô phỏng
(`scripts/tft-streamer.test.mjs:187-206`) cũng chỉ đạt **~11,7 fps** với giả định thiết bị
80 ms/khung và browser tức thời.

Thiết kế này có lý do (không để ảnh cũ tích tụ trong TCP — xem `docs/tft-streaming.md`),
nhưng cái giá là mất 25–35 % thông lượng.

### 3.2 Trần thiết bị

- `renderTftJpeg()` (`testmic.ino:357-415`) giải mã từng MCU, `memcpy` vào `tftStripe`
  (10 KB RAM nội), rồi `tft.writePixels()` **đồng bộ** cho mỗi dải 320×16.
- 15 dải × 10.240 byte = 153.600 byte ⇒ 30,72 ms ở 40 MHz, cộng overhead transaction
  (`startWrite`/`setAddrWindow`/`endWrite`) ⇒ thực tế 33–40 ms.
- `taskYIELD()` sau mỗi dải (`:406`) cho phép task audio (priority 2) chen vào; audio chỉ
  chạy ~0,2 ms mỗi 16 ms nên không đáng kể, **nhưng** SPI ở đây là ghi đồng bộ do CPU điều
  khiển, nên mọi lần preempt đều tạo khoảng trống xung nhịp.
- Không có DMA: `docs/tft-streaming.md:78` xác nhận nhánh Adafruit đang cài gọi
  `SPIClass::writePixels()` đồng bộ.

### 3.3 Web render cảnh hai lần, và render lại shadow map

`animate()` gọi `renderer.render(scene, camera)` rồi ngay sau đó `tftStreamer.update()`
(`main.js:768-771`), mà `update()` lại gọi `renderer.render(scene, tftCamera)`
(`tftFrameStreamer.js:177`).

`renderer.shadowMap.enabled = true` với `PCFSoftShadowMap` và shadow map **2048×2048**
(`main.js:84-85`, `:110-111`). Trong Three.js, `shadowMap.render()` được gọi ở **mỗi**
`renderer.render()` và chỉ thoát sớm khi `autoUpdate === false && needsUpdate === false`
(three 0.186, `three.module.js:17774`, `:9146`). Vì vậy khung TFT thứ hai **vẽ lại toàn bộ
shadow map 2048² cho 52.544 tam giác** — dù bóng đổ không phụ thuộc camera và vừa được tính
xong ở lượt render chính trong cùng frame.

Ở 20 fps mục tiêu, đó là **20 lượt shadow pass dư mỗi giây**, cộng thêm ~8 draw call và
toàn bộ vertex skinning (8 mesh có skin, 135 joint) lần thứ hai.

### 3.4 Đồng hồ animation bị kẹp 50 ms — "biểu diễn chậm" là thật

```js
// src/main.js:746
const delta = Math.min(this.clock.getDelta(), .05);
...
this.signEngine.update(delta);          // :750
```

```js
// src/avatar/animationMixer.js:130
this.currentClipTime = Math.min(this.clipDuration, this.currentClipTime + delta * this.speed);
```

Nếu mỗi frame mất 100 ms (10 fps), `delta` bị kẹp còn 0,05 s ⇒ animation chỉ tiến 50 ms cho
mỗi 100 ms thời gian thực ⇒ **ký hiệu diễn chậm đúng một nửa**. Ở 15 fps thì chậm ~25 %.

Đây là lý do hiện tượng "mẫu biểu diễn chậm" xuất hiện **cả trên màn hình chính**, và tệ hơn
trên TFT vì TFT chỉ nhận 6–9 ảnh/giây của một animation vốn đã chậm.

### 3.5 Async readback tự tắt vĩnh viễn

```js
// tftFrameStreamer.js:194-196
if (this.asyncReadback && this.timings.readbackMs > 60) {
  this.asyncReadback = false;     // không bao giờ bật lại
}
```

Một lần GPU/CPU chậm (tab vừa được focus, driver compile shader, máy đang tải) là đủ để
chuyển **vĩnh viễn** sang `readRenderTargetPixels()` đồng bộ — tức là mỗi khung hình sẽ
chặn main thread cho tới khi GPU vẽ xong, làm tụt luôn FPS của cả ứng dụng cho tới khi F5.
Đây là kiểu "hạ cấp không hồi phục" rất dễ tạo cảm giác "lúc đầu nhanh, sau chậm dần".

Lưu ý: readback async của Three.js poll bằng `setTimeout(..., 4)`
(`three.core.js`, `probeAsync`) nên **luôn tốn ≥ 4 ms**, thường 8–12 ms. Đừng kỳ vọng 1–2 ms.

### 3.6 Các chi phí nhỏ cộng dồn

| Vị trí | Chi phí |
|---|---|
| `maxFrameAgeMs = 250` (`tftFrameStreamer.js:21`) | Máy chậm là ảnh bị **bỏ**, FPS tụt thay vì chỉ trễ |
| `xQueueReceive(tftJobs, ..., pdMS_TO_TICKS(1))` (`testmic.ino:428`) | Trễ tới 1 ms mỗi khung khi chờ job |
| `delay(1)` trong `loop()` (`:915`) | ACK trễ thêm 1–2 ms |
| `updateTFTPreview()` (`main.js:1270-1274`) | `drawImage` mỗi khung khi bật dock — nhỏ nhưng nằm trên main thread |
| flip 240 lần `subarray` + `putImageData` (`tftFrameStreamer.js:201-205`) | ~1–2 ms và sinh rác GC |
| `placeHand()` tạo ~6 `Vector3` + 2 `Quaternion` mỗi tay mỗi frame (`avatarModel.js:246-268`) | rác GC, ảnh hưởng gián tiếp |

### 3.7 Bẫy RAF: tab bị ẩn hoặc bị cửa sổ khác che

`tftStreamer.update()` chỉ được gọi từ `animate()`, mà `animate()` chỉ chạy trong
`requestAnimationFrame`. Chrome **dừng RAF khi tab bị ẩn** (và throttle mạnh khi cửa sổ bị
che khuất). Nếu bạn thu nhỏ cửa sổ Chrome để xem TFT, hoặc chuyển sang tab khác, luồng TFT
gần như đứng hình — hiện tượng "chậm khủng khiếp" có thể chỉ là bẫy này.

---

## 4. Cách giải quyết

### P0 — Sửa phía web trước (30 phút, không đổi giao thức, rủi ro thấp)

Mục tiêu: **hết "diễn chậm"**, trả vòng lặp web về 60 fps, giảm ~10–15 ms/khung capture.

#### P0.1 Không render lại shadow map cho khung TFT

Trong `captureAndStreamFrame()` (`tftFrameStreamer.js:169-190`) chỉ cần thêm hai dòng vào
đúng khối `try/finally` đã có:

```js
      let readback;
      let readStarted;
      const shadowAuto = renderer.shadowMap?.autoUpdate;
      try {
        if (renderer.shadowMap) renderer.shadowMap.autoUpdate = false; // THÊM: bóng đã tính ở main render
        renderer.setRenderTarget(this.renderTarget);
        const timer = this.beginGpuTimer(renderer);
        try { renderer.render(scene, this.tftCamera); }
        finally { if (timer) timer.gl.endQuery(timer.ext.TIME_ELAPSED_EXT); }
        this.timings.renderSubmitMs = this.now() - capturedAt;
        readStarted = this.now();
        // ... phần readback async/sync giữ nguyên ...
      } finally {
        if (renderer.shadowMap) renderer.shadowMap.autoUpdate = shadowAuto; // THÊM: khôi phục
        renderer.setRenderTarget(currentTarget, face, mip);
      }
```

Lý do đúng: bóng đổ không phụ thuộc camera, và `animate()` đã render khung chính ngay trước
đó trong cùng frame (`main.js:768-771`), nên shadow map đang mới.

Ước tính tiết kiệm: 2–6 ms/khung capture trên GPU tích hợp + toàn bộ 20 shadow pass/giây.

#### P0.2 Tách đồng hồ animation khỏi delta trình chiếu

`src/main.js:743-772`:

```js
const raw = this.clock.getDelta();
const delta = Math.min(raw, .1);        // dùng cho nội suy nhẹ, tránh bước nhảy lớn
const signDelta = Math.min(raw, .25);   // đồng hồ diễn ký hiệu: phản ánh thời gian thực
...
this.signEngine.update(signDelta);
```

Tác dụng: ở 10–19 fps, ký hiệu vẫn diễn đúng nhịp thay vì chậm 20–50 %.
(Đây là thay đổi **quan trọng nhất về cảm nhận**.)

#### P0.3 Chỉ tắt async readback khi API thật sự không dùng được

```js
// thay cho :194-196
if (this.asyncReadback && this.timings.readbackMs > 60) {
  this.slowReadbacks = (this.slowReadbacks || 0) + 1;
  if (this.slowReadbacks > 30) this.timings.readbackWarning = true; // chỉ báo, KHÔNG tắt
}
```

Giữ nguyên việc tắt khi `readRenderTargetPixelsAsync` **ném lỗi** (`:184`, `:192`) — đó mới là
trường hợp API không hỗ trợ.

#### P0.4 Giảm chi phí render chính (giúp cả app, không riêng TFT)

`src/main.js:83-85`, `:110-111`:

```js
this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
this.renderer.shadowMap.type = THREE.PCFShadowMap;   // thay PCFSoft
keyLight.shadow.mapSize.set(1024, 1024);             // thay 2048
```

Trên laptop màn 4K/retina, `pixelRatio = 2` là 4× số điểm ảnh; hạ xuống 1,5 giúp nhiều nhất.
Mô hình 49 MB / 52.544 tam giác được vẽ 2 lần mỗi frame nên đây là chi phí thật.

#### P0.5 Thoát bẫy RAF khi tab bị ẩn

Thêm cảnh báo, hoặc chủ động lái stream bằng timer khi `document.hidden`:

```js
document.addEventListener('visibilitychange', () => {
  if (document.hidden && this.tftStreamer?.enabled) {
    this.showNotice('Tab đang bị ẩn: Chrome dừng requestAnimationFrame, luồng TFT sẽ gần như đứng hình.');
  }
});
```

Muốn stream tiếp khi ẩn tab thì phải thay RAF bằng `setTimeout` khi `document.hidden`
(vẫn render được WebGL, chỉ là không có RAF) — làm ở bước sau, cần kiểm tra lại nhịp animation.

**Kỳ vọng P0:** web trở lại ~60 fps ở màn hình chính; animation hết chậm; `displayFps` TFT
tăng nhẹ (khoảng 8 → 9–10); độ trễ cảm nhận giảm rõ.

---

### P1 — Pre-encode khung kế tiếp trong lúc chờ ACK (chỉ sửa web)

Vẫn giữ đúng 1 khung in-flight (không đổi firmware), nhưng **chụp và nén trước** khung kế
tiếp ngay sau khi gửi khung hiện tại, giữ trong một slot duy nhất:

```js
// update(): cho phép capture khi READY *hoặc* khi đang WAITING_ACK mà slot trống
const canLookahead = this.state === 'WAITING_ACK' && !this.nextFrame;
if ((this.state === 'READY' || canLookahead) && !this.isEncoding && this.bridge.canSendBinary(0)) {
  void this.captureAndStreamFrame(renderer, scene); // ghi vào this.nextFrame thay vì gửi ngay
}
```

- `captureAndStreamFrame()` kết thúc bằng: nếu `READY` → gửi luôn; nếu `WAITING_ACK` → lưu
  `{buffer, capturedAt}` vào `this.nextFrame`.
- Phải bỏ chốt `if (this.isEncoding || this.state !== 'READY' ...) return;` ở đầu
  `captureAndStreamFrame()` (`:162`) — thay bằng kiểm tra "slot trống" — nhưng **giữ nguyên**
  `sendJpegChunks()` chỉ chấp nhận `READY`/`ENCODING` và `!pendingAck`.
- `handleAck()` gửi ngay `this.nextFrame` nếu còn mới: `now() - capturedAt < 150`.
- Vẫn phải giữ nguyên: không có hàng đợi vô hạn, ảnh quá 250 ms bị bỏ, và chỉ 1 khung in-flight.

Lợi ích: cắt `T_capture + T_encode` (≈ 15–30 ms) khỏi đường tới hạn ⇒ **+15–25 % FPS**.
Đánh đổi: ảnh gửi đi có thể cũ thêm ~10–80 ms (đã có guard tuổi ảnh).

---

### P2 — Giảm chi phí thiết bị (đòn quyết định, cần sửa firmware)

Đây là nơi phần lớn thời gian đang nằm. Ba việc, xếp theo tỉ lệ lợi/công:

#### P2.1 Stream 160×120 và phóng 2× trên thiết bị ⭐ hiệu quả nhất

- Browser: `this.width = 160; this.height = 120;` trong `TFTFrameStreamer` (giữ `aspect`
  4:3 nên bố cục không đổi), `WebGLRenderTarget` 160×120, `pixelBuffer` 76.800 byte.
  Ảnh JPEG giảm ~4× (≈ 8–12 KB → 2–3 KB) ⇒ giảm cả airtime WiFi.
- Firmware: phải nới kiểm tra kích thước ở `testmic.ino:372-374` (hiện từ chối mọi ảnh khác
  320×240), nhận `width=160, height=120` trong `tft_stream_start`, rồi đọc MCU ra và
  **phóng 2× khi ghi SPI**:

```cpp
// tftStripe phải là TFT_WIDTH * 32 phần tử
uint16_t* dst0 = tftStripe + (line * 2) * TFT_WIDTH + x * 2;
uint16_t* dst1 = dst0 + TFT_WIDTH;
for (int i = 0; i < copyWidth; i++) {
  const uint16_t p = JpegDec.pImage[line * mw + i];
  dst0[2 * i] = p; dst0[2 * i + 1] = p;
  dst1[2 * i] = p; dst1[2 * i + 1] = p;
}
```

> Lưu ý đơn vị: từ đây `x`, `y`, `copyWidth`, `copyHeight` là toạ độ **nguồn** (160×120), nên
> `visibleWidth`/`visibleHeight` phải đổi thành `JpegDec.width`/`JpegDec.height`; còn
> `setAddrWindow(0, 0, 320, 240)` và `writePixels(..., 320 * 32)` vẫn theo kích thước panel.

Kết quả: decode giảm còn ~1/4 (≈ 45–60 ms → 11–15 ms), SPI **không đổi** vì vẫn phải đẩy
153.600 byte cho panel. Ngân sách thiết bị ≈ 11–15 (decode) + 33–40 (SPI) ≈ **45–55 ms**
⇒ trần ~18–22 fps. Ảnh mềm hơn một chút — chấp nhận được trên panel 2,8".

#### P2.2 Thử SPI 80 MHz

`testmic.ino:807`: `tft.setSPISpeed(80000000);` — đa số module ST7789 2.8" chạy được với dây
ngắn, nhưng **vượt xa thông số datasheet**. Kiểm tra: màu không bị lệch, không có nhiễu đốm,
không mất dải. Nếu có lỗi ⇒ quay lại 40 MHz. Tiết kiệm ~15 ms/khung (31 → 15,4 ms).

#### P2.3 Đổi decoder / thêm DMA (chỉ khi P2.1–P2.2 chưa đủ)

- `JPEGDEC` (Larry Bank) thường nhanh hơn `JPEGDecoder` 2.0.0 trên cùng ảnh; **phải
  benchmark bằng chính JPEG của bạn** trước khi đổi (có thể chỉ nhanh 1,3–2×).
- DMA: cấp `tftStripe` bằng `MALLOC_CAP_DMA | MALLOC_CAP_INTERNAL`, dùng ping-pong 2 dải và
  `spi_device_queue_trans()` để CPU decode dải k+1 trong khi DMA đẩy dải k. Cần bỏ đường
  `writePixels()` đồng bộ của Adafruit cho riêng phần dải, giữ nguyên `startWrite`/`setAddrWindow`.
  Đây là thay đổi lớn, chỉ đáng làm nếu `spiMs` vẫn chiếm ưu thế sau P2.1–P2.2.

**Kỳ vọng P2:** `decodeMs + spiMs` từ ~75–95 ms xuống ~45–55 ms (P2.1) và ~30–40 ms (thêm
P2.2) ⇒ **15–20 fps** ổn định.

---

### P3 — Song song hoá thật sự: cửa sổ 2 khung (đổi giao thức, cần sửa cả hai phía)

Chỉ khi đã làm P0–P2 và vẫn muốn FPS cao hơn nữa (vì lúc đó `capture/encode/gửi` lại là
phần lớn đường tới hạn).

**Firmware:** 2 buffer JPEG 64 KB trong PSRAM + 2 slot job:

```cpp
tftstream::Receiver rx[2];
uint8_t* buf[2];                    // ps_malloc(64 * 1024) × 2
int filling = 0;                    // buffer đang nhận chunk
QueueHandle_t jobs = xQueueCreate(2, sizeof(TftJob));    // có bufIndex
QueueHandle_t results = xQueueCreate(2, sizeof(TftResult));
```

- `WStype_BIN`: route chunk vào `rx[filling]`; khi `Complete` ⇒ `busy[filling] = true`,
  đẩy job `{bufIndex: filling, ...}`, rồi `filling ^= 1` nếu buffer kia rảnh.
- `tftRenderTask`: render từ `buf[job.bufIndex]` như hiện tại.
- `loop()`: nhận result ⇒ `release(buf[job.bufIndex])` ⇒ gửi ACK kèm `frameId`.

**Browser:** thay `pendingAck` đơn bằng map `inFlight` (tối đa 2), capture khi
`inFlight.size < 2`, ACK xoá theo `frameId`:

```js
if (this.inFlight.size >= this.maxInFlight) return;   // thay cho điều kiện state === 'READY'
```

Mỗi khung có deadline riêng; timeout của khung cũ vẫn kích hoạt `recover()` như hiện nay.

Lợi ích: thông lượng = 1 / max(các giai đoạn) thay vì 1 / tổng ⇒ với ngân sách P2
(~50 ms thiết bị, ~25 ms browser, ~8 ms mạng) đạt **~20 fps** thay vì ~16 fps; và quan trọng
hơn là **jitter giảm mạnh** vì mạng/decode của khung N+1 chồng lên khung N.

Rủi ro: tốn thêm 64 KB PSRAM, logic ownership phức tạp hơn — phải cập nhật
`scripts/tft-firmware.test.cpp` và `docs/tft-streaming.md`.

---

## 5. Những việc **không** nên làm (rất dễ mắc)

| Việc | Vì sao không giúp |
|---|---|
| Tăng FPS mục tiêu lên 25–30 khi `displayFps` đang 8 | Không tạo thêm khung hình, chỉ làm tăng `skipped`; thông lượng bị ACK chặn |
| Hạ chất lượng JPEG xuống 30–40 % để "tăng FPS" | Decode là **theo số điểm ảnh**, không theo số byte; chỉ giảm airtime một chút, ảnh xấu hơn |
| Bỏ ACK / bắn frame liên tục | Đúng là FPS gửi tăng, nhưng ESP32 chỉ có 1 buffer 64 KB, frame sau ghi đè frame đang decode ⇒ rách hình và trễ thật tăng |
| Tăng chunk 4096 → 16 KB | `WebSockets` 2.7.2 giới hạn message ~15.360 B; đã có kiểm chứng trong `docs/tft-streaming.md:10` |
| Chuyển sang stream khung xương (skeleton) để "nhẹ hơn" | SPI vẫn phải đẩy **153.600 byte/frame** cho panel; trần 32,6 fps @40 MHz không đổi, chỉ bớt decode — công sức lớn, lợi ích nhỏ |

---

## 6. Kỳ vọng sau từng bước

Các hàng là **cộng dồn** (mỗi bước áp dụng lên bước trước), và giả định `decodeMs`/`spiMs` đo
được nằm trong khoảng ước lượng ở mục 2. Nếu số đo thật của bạn khác xa, hãy dùng số đo để
tính lại theo công thức – đừng dùng bảng này như cam kết.

| Bước | `displayFps` dự kiến | Ghi chú |
|---|---|---|
| Hiện tại | 6–9 | tùy GPU/WiFi |
| + P0 (web) | 8–10 | quan trọng nhất: hết "diễn chậm", web về 60 fps |
| + P1 (pre-encode) | 9–12 | chỉ sửa web |
| + P2.1 (160×120) | 14–18 | đòn quyết định |
| + P2.2 (SPI 80 MHz) | 18–24 | kiểm tra nhiễu màu kỹ |
| + P3 (cửa sổ 2) | 20–26 | FPS ổn định, jitter thấp |

Mốc thực tế nên đặt: **15–20 fps ổn định**. Đừng đặt mục tiêu 30 fps trên nền ST7789 SPI
40 MHz — định lý SPI không cho phép.

---

## 7. Cách đo & nghiệm thu

1. Chạy `npm run build` + `npm start` (bản build) thay vì `npm run dev` để loại biến số HMR.
2. Kiểm tra `chrome://gpu` — phải là hardware acceleration, không phải SwiftShader.
3. **Đo trước khi sửa**: mở badge TFT, ghi lại 60 s gồm `webFps`, `displayFps`, `decodeMs`,
   `spiMs`, `readbackMs`, `encodeMs`, `ackRttMs`, `dropped`, `captureToAckMs`.
   Đồng thời mở Serial Monitor (115200) để lấy JSON `tft_stats` của chính ESP32.
4. Sửa **từng bước một**, đo lại đúng câu ký hiệu/diễn viên/ánh sáng/WiFi đó.
   Không so sánh FPS tức thời — xem xu hướng 2–3 phút.
5. Nghiệm thu:
   - `webFps` ≥ 50 khi đang stream (màn hình chính mượt).
   - `displayFps` ≥ 15 và độ lệch chuẩn giữa các giây < 3.
   - `captureToAckMs` ≤ 120 ms.
   - Ký hiệu diễn đúng thời lượng: so đồng hồ bấm giây với một câu 5 từ (~5–7 s).
   - Không tăng `dropped`/`decodeErrors`; `freePsram` ổn định sau 2 phút.

---

## 8. Rủi ro khi sửa

| Thay đổi | Rủi ro | Cách giảm |
|---|---|---|
| Tắt shadow autoUpdate cho khung TFT | Bóng có thể lệch 1 frame so với main view | Chấp nhận được; khung TFT 160×120 không nhìn ra |
| `signDelta` không kẹp 0,05 | Khi CPU spike, animation nhảy bước | Kẹp ở 0,25 s; kiểm tra cảm giác |
| JPEG 160×120 | Ảnh mềm hơn, chữ/ngón tay khó nhìn | Có thể dùng 192×144 nếu cần; đo lại decode |
| SPI 80 MHz | Nhiễu màu, mất dải, treo panel | Thử 60 MHz trước; giữ 40 MHz làm mặc định |
| Cửa sổ 2 khung | Trễ tăng nếu buffer cũ được render | Luôn ưu tiên khung mới nhất; giữ guard tuổi ảnh |

---

## Phụ lục — bản đồ mã nguồn liên quan

| Tệp | Vai trò |
|---|---|
| `src/hardware/tftFrameStreamer.js` | State machine, capture/encode/gửi, thống kê |
| `src/hardware/esp32Bridge.js` | WebSocket, backpressure 80/96 KiB, route ACK/error/stats |
| `src/main.js:743-772` | Vòng lặp RAF: render chính + đẩy khung TFT |
| `src/avatar/animationMixer.js:118-138` | Đồng hồ diễn ký hiệu (chỗ bị kẹp delta) |
| `testmic/testmic.ino:357-433` | Decode + ghi SPI dải, hai task FreeRTOS |
| `testmic/testmic.ino:206-274` | Nhận chunk, kiểm tra phiên, ACK |
| `testmic/tft_protocol.h` | Header 20 B, kiểm tra chunk/sequence |
| `scripts/tft-streamer.test.mjs` | Hợp đồng hành vi browser (sửa P1/P3 phải cập nhật) |
| `scripts/tft-firmware.test.cpp` | Test native receiver + `renderTftJpeg` (sửa P2/P3 phải cập nhật) |
| `docs/tft-streaming.md` | Tài liệu v2: pipeline, thống kê, giới hạn đã biết |
