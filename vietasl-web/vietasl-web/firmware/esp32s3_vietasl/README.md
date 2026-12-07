# HƯỚNG DẪN CÀI ĐẶT FIRMWARE ESP32-S3 (ST7789 + INMP441)
**Dự án:** VietASL 3D Avatar Display & I2S Microphone Streamer

---

## 1. Cài đặt 2 thư viện màn hình trong Arduino IDE (Nếu chưa có)
Mở Arduino IDE -> `Sketch` -> `Include Library` -> `Manage Libraries...` (hoặc `Ctrl + Shift + I`):
1. Tìm `Adafruit GFX Library` (bởi **Adafruit**) -> Bấm **Install**.
2. Tìm `Adafruit ST7735 and ST7789 Library` (bởi **Adafruit**) -> Bấm **Install** (nếu hỏi cài thêm dependency, chọn *Install All*).
3. Thư viện `TJpg_Decoder` (bởi **Bodmer**) và `WebSockets` (bởi **Markus Sattler**) mà bạn đã cài trước đó.

> **ĐẶC BIỆT:** Phiên bản này **KHÔNG CẦN** đụng tới bất kỳ file `User_Setup.h` nào! Mọi cấu hình chân và kích xung khởi tạo phần cứng đã được nhúng thẳng vào file code.

---

## 2. Sơ đồ đấu nối chân
* **Màn hình ST7789 (240x320 Dọc):**
  * `VCC` -> `3.3V` | `GND` -> `GND` | `BLK/BL` -> `3.3V`
  * `SCL / SCK`  -> **GPIO 38**
  * `SDA / MOSI` -> **GPIO 39**
  * `CS`         -> **GPIO 40**
  * `DC / RS`    -> **GPIO 41**
  * `RES / RST`  -> **GPIO 42**
* **Micro INMP441 (I2S):**
  * `VDD` -> `3.3V` | `GND` -> `GND` | `L/R` -> `GND`
  * `SCK` -> **GPIO 5**
  * `WS`  -> **GPIO 6**
  * `SD`  -> **GPIO 7**

---

## 3. Nạp code vào ESP32-S3
1. Mở file `esp32s3_vietasl.ino` trong Arduino IDE.
2. Sửa dòng 34-35 thành Tên và Mật khẩu Wi-Fi nhà bạn:
   ```cpp
   const char* WIFI_SSID     = "TÊN_WIFI_NHÀ_BẠN";
   const char* WIFI_PASSWORD = "MẬT_KHẨU_WIFI_NHÀ_BẠN";
   ```
3. Cắm cáp USB, chọn Board `ESP32S3 Dev Module`, chọn đúng cổng COM.
4. Bấm nút **Upload (Mũi tên tròn)**.
