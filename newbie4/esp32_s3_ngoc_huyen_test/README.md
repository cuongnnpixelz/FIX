# Test Ngọc Huyền / Tí Hon TTS ngoại tuyến trên ESP32-S3 N16R8

Bản test riêng: **nhập văn bản tiếng Việt qua Serial Monitor, S3 tự tạo giọng
Ngọc Huyền rồi phát qua MAX98357A**. Không cần Python hoặc Internet khi sử dụng.
Chưa tích hợp model nhận diện găng tay vào sketch test này.

## Đã chuyển những gì

- Model nguồn: [ngocthien/tihon-tts](https://huggingface.co/ngocthien/tihon-tts).
- Chọn giọng **`ngochuyen`, id 0**, bỏ ba hàng giọng còn lại khỏi firmware.
- Giữ trọng số **FP32**, không train lại, không đổi thành giọng eSpeak.
- Bộ suy luận C++ chạy CPU: token tiếng Việt, conv/GLU, BiGRU, dự đoán thời lượng,
  Gaussian upsampling, decoder FiLM và bộ tổng hợp harmonic + noise.
- Có hậu xử lý được tác giả đề xuất cho Ngọc Huyền: MVF 5 kHz,
  minimum-phase 1,5 kHz, EQ theo cấu hình nguồn.
- Âm thanh **24 kHz, PCM16**, xuất hai kênh L/R giống nhau qua I²S.
- Giới hạn bài test: **32 âm tiết / khoảng 8 giây âm thanh mỗi lần**.
- Tạo toàn bộ tiếng trước rồi phát; bản CPU thử nghiệm có thể chậm trên chip.
  Trên S3 N16R8, câu “Tôi cảm ơn bạn nhiều” mất 5.98 giây tạo âm ở bản cũ và 2.14 giây ở bản này.

Đây là bản chuyển đổi mới của dự án, không phải firmware ESP32 do tác giả
Tí Hon phát hành. Kiểm tra tương đương trên máy được lưu trong `verification.json`;
số đo thời gian trên bo nằm trong `build_report.json`.

## 1. Nối dây

Rút nguồn. Dùng đúng **ESP32-S3 N16R8**, không dùng ESP32 DevKit V1 thường.

| MAX98357A | S3 |
|---|---|
| BCLK | **GPIO17** |
| LRC/LRCLK | **GPIO18** |
| DIN | **GPIO21** |
| VIN | **3V3**, giữ cấu hình nguồn 3,3V đã test |
| GND | **GND chung** |
| GAIN | Để trống như trước |

Loa 4Ω–2W nối vào hai cọc **SPK+ / SPK−** của MAX98357A. Không nối một đầu loa
xuống GND. Giữ chân SD/EN ở cấu hình đã phát được trước đây; không kéo xuống GND.
Không dùng GPIO19/20 vì dành cho USB native. Không cần flex, MPU hoặc LCD cho
bài test này.

## 2. Nạp bằng PowerShell

Đóng Serial Monitor/Python đang giữ COM. Tại `C:\Users\Admin\Downloads\newbie4`:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\esp32_s3_ngoc_huyen_test\nap-ngoc-huyen.ps1 -Port COM10
```

Đổi COM10 nếu bo S3 đang ở cổng khác. Dùng cổng USB–UART với lệnh trên.
Nếu dùng cổng USB native, thêm `-NativeUsb`:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\esp32_s3_ngoc_huyen_test\nap-ngoc-huyen.ps1 -Port COM10 -NativeUsb
```

Script biên dịch và nạp với core **2.0.14**, Flash16MB, **OPI PSRAM**,
phân vùng 3MB APP/9.9MB FATFS, tốc độ nạp **115200**. Không cần cài thư viện TTS
bên ngoài; trọng số và code đã nằm cùng sketch.

Chỉ biên dịch:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\esp32_s3_ngoc_huyen_test\nap-ngoc-huyen.ps1 -CompileOnly
```

Nếu lỗi nạp, giữ BOOT, bấm RESET, thả BOOT rồi thử lại. Gửi nguyên phần
`esptool ... A fatal error occurred ...`, không chỉ dòng `Nap loi` cuối script.

Nếu gặp `Invalid head of packet`, đây là lỗi giao tiếp khi nạp. Script mặc định
đã dùng 115200 baud. Thử đóng Serial Monitor, ngắt USB/nguồn rồi tạm tháo MAX98357A
và các ngoại vi; cắm riêng bo bằng cáp USB dữ liệu tốt, trực tiếp vào máy.
Giữ BOOT, bấm/thả RESET, thả BOOT rồi chạy:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\esp32_s3_ngoc_huyen_test\nap-ngoc-huyen.ps1 -Port COM10 -UploadBaud 57600 -NoStub
```

`-NoStub` dùng bộ nạp ROM thay cho chương trình nạp tạm trong RAM và truyền
không nén; chậm hơn, không bảo đảm sửa được lỗi cáp/nguồn. Chỉ đổi tốc độ nạp,
Serial Monitor vẫn **115200 baud**. Nếu cổng COM thay đổi, sửa lại `-Port`.
Sau khi nạp thành công, ngắt nguồn trước khi nối lại dây loa theo bảng ở trên.

Nạp test này sẽ thay chương trình đang chạy trên S3. Các file nhận diện găng tay
trong `esp32_s3_standalone` vẫn giữ nguyên để nạp lại sau.

## 3. Nhập văn bản và nghe

Mở `ngoc_huyen/ngoc_huyen.ino` nếu cần xem code trong Arduino IDE.
Mở Serial Monitor, đúng Port, **115200 baud**, chọn **Newline**, bấm RESET.

Firmware nhận CR, LF và CRLF (mỗi dòng chỉ xử lý một lần).
Nếu chọn **No line ending**, máy tự xử lý sau 0,25 giây không có byte mới. Khi có
dữ liệu sẽ báo `DA NHAN DU LIEU SERIAL...`, rồi `DA NHAN VAN BAN: ...` trước
khi kiểm tra văn bản. Chỉ có log khởi động chưa chứng minh máy nhận lệnh.

Để thử bằng terminal, **đóng Serial Monitor** rồi chạy lệnh dưới. Công cụ gửi
UTF-8 kèm LF và in phản hồi; Python không chạy model TTS hay tạo âm thanh.
Công cụ này cũng dùng được với firmware cũ, chưa cần nạp V2 để thử:

```powershell
python .\esp32_s3_ngoc_huyen_test\gui-van-ban.py --port COM10 --text /TEST
```

Nếu thiếu `serial`, cài bằng `python -m pip install pyserial`. Nếu không có
byte phản hồi sau 30 giây, công cụ báo kiểm tra COM/USB. Khi đã có phản hồi,
công cụ chờ tối đa 10 phút ở chế độ mặc định.

Nhập vào ô **Message/Send message** phía trên rồi nhấn Enter/Send:

```text
Xin chào. Tôi cảm ơn bạn.
```

Để gọi câu mẫu mà không cần gõ dấu:

```text
/TEST
```

Chờ các giai đoạn `ENCODER`, `GRU`, `DECODER`, `NOISE_FFT`, `HARMONICS`… kết thúc.
Khi hiện `DANG PHAT`, loa sẽ đọc. Sau `DOC XONG` mới nhập câu tiếp để tránh tràn
bộ đệm Serial trong lúc chip đang tính.

Các lệnh:

| Lệnh nhập | Tác dụng |
|---|---|
| Câu tiếng Việt có dấu | Tạo và đọc chính câu nhập |
| `/TEST` | Đọc “Xin chào. Tôi cảm ơn bạn.” |
| Enter trống | Lặp lại văn bản trước; nếu IDE không gửi dòng trống thì dùng `/TEST` |
| `/V50` | Âm lượng số 50%; nhận `/V10` đến `/V100` |
| `/INFO` | Xem flash, PSRAM, heap và bộ nhớ còn trống tại thời điểm hỏi |

Mức âm lượng mặc định **50%**, không phải phép đo công suất loa.

Văn bản thử được hỗ trợ: tiếng Việt NFC/NFD, chữ hoa/thường, dấu câu và số nguyên
không âm đến 999.999.999. Với **ngày giờ, số thập phân, số âm, tiền, email, đơn
vị viết tắt**, hãy viết bằng chữ trong bản này. Bộ chuẩn hóa Python đầy đủ của
tác giả chưa được chuyển toàn bộ; không giả định cú pháp số đặc biệt được đọc
giống demo web. Một số từ mượn được đọc theo quy tắc; từ lạ được đánh vần.

Nếu báo câu quá dài hoặc thời lượng vượt mức, chia câu thành các phần ngắn hơn;
chương trình không tự cắt âm thanh rồi báo thành công.

## 4. Dung lượng và cách kiểm tra

- Riêng trọng số một giọng **386.368 byte**.
- Toàn firmware và RAM tĩnh: xem **`build_report.json`**, không lấy kích thước
  file `.cpp`, `.safetensors`, hoặc ZIP để coi là dung lượng chương trình.
- Bản này cần **8 MB PSRAM trên N16R8**. Bộ đệm làm việc được cấp phát vào PSRAM,
  kiểm tra ít nhất 5 MiB còn trống trước khi tạo tiếng. RAM tĩnh không thể hiện
  toàn bộ RAM dùng khi tổng hợp.
- Các dòng `TAO XONG: ... xu ly / ... am thanh` và `RTF` cho biết tốc độ bo thật.
  RTF >1 nghĩa là tạo tiếng lâu hơn độ dài câu. Chưa khẳng định đạt thời gian thực.
- `/INFO` sau khi đọc xong cho biết bộ nhớ sau khi các bộ đệm tạm đã được giải phóng.

### Kiểm tra bản chuyển đổi trên máy

`verify_port.py` biên dịch đúng code C++ bằng Zig và so với mã PyTorch nguồn:

- 1.016 ca tách âm tiết, gồm chữ hoa/NFD và 1.000 âm tiết được tạo theo quy tắc.
- Sáu nhóm đầu vào lỗi phải bị từ chối.
- 10 câu đối chiếu phần acoustic; ba câu đối chiếu cả DSP với cùng nhiễu đầu vào.
- Có tối ưu sin bằng bảng tra và FFT C++, kiểm tra sai số thay vì giả định giống.

`preview_cpp_1.wav` là **“Xin chào. Tôi cảm ơn bạn.”** tạo bởi chính bản C++ trên
máy, không phải WAV mẫu tải từ web. Các tệp `preview_cpp_2.wav` và
`preview_cpp_3.wav` là “Bạn tên gì?” và “Bạn khỏe không?”. Có thể nghe trước,
nhưng chất lượng/âm lượng trên loa còn phụ thuộc đường phát và phần cứng.

Các công cụ Python `export_weights.py`, `verify_port.py` chỉ phục vụ xuất và kiểm
tra trên máy; S3 không gọi các script đó khi đọc.

## Nguồn và giấy phép

Bản C++ này phỏng theo TiHon-TTS của **Nguyễn Ngọc Thiên**. Trọng số, cấu hình và
mã nguồn upstream công bố **CC BY-NC 4.0 (phi thương mại)**; xem `upstream/NOTICE`
và [trang model](https://huggingface.co/ngocthien/tihon-tts).
Không dùng giọng để mạo danh. Giữ thông tin nguồn/giấy phép khi chia sẻ bản test.
SHA256 nguồn và số tensor được lưu trong `model_info.json`.
