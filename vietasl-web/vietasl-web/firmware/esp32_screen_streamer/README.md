# HƯỚNG DẪN CÀI ĐẶT FIRMWARE ESP32 SCREEN STREAMER
**Dự án:** VietASL 3D Avatar Screen Streamer (Màn hình phụ hiển thị ngôn ngữ ký hiệu)

---

## 1. Các bước chuẩn bị trong Arduino IDE

1. **Cài đặt Board ESP32 (nếu chưa có):**
   - Vào `File` -> `Preferences` -> dán URL vào *Additional Boards Manager URLs*:  
     `https://raw.githubusercontent.com/espressif/arduino-esp32/gh-pages/package_esp32_index.json`
   - Vào `Tools` -> `Board` -> `Boards Manager` -> tìm `esp32` by Espressif -> bấm **Install**.

2. **Cài đặt 3 thư viện bắt buộc (Library Manager):**
   - Mở `Tools` -> `Manage Libraries...`:
     1. Tìm `WebSockets` (tác giả: **Markus Sattler**) -> bấm **Install** (v2.4.0+).
     2. Tìm `TFT_eSPI` (tác giả: **Bodmer**) -> bấm **Install**.
     3. Tìm `TJpg_Decoder` (tác giả: **Bodmer**) -> bấm **Install**.

---

## 2. Cấu hình chân màn hình (TFT_eSPI User_Setup)

Tùy theo loại mạch ESP32 và màn hình bạn đang dùng, mở file `User_Setup.h` (trong thư mục `Arduino/libraries/TFT_eSPI/User_Setup.h`) để chọn cấu hình chân:

### A. Nếu bạn dùng mạch CYD (Cheap Yellow Display ESP32-2432S028R 2.8 inch):
- Driver: `#define ILI9341_2_DRIVER`
- Các chân kết nối:
  ```cpp
  #define TFT_MISO 12
  #define TFT_MOSI 13
  #define TFT_SCLK 14
  #define TFT_CS   15
  #define TFT_DC    2
  #define TFT_RST  -1
  #define TFT_BL   21
  ```

### B. Nếu bạn dùng ESP32 thường + Màn hình rời ST7789 (240x240 hoặc 240x320):
- Driver: `#define ST7789_DRIVER`
- Các chân kết nối SPI tiêu chuẩn:
  ```cpp
  #define TFT_MOSI 23
  #define TFT_SCLK 18
  #define TFT_CS    5
  #define TFT_DC    2
  #define TFT_RST   4
  ```

---

## 3. Nạp Code vào ESP32

1. Mở file `esp32_screen_streamer.ino` trong Arduino IDE.
2. Điền tên và mật khẩu Wi-Fi nhà bạn tại dòng 23-24:
   ```cpp
   const char* WIFI_SSID     = "TÊN_WIFI_CỦA_BẠN";
   const char* WIFI_PASSWORD = "MẬT_KHẨU_WIFI";
   ```
3. Cắm cáp USB nối ESP32 với máy tính.
4. Chọn đúng Board (ví dụ `ESP32 Dev Module`) và cổng COM tương ứng.
5. Bấm nút **Upload (Mũi tên tròn)**.

---

## 4. Cách kết nối từ Điện thoại (Redmi Note 7)

1. Khi nạp xong, màn hình LCD của ESP32 sẽ sáng lên và hiển thị:
   ```
   VietASL 3D Display
   ĐỊA CHỈ IP ESP32: 192.168.1.X
   ```
2. Mở trình duyệt Chrome trên điện thoại (đang bắt cùng mạng Wi-Fi).
3. Mở web VietASL (`http://192.168.1.9:3000` hoặc bản PWA đã cài).
4. Bấm nút biểu tượng **ESP32 (màn hình TV)** ở góc trên bên phải màn hình avatar.
5. Nhập địa chỉ IP hiển thị trên màn hình LCD (ví dụ `192.168.1.X`) rồi bấm **"Kết nối"**.
6. Nút ESP32 sẽ chuyển sang màu xanh lá 🟢. Giờ đây bất cứ khi nào bạn nói hoặc gõ từ vựng trên điện thoại, nhân vật 3D sẽ diễn hoạt đồng bộ tức thì trên màn hình ESP32!
