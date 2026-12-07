# Găng tay nói tiếng Việt trên ESP32-S3 N16R8

ESP32-S3 lấy mẫu năm ngón và MPU6050 ở 100 Hz, chạy model ExtraTrees U4–U7 (16 cử chỉ và nền `NONE`), ghép câu rồi tổng hợp tiếng Việt bằng giọng Ngọc Huyền. Sau khi nạp, dùng nguồn USB 5 V từ pin dự phòng để mang đi. Máy tự khởi động ở chế độ ghép câu.

## Đấu dây khi đã ngắt nguồn

Đọc số **GPIO in trên bo**. Mỗi ngón dùng một cầu chia áp riêng. Nếu đang dùng đúng mạch flex của dự án, giữ nguyên điện trở và chiều lắp, chỉ chuyển dây tín hiệu.

| Bộ phận | Chân hoặc tín hiệu | ESP32-S3 |
|---|---|---|
| Flex F1 | Ngón cái | GPIO4 |
| Flex F2 | Ngón trỏ | GPIO5 |
| Flex F3 | Ngón giữa | GPIO6 |
| Flex F4 | Ngón áp út | GPIO7 |
| Flex F5 | Ngón út | GPIO8 |
| MPU6050 | SDA, SCL | GPIO11, GPIO12 |
| MPU6050 | VCC, GND | 3V3, GND |
| MAX98357A | BCLK, LRC, DIN | GPIO17, GPIO18, GPIO21 |
| MAX98357A | VIN, GND | 3V3, GND như bản giọng đã thử |
| Loa 4 Ω / 2 W | Hai dây loa | SPK+ và SPK− trên MAX98357A |

```text
3V3 ── flex ──┬── GPIO đọc ngón
              └── 10 kΩ ── GND
```

Gom năm dây tín hiệu flex thành một bó, giữ MPU đúng vị trí và chiều trục như lúc thu dữ liệu. Đặt năm điện trở cạnh bo, dùng chung thanh 3V3 và GND. Gom dây MPU thành bó thứ hai. Đặt MAX98357A gần loa, đi hai dây loa sát nhau và tách khỏi bó tín hiệu flex. GAIN để trống, giữ SD/EN như cấu hình loa đã chạy. Hai đầu loa chỉ nối vào hai cọc loa.

## Dùng ngoài máy tính

1. Đeo găng rồi bật nguồn. Nếu chưa có mốc flex hợp lệ, làm theo tiếng “Duỗi cả bàn tay và giữ yên”, sau đó “Gập cả năm ngón và giữ yên”. Mỗi tư thế có 5 giây chuẩn bị và 3 giây đo. Nếu chưa đạt, máy hướng dẫn lại. Mốc đạt được lưu trên bo.
2. Khi nghe “Duỗi tay và đặt yên”, đặt tay ở tư thế nghỉ để đo MPU. Chờ loa nói **“Sẵn sàng”** rồi làm cử chỉ.
3. Làm các từ liên tiếp. Ví dụ thực hiện **TÔI → CẢM ƠN → BẠN**, sau đó về tư thế nghỉ đã thu cho `NONE`. Mỗi cửa sổ dài 1,5 giây, cách nhau 0,25 giây. Sau 10 kết quả nền liên tiếp, máy lọc các từ và đọc câu. Một nhãn khác giữa chừng đặt lại bộ đếm. Từ kết quả nền đầu tiên đến kết quả thứ mười mất khoảng 2,25 giây ở nhịp chuẩn. Thời gian từ lúc tay dừng có thể dài hơn.
4. Chờ loa đọc xong mới làm câu tiếp. Các mẫu trong lúc tạo tiếng và phát loa được bỏ khỏi cửa sổ nhận câu kế tiếp. Nếu chỉ thấy nền hoặc không từ nào đạt ngưỡng, loa im lặng.

Hai nhãn mới `NEED_HELP` và `CAN_I_HELP_YOU` được đọc lần lượt là “Tôi cần giúp đỡ” và “Tôi có thể giúp gì cho bạn”. Với cụm quen thuộc, `BẠN → KHỎE` đọc thành “Bạn khỏe không”. Các chuỗi khác được đọc theo thứ tự những từ đã nhận.

Trong lúc nhận diện, flex chỉ báo lỗi nếu ADC ≤ 8 hoặc ≥ 4087. Log ghi rõ ngón, GPIO và giá trị ADC. Mẫu nhảy lẻ còn trong dải vẫn đi qua bộ lọc trung vị như lúc huấn luyện, không in cảnh báo hay hủy câu. Nếu MPU bão hòa hoặc trả về số không hợp lệ, log ghi trục ACC/GYR và giá trị đo; máy hủy lượt đó và tự lấy lại dữ liệu cho lượt tiếp.

Khi thấy `HUY LUOT NAY`, đặt tay yên. Bo tiếp tục lấy mẫu, chờ chuyển động cổ tay lắng xuống ít nhất 300 ms rồi thu cửa sổ mới. Sau lỗi MPU hoặc mất nhịp, bộ lọc hướng còn cần khoảng 2 giây khởi tạo. Khi Serial hiện `SAN SANG: da co du lieu hop le`, làm lại câu từ đầu. Nếu mất I²C, bo tự dò địa chỉ MPU và đặt lại cấu hình cảm biến. Nếu lỗi phần cứng tiếp diễn, Serial tiếp tục nêu lỗi. Các trạng thái nhận diện được in qua Serial; loa vẫn đọc kết quả câu khi dùng độc lập.

## Nạp lại khi cần

Từ thư mục dự án, đóng Serial Monitor và dùng đúng cổng của S3.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\esp32_s3_gang_tay_16_tu\nap.ps1 -Port COM10
```

Sketch Arduino nằm ở `firmware/firmware.ino`. Cấu hình đã chọn ESP32S3 Dev Module, Flash 16 MB, OPI PSRAM, phân vùng ứng dụng 3 MB. Serial Monitor 115200 dành cho chẩn đoán. Có thể gửi `C` để xóa mốc flex và đo lại khi thay găng hoặc mạch chia áp.

Để chỉnh âm lượng, mở Serial Monitor ở **115200 baud**, gửi `V80` để đặt 80% hoặc `V100` để đặt 100%. Nhận mức từ 10 đến 100, kể cả ở chế độ **No Line Ending**. Gửi sau khi loa đọc xong. Khi thấy `AM LUONG: 80% (da luu).`, mức mới áp dụng từ câu tiếp theo và được giữ sau khi tắt nguồn.

Gửi `T` khi găng đang rảnh để nghe “Xin chào. Tôi cảm ơn bạn.” mà không cần làm cử chỉ. Giọng nói được tổng hợp ở 24 kHz rồi chuyển lên 48 kHz trước khi gửi qua I²S cho MAX98357A. Bộ giới hạn giảm các đỉnh âm lớn để phù hợp với ampli đang dùng nguồn 3,3 V.

## Bản màn hình TFT và avatar web

Dùng `-Tft` để nạp bản chỉ xuất hình lên màn hình. Chế độ này không mở micro, không cần Groq và không dùng loa. Nếu gắn găng, flex và MPU giữ nguyên dây. ESP32-S3 nhận cử chỉ và gửi câu lên Sign Studio. Trình duyệt dựng avatar 3D và gửi các khung hình 320 × 240 xuống TFT qua Wi-Fi nội bộ.

| TFT ST7789 | ESP32-S3 |
|---|---|
| SCK / CLK | GPIO38 |
| MOSI / SDA / SDI | GPIO39 |
| CS | GPIO40 |
| DC / RS | GPIO41 |
| RST | GPIO42 |
| VCC và BLK / LED | 3V3 |
| GND | GND |

Màn hình dùng SPI một chiều, để trống chân SDO/MISO. Cấu hình Wi-Fi cục bộ tùy chọn nằm trong `firmware/tft_wifi.local.h`, với hai macro `TFT_WIFI_SSID` và `TFT_WIFI_PASS`. Nếu không có file này, bo dùng cấu hình Wi-Fi đã lưu. Giữ file Wi-Fi riêng trong máy. Thư viện TFT dùng Adafruit ST7735/ST7789, Adafruit GFX, WebSockets, ArduinoJson 7 và JPEGDecoder.

Nạp từ thư mục dự án sau khi đóng Serial Monitor:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\esp32_s3_gang_tay_16_tu\nap.ps1 -Tft -Port COM10
```

Bật Sign Studio trên máy tính:

```powershell
Set-Location '.\language translate\language translate'
npm.cmd run dev -- --host 127.0.0.1
```

Mở `http://127.0.0.1:3001`. Máy tính và S3 cần cùng mạng Wi-Fi. Dùng IP hiện trên TFT hoặc dòng `IP ESP32 TFT` ở Serial Monitor 115200. Trong Sign Studio, nhập IP, nhấn **ESP32**, rồi nhấn **Truyền TFT**. Thử gõ “Xin chào” hoặc chọn câu mẫu trên web để kiểm tra hình. Khi dùng găng, chờ hiện sẵn sàng, làm cử chỉ rồi nghỉ để chốt câu.

Model nhận diện nguồn và SHA-256 nằm trong `model_info.json`. Giọng Ngọc Huyền dùng trọng số TiHon-TTS, xem `NOTICE-TiHon.txt` và [trang model](https://huggingface.co/ngocthien/tihon-tts).
