// ==============================================================================
// CẤU HÌNH TFT_eSPI CHO ESP32-S3 + MÀN HÌNH ST7789 (240x320 DỌC)
// Copy toàn bộ nội dung file này dán đè vào:
// Arduino/libraries/TFT_eSPI/User_Setup.h
// ==============================================================================

#define USER_SETUP_INFO "User_Setup_ESP32S3_ST7789_240x320_VietASL"

// 1. DRIVER MÀN HÌNH ST7789
#define ST7789_DRIVER

// 2. ĐỘ PHÂN GIẢI
#define TFT_WIDTH  240
#define TFT_HEIGHT 320

// 3. ĐỊNH NGHĨA CHÂN KẾT NỐI ESP32-S3 (THEO SƠ ĐỒ CHUẨN CỦA BẠN)
#define TFT_MOSI 39  // Dữ liệu SPI (SDA / MOSI)
#define TFT_SCLK 38  // Xung nhịp SPI (SCL / SCK)
#define TFT_CS   40  // Chọn chip (CS)
#define TFT_DC   41  // Lệnh / Dữ liệu (DC / RS)
#define TFT_RST  42  // Reset màn hình (RST)

// Chân đèn nền (nếu bạn nối BLK vào 3.3V thì có thể bỏ qua dòng này)
// #define TFT_BL   45

// 4. CÁC FONT CHỮ CẦN NẠP
#define LOAD_GLCD   // Font 1
#define LOAD_FONT2  // Font 2
#define LOAD_FONT4  // Font 4
#define LOAD_FONT6  // Font 6
#define LOAD_FONT7  // Font 7
#define LOAD_FONT8  // Font 8
#define LOAD_GFXFF  // FreeFonts
#define SMOOTH_FONT

// 5. TỐC ĐỘ GIAO TIẾP SPI
// 40MHz cho ST7789 đảm bảo tốc độ đẩy khung hình 30-40 FPS siêu mượt
#define SPI_FREQUENCY       40000000
#define SPI_READ_FREQUENCY  20000000
