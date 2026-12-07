# Test giọng Việt eSpeak NG trên ESP32-S3 N16R8

Sketch riêng này đọc **“Xin chào. Tôi cảm ơn bạn.”** ngay trên ESP32-S3,
không cần Internet, Python, flex hoặc MPU. Đây là tổng hợp giọng eSpeak,
không phải phát lại một file câu thu sẵn. Giọng có thể nghe máy móc.

## 1. Nối MAX98357A

Rút nguồn trước khi nối. Dùng **ESP32-S3 N16R8**, không phải DevKit V1 thường.

| MAX98357A | ESP32-S3 |
|---|---|
| BCLK | **GPIO17** |
| LRC / LRCLK | **GPIO18** |
| DIN | **GPIO21** |
| VIN | **3V3**, giữ nguồn 3,3V như lần test trước |
| GND | **GND chung** |
| GAIN | Để trống như cấu hình bạn đã dùng |

Giữ chân SD/EN ở cấu hình đã phát loa thành công trước đây; không kéo xuống GND.
Loa **4Ω–2W** nối vào hai cọc **SPK+ và SPK−** trên module, không nối một đầu
loa xuống GND. Không dùng GPIO19/20 vì dành cho USB native.

Sketch không điều khiển LCD, flex hay MPU. Lần thử đầu chỉ cần bo S3, MAX98357A
và loa. Nạp sketch này thay chương trình đang chạy trên S3; model găng tay trong
thư mục `esp32_s3_standalone` vẫn giữ nguyên để nạp lại khi cần.

## 2. Nạp bằng script (khuyến nghị)

Các thư viện đã tải trong `libraries/`; script dùng trực tiếp thư mục đó,
không yêu cầu bạn cài chúng vào Arduino Library Manager.
Đường I²S trong sketch được viết trực tiếp với driver có sẵn của core 2.0.14;
`arduino-audio-tools` đã tải để tham khảo ví dụ upstream nhưng không cần cho
đường xuất âm thanh riêng này.

Trong PowerShell tại `C:\Users\Admin\Downloads\newbie4`, đóng Serial Monitor,
chạy lệnh sau, thay COM10 bằng COM thực tế của S3:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\esp32_s3_voice_test\nap-test-giong.ps1 -Port COM10
```

Nếu dùng cổng **USB native** của S3, thêm `-NativeUsb`:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\esp32_s3_voice_test\nap-test-giong.ps1 -Port COM10 -NativeUsb
```

Chỉ biên dịch, chưa nạp:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\esp32_s3_voice_test\nap-test-giong.ps1 -CompileOnly
```

Script dùng core ESP32 **2.0.14**, Flash **16MB**, **OPI PSRAM**, phân vùng
**3MB APP/9.9MB FATFS**, tốc độ nạp **115200**.

Nếu lỗi kết nối: giữ BOOT, bấm RESET, thả BOOT rồi thử nạp lại.

## 3. Nghe và điều khiển

Sau khi nạp, bấm RESET nếu bo chưa tự chạy. Mở Serial Monitor **115200 baud**,
**Newline** nếu muốn xem trạng thái.

- Máy tự đọc sau khi khởi tạo xong khoảng 3 giây.
- Sau mỗi lần đọc, nghỉ 12 giây rồi đọc lại.
- Gửi **1** để đọc lại ngay.
- Gửi **A** để bật/tắt tự lặp. Khi gửi kèm Newline có thể đọc thêm một lần.
- Gửi **+** / **−** để tăng/giảm biên độ phát, từng bước 10%.
- Mức khởi đầu 50%, giới hạn 10–100%; đây là hệ số âm thanh số, không phải
  phép đo công suất loa.

Nếu thấy `DANG DOC` và `DOC XONG` nhưng không nghe:

1. Kiểm tra đúng BCLK17, LRC18, DIN21, nguồn VIN, GND và hai cọc loa.
2. Kiểm tra chân SD/EN không ở mức tắt.
3. Nếu nhỏ, thử gửi `+` một lần rồi gửi `1` để nghe lại.

Nếu thấy `DUNG: khong nap duoc giong Viet`, giữ nguyên log để chẩn đoán; sketch
không tự đổi sang giọng Anh. Nếu khởi động lại liên tục, gửi boot log, đặc biệt
phần PSRAM/heap và dòng lỗi trước khi reset.

## 4. Mở code trong Arduino IDE

Mở `voice_test/voice_test.ino`. Tuy nhiên Arduino IDE không tự tìm các thư viện
đặt trong `libraries/` bên cạnh sketch. Để nạp ngay, dùng script ở trên.
Nếu muốn biên dịch bằng IDE, thêm ba thư viện từ thư mục này vào sketchbook
Arduino của bạn: `arduino-espeak-ng`, `arduino-posix-fs`, `arduino-audio-tools`.
Chọn ESP32S3 Dev Module, Flash16MB, OPI PSRAM và cùng cấu hình USB như script.

## Nguồn thư viện

- https://github.com/pschatzmann/arduino-espeak-ng
- https://github.com/pschatzmann/arduino-posix-fs
- https://github.com/pschatzmann/arduino-audio-tools

Giữ các tệp giấy phép trong từng thư viện. `dependencies.json` ghi commit đã
tải và các chỉnh sửa tương thích nếu có. Chưa tích hợp giọng đọc vào model găng
tay; đây là bài test chất giọng và đường phát loa trước.

Biên dịch đã đạt ngày 20/11/2026 với core 2.0.14: chương trình **1.470.689 byte**,
biến toàn cục **35.440 byte**. Số RAM này chưa tính bộ nhớ cấp phát khi chạy.
Chưa nạp/nghe thử trên bo thật; xem `build_report.json` để đối chiếu bản build.
