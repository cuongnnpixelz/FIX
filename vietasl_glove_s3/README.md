# Găng tay 16 từ và VietASL trên một ESP32-S3

Sketch này dành cho ESP32-S3 N16R8. Găng dùng model đã huấn luyện **16 từ + NONE**, bộ ghép câu và giọng Ngọc Huyền từ `newbie4/esp32_s3_gang_tay_16_tu/firmware`. ESP32-S3 tự đọc 5 flex và MPU6050, nhận diện rồi phát câu qua MAX98357A. Hai nhãn hỗ trợ `NEED_HELP` và `CAN_I_HELP_YOU` đọc thành “Tôi cần giúp đỡ” và “Tôi có thể giúp gì cho bạn”.

VietASL Web là app trong `vietasl-web/vietasl-web`. App nhận lời nói từ micro trình duyệt hoặc từ INMP441 qua ESP32-S3, dựng avatar và truyền hình tới TFT. App có thể mở bằng `chay-app.ps1` bên dưới.

| Thiết bị | Tín hiệu | ESP32-S3 |
|---|---|---|
| Flex | Cái, trỏ, giữa, áp út, út | 8, 7, 6, 5, 4 |
| MPU6050 | SDA, SCL | 17, 18 |
| INMP441 | SCK, WS, SD | **9, 10, 46** |
| INMP441 | VDD, GND, L/R | 3V3, GND, GND |
| MAX98357A | BCLK, LRC, DIN | 47, 48, 21 |
| ST7789 240 × 320 | SCK, MOSI, CS, DC, RST | 38, 39, 42, 40, 41 |

Giữ mạch chia áp flex và nguồn của các module như hệ thống cũ. Nối chung GND. GPIO46 là chân đọc trạng thái lúc khởi động, chỉ nối với SD của INMP441 theo bảng, không kéo lên 3V3. Loa phát qua I²S số 0, micro thu qua I²S số 1. INMP441 tạm bỏ qua âm thanh khi loa đang đọc và trong khoảng 400 ms sau đó.

Sketch dùng Arduino ESP32 core **2.0.14**, các thư viện Adafruit MPU6050, Adafruit GFX, Adafruit ST7735/ST7789, WebSockets, ArduinoJson 7, JPEGDecoder và U8g2_for_Adafruit_GFX. `device.local.h` giữ cấu hình Wi‑Fi và Groq trong máy. Khi chuyển sketch sang máy khác, sao chép `device.example.h` thành `device.local.h` rồi điền cấu hình. Thiếu khóa Groq vẫn dùng được micro trình duyệt và TFT. `GROQ_ROOT_CA` cho phép xác thực chứng chỉ HTTPS khi có CA phù hợp. Nếu để trống, nhánh INMP441 dùng chế độ HTTPS của firmware VietASL cũ, bỏ qua xác thực chứng chỉ.

Từ thư mục `do an`:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\vietasl_glove_s3\nap.ps1 -CompileOnly
powershell -NoProfile -ExecutionPolicy Bypass -File .\vietasl_glove_s3\nap.ps1 -Port COMx
powershell -NoProfile -ExecutionPolicy Bypass -File .\vietasl_glove_s3\chay-app.ps1
```

Thay `COMx` bằng cổng của bo. Thêm `-NativeUsb` nếu nạp qua cổng USB native. Nếu gặp lỗi ở bước `Running stub...`, thêm `-RomLoader` để nạp qua bộ nạp ROM.

### Dùng bằng pin ngoài

1. Cấp nguồn và làm theo chữ trên TFT. Nếu chưa lưu mốc flex, duỗi rồi gập bàn tay theo nhắc. Giữ tay yên để lấy mốc MPU. Khi thấy **Mời làm ký hiệu**, găng đã sẵn sàng, kể cả khi chưa có Wi-Fi.
2. Làm một hoặc nhiều ký hiệu rồi đưa tay về tư thế nghỉ đã train (`NONE`). TFT báo **Đang nhận ký hiệu**. Thanh chờ đầy sau 10 cửa sổ nghỉ liên tiếp. Nếu ký hiệu tiếp trước khi thanh đầy, găng tiếp tục nhận cùng câu. Khi loa đọc, TFT hiện câu đã chốt. Có thể làm tiếp câu mới ngay khi găng trở về màn hình chờ.
3. Để trả lời, cho máy chạy web và bo vào cùng mạng Wi-Fi. Chạy `chay-app.ps1` trên máy tính, mở `http://localhost:3000`, bấm **ESP32** (biểu tượng màn hình), nhập **IP** ghi ở cuối TFT và kết nối. Khi TFT báo **Web đã kết nối**, đóng hộp kết nối để về trang avatar.
4. Chọn **Micro trên găng** hoặc **Micro trình duyệt**, bấm **Nói trả lời** rồi chờ trạng thái nghe. INMP441 dùng Groq qua Internet. Cũng có thể gõ câu và bấm **Dịch**. Người đeo có thể tiếp tục làm ký hiệu khi thu âm, gửi STT hoặc phát avatar.
5. TFT ưu tiên animation đang phát. Khi kết thúc, TFT giữ hình avatar chờ nếu trong lúc phát không có câu mới từ găng và loa đã ngừng phát. Khi avatar chờ, hai dự đoán liên tiếp cùng ký hiệu đưa TFT về giao diện găng và cả hai được tính vào câu. **Xem lại** phát lại câu vừa diễn. **Hủy** hoặc ngắt kết nối trả TFT về găng. Tốc độ **0.5x** giúp xem động tác chậm hơn.

Serial Monitor dùng 115200 baud. Gửi `V20` để đặt âm lượng 20% hoặc `V10` để thử mức thấp nhất. ESP32 nhận lệnh từ `V10` đến `V100` cả khi đang hiệu chuẩn cảm biến, trong lúc đếm ngược hoặc chờ thử lại. Dòng `AM LUONG: ... (da luu).` xác nhận ESP32 sẽ dùng lại mức này khi khởi động. Nếu chưa từng lưu mức âm lượng, mặc định là 20%. Sau khi khởi động xong, gửi `T` để phát câu mẫu.

### Điều phối firmware

Task đọc cảm biến và inference giữ nhịp cùng cấu hình core cũ. Task `speaker` riêng xử lý FIFO tối đa ba câu đang chờ, ngoài câu đang phát. Khi đầy, câu mới bị từ chối phát, vẫn được ghi Serial và đếm trong `ttsDropped`. Câu đã xếp hàng được phát theo thứ tự. I²S1 dành cho RX, I²S0 dành cho TX. Quyền bắt đầu thu và phát được cấp dưới cùng mutex ngắn. INMP441 giữ quyền âm thanh đến khi thu xong, sau đó loa có thể phát trong lúc HTTPS xử lý. Giữ 400 ms sau khi loa kết thúc để tránh thu đuôi âm thanh. TFT và WebSocket có một chủ sở hữu trong vòng lặp Arduino. Mutex không giữ qua I²S, suy luận, HTTP hay render.

| Giai đoạn | Ngân sách hoặc cấu hình |
|---|---|
| Chờ câu INMP441 | 8 giây kể từ ACK, lỗi nếu 1 giây liên tiếp thiếu frame I²S |
| Thu INMP441 | PCM mono 16 kHz/16-bit, tối đa 12 giây gồm 250 ms pre-roll, kết thúc sau 1.500 ms im lặng đo bằng số mẫu |
| VAD | Hai frame liên tiếp để bắt đầu, tối thiểu 150 ms có tiếng và peak 800. Serial ghi clipping, đọc thiếu và DMA overrun |
| Groq | TCP, TLS và đọc đều cấu hình 8 giây riêng, phiên nhận kết quả tối đa 30 giây. Job hết hạn giữ buffer đến khi worker kết thúc |
| Phiên tương thích | Browser 120 giây, chờ dịch 90 giây, TFT 15 giây không vẽ được frame. Avatar có frame tiến triển có thể chạy dài hơn 20 giây |
| TTS | 120 giây kiểm tra giữa các bước tổng hợp và các block phát. Ghi I²S có timeout 2 giây |
| WebSocket | Ping mỗi 15 giây, chờ pong 4 giây, ngắt sau hai lần thất bại |

Giới hạn 12 giây và 1.500 ms là cấu hình thử để thu câu dài và khoảng ngập ngừng. Sửa `RecordMs` trong `dialog.h` hoặc `SILENCE_MS` trong `vietasl.cpp` khi có số đo trên bo. Ở 12 giây, PCM 384.000 B nằm trực tiếp trong WAV/multipart 384.463 B PSRAM. Bản 5 giây dùng hai buffer tổng cộng 320.463 B, nên mức tăng là 64.000 B. Pre-roll 8.000 B và các frame đọc/PCM 1.536 B giữ nguyên. Task loa thêm stack 12.288 B RAM nội bộ, ngoài queue, dữ liệu TLS/TTS và các stack cũ. Kiểm tra `PSRAM_free`, `heap_free` và `stack_free` trên Serial khi các tác vụ thực sự chạy đồng thời.

### WebSocket v2

- Giữ `display_ready`, `turn`, `reply_start`, `reply_denied`, `reply_processing`, `reply_play`, `reply_end`, `speech` và JPEG/`frame_done` để client cũ hoạt động. Lượt từ xa vẫn có một slot tương thích. Nó không giữ quyền inference của găng.
- `display_ready` công bố `protocolVersion: 2`, `bootId` và `capabilities.deviceState`/`speakerHold`. `device_state` dùng `seq` tăng theo boot cùng trạng thái và ID của găng, loa, micro và TFT. Web xử lý trạng thái loa quá 2 giây chưa cập nhật như chưa biết.
- `speaker_hold` và `speaker_release` mang `bootId` và `id`. `speaker_hold_ack` trả `granted` và `leaseMs`. Lease 30 giây được web gia hạn mỗi 10 giây trong lúc thu. Lỗi hoặc mất kết nối hết lease, còn phiên thu trình duyệt vẫn chạy. Có thể có vọng nếu loa bắt đầu trước khi thiết bị cấp lease. Cơ chế này luân phiên quyền thu/phát và chưa đo AEC.
- `speech` giữ `id` lượt nhận dạng và thêm `bootId`. Firmware kiểm tra phiên trong lúc thu, gửi HTTP và nhận kết quả. Web đối chiếu socket hiện tại, boot và lượt đã ACK, đồng thời loại kết quả trùng.

### Kiểm tra sau khi nạp thủ công

- Trước khi nạp, có thể chạy test điều phối ngoài thiết bị bằng `c++ -std=c++11 vietasl_glove_s3/tests/dialog_test.cpp -o dialog_test` rồi chạy executable vừa build.
- Tắt Wi-Fi và chạy bằng pin. Kiểm tra hiệu chuẩn, ghép câu, MAX98357A và lệnh `T`/`V80`.
- Thử INMP441 với từ ngắn, câu Việt/Anh 8–12 giây, ngập ngừng khoảng 1 giây và nói gần micro. Đối chiếu PCM, clipping, đọc thiếu và DMA overrun trên Serial.
- Làm ký hiệu trong lúc INMP441 thu và trong lúc avatar chạy quá 20 giây. Kiểm tra câu được đọc đúng thứ tự sau thu, TFT tiếp tục animation, và loa không sinh transcript. Thử thêm trường hợp FIFO đầy.
- Ngắt Wi-Fi, WebSocket hoặc dừng gửi frame khi thu và khi đang gọi Groq. Kiểm tra găng tiếp tục hoạt động, browser giữ transcript, và reconnect không phát lại câu cũ.
- Theo dõi heap, PSRAM và stack khi Groq, inference, TTS và TFT cùng có tải. Mã nguồn và file build chỉ xác định được sketch mục tiêu. Phiên bản đang chạy trên một bo cụ thể cần được xác nhận trên bo đó.
