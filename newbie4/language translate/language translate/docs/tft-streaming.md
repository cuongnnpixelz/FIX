# TFT streaming v2: độ trễ thấp và đo hiệu năng

## Nguyên nhân xác nhận từ mã nguồn trước sửa

| Vấn đề | Tác động |
|---|---|
| `update()` chỉ chặn `isEncoding`; `sendJpegChunks()` đặt `pendingAck = false` | TCP/WebSocket có thể tích lũy ảnh cũ khi ESP32 chậm; tăng FPS mục tiêu làm nặng thêm |
| ACK chỉ kiểm tra frame ID khác 0; start reset ID về 1 | ACK sai, trùng hoặc thuộc phiên cũ có thể mở khóa nhầm |
| `sendBinary()` không trả kết quả, không xét `bufferedAmount` | Browser không biết gửi thất bại và không giới hạn queue |
| Chunk browser 16384 B, firmware quảng bá 4096 B | WebSockets 2.7.2 đang cài giới hạn message ESP32 ở 15360 B; chunk tối đa cũ cộng header vượt giới hạn |
| Swap buffer và cờ ready không bảo vệ frame đang chờ render; không kiểm tra streaming/client/session | Hai frame trong cùng lượt `webSocket.loop()` có thể thay frame chưa xử lý; dữ liệu không có quyền sở hữu rõ ràng |
| Metadata/count/length chunk không được kiểm tra đầy đủ; đọc integer bằng cast con trỏ | Có thể ghép frame sai, mất chunk không báo lỗi hoặc đọc không căn chỉnh |
| Decoder thất bại không gửi error; một nhánh ACK trực tiếp, một nhánh ACK chết trong loop | Browser không có một quy tắc hoàn tất thống nhất. Nhánh loop cũ không được gán ID, chưa có bằng chứng nó thực sự gửi ACK trùng |
| JPEG/SPI và I2S chạy tuần tự trong loop | Đọc audio và xử lý WebSocket phải chờ render; nguy cơ tràn I2S cần đo thực tế |
| PCM ghi trực tiếp vào multipart body trong lúc Groq POST dùng cùng vùng nhớ | Bản ghi tiếp theo có thể phá dữ liệu upload đang chạy |
| Badge tính FPS từ frame gửi, thậm chí fallback về FPS mục tiêu | Không phản ánh tốc độ hiển thị thật |

Chưa đo được thời gian GPU, decoder, WiFi và SPI trên hệ thống của người dùng. Không quy toàn bộ lag cho một giai đoạn và không coi thay chunk/driver là bằng chứng tăng FPS.

## Pipeline và quyền sở hữu

```text
PC mic / ESP32 I2S → Speech → Text/Gloss → Avatar animation → main WebGL render
                                                               │
                                    READY + đến hạn + WS còn chỗ?
                                               │ có
                               chụp tư thế hiện tại bằng camera TFT
                                               ↓
                            readback → flip → JPEG → kiểm tra tuổi ảnh
                                               ↓
                                gửi một frame → WAITING_ACK
                                               ↓
ESP32 loop: kiểm tra session/client/chunk → Receiver sở hữu JPEG 64 KB
                                               ↓ frame đủ
                         job queue [1] → renderer mượn buffer
                                               ↓
                           JPEGDecoder → dải RGB565 → SPI 40 MHz
                                               ↓
                         result queue [1] → loop trả quyền buffer
                                               ↓
                          ACK đúng session/frame → browser READY
```

Không có hàng đợi JPEG đã encode phía browser. Trong lúc chờ ACK chỉ bỏ các cơ hội capture; hoạt ảnh web vẫn chạy với đồng hồ hiện tại. Khi encoder/readback mất trên 250 ms, ảnh đó bị bỏ để chụp lại tư thế mới. Không làm chậm hoạt ảnh ký hiệu để chạy theo TFT.

State machine: `IDLE → STARTING → READY → CAPTURING → ENCODING → SENDING → WAITING_ACK → READY`. Lỗi/timeout chuyển `STARTING` với session mới; chỉ `tft_ready` khớp session mới cho gửi tiếp. Hai lần phục hồi liên tiếp không thành công thì dừng và báo lỗi. Một ACK hợp lệ đặt lại ngân sách phục hồi.

`stop`/disconnect hủy phiên, không giải phóng buffer đang render. Renderer kiểm tra token hủy giữa các MCU. Phiên mới chỉ được xác nhận sau khi loop nhận result của công việc cũ. Encode/readback cũ giữ khóa tài nguyên đến khi hoàn tất nhưng kết quả không được gửi. Callback của WebSocket cũ không được tác động socket mới.

Firmware chỉ có một chủ stream. Client khác không được tiếp quản hoặc dừng stream đang hoạt động. ACK/error gửi về đúng client, không broadcast.

## Giao thức

Start JSON gồm `type: tft_stream_start`, `protocol: 2`, `sessionId` uint32 khác 0, `width:320`, `height:240`, `chunkSize` 256–4096. Firmware trả `tft_ready` cùng session, `active:true`, `maxChunk`, `maxFrameSize:65536`. Thông báo kết nối có session 0 và `active:false`, không mở khóa streaming.

Header binary v2, little endian:

| Byte | Nội dung |
|---|---|
| 0–1 | magic `TF` |
| 2 | version 2 |
| 3 | message type 1 |
| 4–7 | frame ID uint32, tăng trong một phiên |
| 8–9 | chunk index uint16, bắt đầu 0 |
| 10–11 | total chunks uint16 |
| 12–15 | tổng byte JPEG uint32 |
| 16–19 | session ID uint32 |
| 20… | JPEG payload, tối đa kích thước đã thương lượng |

Tổng chunk phải bằng `ceil(totalSize/chunkSize)`; mọi chunk trừ cuối phải đủ payload. Kiểm tra thứ tự, frame/session, kích thước, giới hạn buffer và trạng thái busy trước `memcpy`. Thiếu chunk quá 1500 ms phát `CHUNK_TIMEOUT`. Frame đang render không thể bị thay thế. Firmware cũ và web v2 không tương thích: cập nhật đồng thời.

Browser giới hạn binary queue 80 KiB, kiểm tra đủ chỗ cho cả frame trước chunk đầu; dành khoảng tới 96 KiB cho control. Nếu gửi control thất bại, caller nhận `false`; stop thất bại đóng kết nối để firmware hủy phiên. Không có retry queue vô hạn. TCP vẫn phải truyền hết byte đã gửi; handshake phiên mới là hàng rào phục hồi, không thể rút byte khỏi TCP đã xếp hàng.

## Tối ưu và task

- Giữ JPEGDecoder 2.0.0 và Adafruit, không có tuyên bố thư viện khác nhanh hơn.
- Gom MCU thành dải 320×16 RGB565 (~10 KiB RAM nội), một `setAddrWindow()` cho toàn vùng hiển thị. JPEG 16×16 MCU có 15 lần `writePixels()` thay khoảng 300 lần ghi MCU. Số call này đã kiểm tra bằng mock; chưa có benchmark thời gian trên panel.
- SPI vẫn 40 MHz, write đồng bộ. Chỉ tái sử dụng dải sau `writePixels()` trả về. Không dùng DMA/PSRAM trực tiếp; nhánh ESP32 của Adafruit GFX 1.12.6 đang cài gọi `SPIClass::writePixels()` đồng bộ. Không gọi buffer này là DMA pipeline.
- WebGL async readback dùng API trong Three.js đã cài, fallback sync khi thiếu API hoặc đọc thất bại. Render target được khôi phục trong `finally` trước `await`; canvas/ImageData/pixel buffer được tái sử dụng, tối đa một capture đang chạy.
- Core 1: audio/VAD priority 2; renderer và Arduino loop priority 1. Core 0: Groq worker priority 1 cùng WiFi/system như trước. Không đưa decoder sang Core 0.
- Chỉ loop gửi WebSocket. Audio level dùng queue overwrite [1]; transcript chuyển quyền sở hữu String qua queue [1]. Groq body được bảo vệ bằng handoff atomic và buffer PCM riêng (~320 KiB PSRAM thêm). Không sửa mô hình/threshold VAD, prompt, AI hoặc diễn hoạt.
- Khi Groq còn bận, bản ghi tiếp vẫn được thu nhưng câu kết thúc khi upload cũ chưa xong vẫn không được gửi (giới hạn hiện có). Không có hàng đợi audio vô hạn.
- Không có PSRAM: giữ hành vi dừng setup có thông báo. Thiếu riêng tài nguyên TFT: tắt streaming, audio vẫn hoạt động nếu buffer/task audio tạo được. Lỗi tạo task audio/Groq dừng setup có thông báo.
- Xoay dọc vẫn giữ camera/capture 320×240: hiển thị vùng giao 240×240, không tự thay bố cục hoặc kéo méo ảnh. Dùng landscape rotation 1 để nhìn trọn hai tay.

## Thống kê: throughput khác latency

UI cập nhật mỗi giây, riêng thay đổi trạng thái báo ngay. Rê chuột badge TFT để xem; Serial Monitor in JSON `tft_stats` mỗi giây khi stream.

| Trường | Ý nghĩa |
|---|---|
| `webFps`, `captureFps`, `sendFps` | Số RAF, capture bắt đầu và frame gửi hoàn tất trên cửa sổ đo |
| `ackFps` | Tốc độ nhận ACK hợp lệ; chịu jitter mạng |
| `displayFps` | Số render thành công do thiết bị báo trên cửa sổ đo bằng `millis()` của ESP32; không fallback về FPS gửi/mục tiêu |
| `gpuRenderMs` | GPU timer query nếu hỗ trợ và không disjoint; không hỗ trợ hiển thị N/A |
| `renderSubmitMs` | CPU submit render, không phải GPU elapsed |
| `readbackMs`, `flipMs`, `encodeMs`, `packetSendMs` | Thời gian browser của từng giai đoạn; encode gồm đọc Blob |
| `bufferedBytes` | Byte còn nằm trong hàng đợi browser WebSocket |
| `queueDrainObservedMs` | Quan sát lần RAF đầu thấy bufferedAmount=0; là ước lượng có sai số polling, không phải one-way WiFi latency |
| `ackRttMs` | Gửi xong đến nhận ACK, gồm mạng đi/về, nhận, decode và SPI |
| `captureToAckMs` | Chụp đến ACK trên **cùng đồng hồ browser**; bao gồm đường ACK trả về, là cận trên hữu ích của độ tuổi ảnh khi hoàn tất vẽ |
| `decodeMs`, `spiMs`, `copyMs`, `renderMs` | Thời gian wall-clock firmware; decode đã gồm chuyển RGB565 của JPEGDecoder; SPI gồm thời gian call và có thể có preemption |
| `sent`, `acked`, `dropped`, `failed`, `skipped` | Browser: frame gửi/ACK, ảnh đã capture bị bỏ, lần lỗi phục hồi, slot capture bị bỏ do bận |
| `received`, `rendered`, `dropped`, `decodeErrors` | Bộ đếm riêng ESP32, reset theo phiên |
| `freeHeap`, `freePsram` | RAM thiết bị, byte |
| `audioMaxReadGapMs`, `audioShortReads` | Khoảng cách bắt đầu đọc I2S lớn nhất từ khi task chạy, số lần đọc thiếu 256 mẫu; chỉ dấu chẩn đoán, không chứng minh không tràn DMA |

Không trừ timestamp ESP32 với timestamp browser. Khi không có thống kê mới quá 2,5 giây, display FPS trở về 0. Frame lỗi decode có thể đã vẽ một phần trước khi phát hiện; chỉ frame đủ MCU và container hợp lệ mới được ACK thành công.

## Biên dịch và nạp

Bản duy nhất: `testmic/testmic.ino`, cùng `tft_protocol.h`, `tft_runtime.h`. File `.ino` ở gốc chỉ thông báo đường dẫn, tránh hai bản bị lệch. Giữ cấu hình riêng trong `testmic/secrets.h` (đã ignore); các chỉnh sửa cấu hình cục bộ hiện có không bị ghi đè.

Đã dùng Arduino CLI 1.5.1, ESP32 Arduino Core 3.2.0, Adafruit ST7735/ST7789 1.11.0, Adafruit GFX 1.12.6, JPEGDecoder 2.0.0, WebSockets 2.7.2, ArduinoJson 7.4.2. Không thêm thư viện runtime.

```powershell
arduino-cli compile --jobs 4 --fqbn "esp32:esp32:esp32s3:PSRAM=opi,FlashSize=16M,CDCOnBoot=cdc" testmic
# Thay COMx bằng cổng đã xác nhận của ESP32-S3:
arduino-cli upload -p COMx --fqbn "esp32:esp32:esp32s3:PSRAM=opi,FlashSize=16M,CDCOnBoot=cdc" testmic
```

OPI/16MB chỉ đúng khi board tương ứng; chọn QSPI/flash đúng biến thể nếu khác. SPI pin giữ CS40/RST42/DC41/MOSI39/SCK38; INMP441 giữ SCK5/WS6/SD7. Đọc Serial 115200 để lấy IP và kiểm tra PSRAM. Build firmware thành công không thay cho chạy thử panel/micro. Chưa nạp tự động: các COM phát hiện chưa xác định được cổng nào là bộ TFT cần kiểm tra.

## Kiểm thử và phép đo còn phải chạy

Kết quả bản cuối: `npm test` qua 29 test Node cùng các script regression bridge/avatar/Sign Learner và hai nhóm native C++; `npm run build` qua; `npm run test:tft-browser` qua. Arduino compile qua với 1.133.186 byte chương trình (86% partition ứng dụng mặc định), 60.604 byte RAM tĩnh (18%). Số RAM tĩnh không gồm buffer PSRAM, task stack và heap cấp phát runtime. Chưa nạp/chạy benchmark trên phần cứng.

```sh
npm test
npm run build
npm run test:tft-browser
```

- Unit tests kiểm tra ACK đúng/sai/trùng/cũ, timeout và số lần retry, thiếu ACK, stop/start, disconnect/reconnect, callback socket cũ, backpressure, gửi dở, encode quá hạn/hoàn tất sau stop, render target/fallback, số liệu FPS không giả.
- Mô phỏng 600 giây với receiver mất 80 ms/frame: tối đa một frame in-flight, tuổi capture→ACK không tăng. Đây là đồng hồ giả lập, **không phải benchmark phần cứng 10 phút**.
- Test native C++ dùng chính `tft_protocol.h`, nhận packet tạo bởi JS thật; kiểm tra chunk sai/thiếu/quá cỡ, timeout, buffer busy, phiên mới reset ID, buffer null và canary ngoài 64 KiB.
- Hàm `renderTftJpeg` được lấy trực tiếp từ sketch rồi biên dịch với decoder/SPI mock: kiểm tra hoàn tất/lỗi/truncated, đúng thứ tự pixel, crop dọc, hủy session, một cửa sổ ghi. Không thay được test decoder thật trên chip.
- C++ host compiler dùng `CXX`, `g++`/`clang++` hoặc MinGW CodeBlocks trên máy này. Nếu không có compiler, runner báo **SKIP**, không coi firmware đã được kiểm tra.
- Chromium thật kiểm tra WebGL async/sync → JPEG → decode lại: 320×240, vùng trên xanh/vùng dưới đỏ đúng chiều; cả hai đường đã qua. Harness chạy Vite cổng 3012 và cổng debug tự chọn với profile tạm riêng; không dùng thiết bị hoặc gọi STT/AI.
- `npm run build` còn cảnh báo bundle GLTFLoader lớn hơn 500 kB; không liên quan queue TFT.

Ma trận cần chạy trên phần cứng: stream khi không thu âm; ESP32 mic; PC mic; nhiều câu/đánh vần liên tiếp; pause/resume/replay/stop; đổi FPS/quality; xoay/invert; mất WiFi/reconnect; stop/start nhiều lần. Mỗi chế độ chính chạy ít nhất 10 phút, ghi Serial JSON và tooltip browser. Bắt đầu 20 FPS/45%, thử 15 rồi 25 khi số liệu cho phép; dùng cùng câu/ánh sáng/camera/WiFi khi so sánh.

Theo dõi display FPS, capture→ACK/RTT, decode/SPI, heap/PSRAM và audio read gap; xem xu hướng theo phút, không chỉ FPS tức thời. Kiểm tra giọng nói rõ ràng, không mất đầu/cuối câu, màu da/quần áo và đủ hai tay. RAM không được giảm liên tục sau giai đoạn khởi động, latency không được tăng theo thời gian. Nếu cần xác nhận độ lệch hiển thị vật lý, quay đồng thời browser/TFT hoặc thêm marker frame ID để đối chiếu; không dùng đồng hồ hai thiết bị chưa đồng bộ.

## Giới hạn tiếp theo

RGB565 320×240 = 153600 byte: riêng payload SPI 40 MHz lý tưởng mất 30,72 ms (~32,6 FPS tối đa lý thuyết trước overhead). JPEG decode, WiFi và ACK/capture nối tiếp làm giới hạn thực tế thấp hơn. Chưa xác nhận mục tiêu 15–20 FPS hay 25–30 FPS trên board.

Nếu số đo cho thấy SPI chiếm ưu thế, đánh giá driver DMA với ping-pong buffer RAM nội và đợi completion trước tái sử dụng. Nếu decode chiếm ưu thế, benchmark JPEGDEC/decoder khác trên cùng JPEG trước đổi. Nếu readback/encode chiếm ưu thế, so sánh async/sync trên GPU thật. Các thay đổi này cần đo trước/sau và kiểm tra audio, không thay bằng tăng FPS mục tiêu.

Tham chiếu thư viện: [WebSockets max message](https://github.com/Links2004/arduinoWebSockets/blob/master/src/WebSockets.h), [Adafruit SPI implementation](https://github.com/adafruit/Adafruit-GFX-Library/blob/master/Adafruit_SPITFT.cpp). Quyết định trong bản sửa dựa thêm trên mã thư viện **đang cài** với các phiên bản nêu trên, không giả định nhánh master giống mọi phiên bản.
