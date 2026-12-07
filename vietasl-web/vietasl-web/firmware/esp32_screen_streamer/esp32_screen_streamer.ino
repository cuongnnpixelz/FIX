/**
 * ============================================================================
 * VietASL — Trình nhận & Hiển thị Hoạt ảnh 3D trên Màn hình ESP32 qua Wi-Fi
 * ============================================================================
 * Tác giả: Antigravity AI & VietASL Project
 * Nền tảng: ESP32 / ESP32-S3 / CYD (Cheap Yellow Display ESP32-2432S028)
 * 
 * Các thư viện cần cài đặt trong Arduino IDE (Library Manager):
 * 1. "WebSockets" by Markus Sattler (v2.4.0 trở lên)
 * 2. "TFT_eSPI" by Bodmer (hoặc "LovyanGFX")
 * 3. "TJpg_Decoder" by Bodmer
 * ============================================================================
 */

#include <WiFi.h>
#include <esp_system.h>
#include <WebSocketsServer.h>
#include <TFT_eSPI.h>
#include <TJpg_Decoder.h>

// ----------------------------------------------------------------------------
// 1. CẤU HÌNH THÔNG TIN MẠNG WI-FI
// (Lưu ý: Điện thoại và ESP32 phải bắt chung mạng Wi-Fi này)
// ----------------------------------------------------------------------------
const char* WIFI_SSID     = "YOUR_WIFI_NAME";     // Thay bằng tên Wi-Fi nhà bạn
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD"; // Thay bằng mật khẩu Wi-Fi

// Cổng WebSocket nhận luồng hình ảnh
#define WS_PORT 81

// ----------------------------------------------------------------------------
// 2. KHỞI TẠO ĐỐI TƯỢNG PHẦN CỨNG
// ----------------------------------------------------------------------------
TFT_eSPI tft = TFT_eSPI();
WebSocketsServer webSocket = WebSocketsServer(WS_PORT);

// Biến theo dõi trạng thái và hiệu năng
uint32_t frameCount = 0;
uint32_t lastFpsCheck = 0;
uint16_t currentFps = 0;
uint8_t connectedClientNum = 255;

// ----------------------------------------------------------------------------
// 3. HÀM CALLBACK RENDER JPEG TRỰC TIẾP LÊN MÀN HÌNH TFT
// ----------------------------------------------------------------------------
bool tft_output(int16_t x, int16_t y, uint16_t w, uint16_t h, uint16_t* bitmap) {
  // Dừng nếu tọa độ vượt ra ngoài khung màn hình
  if (y >= tft.height()) return 0;
  // Đẩy khối pixel màu RGB565 ra màn hình qua SPI DMA
  tft.pushImage(x, y, w, h, bitmap);
  return 1;
}

// ----------------------------------------------------------------------------
// 4. HIỂN THỊ MÀN HÌNH CHỜ (STANDBY SCREEN)
// ----------------------------------------------------------------------------
void drawStandbyScreen() {
  tft.fillScreen(TFT_BLACK);
  
  // Thanh tiêu đề xanh công nghệ
  tft.fillRect(0, 0, 320, 38, 0x1254); // Xanh dương đậm #1447A6
  tft.setTextColor(TFT_WHITE, 0x1254);
  tft.setTextSize(2);
  tft.setTextDatum(MC_DATUM);
  tft.drawString("VietASL 3D Display", 160, 19);

  // Khung trạng thái
  tft.setTextDatum(TL_DATUM);
  tft.setTextSize(1);
  tft.setTextColor(TFT_LIGHTGREY, TFT_BLACK);
  tft.drawString("Trang thai: Dang cho ket noi tu dien thoai...", 15, 55);

  // Hộp IP nổi bật
  tft.drawRoundRect(15, 75, 290, 80, 8, TFT_DARKGREY);
  tft.fillRoundRect(16, 76, 288, 78, 8, 0x18E3); // Xám đậm
  
  tft.setTextColor(0x7E3F, 0x18E3); // Xanh ngọc
  tft.setTextSize(1);
  tft.drawString("DIA CHI IP ESP32 (Nhap tren web dien thoai):", 25, 88);

  tft.setTextColor(TFT_YELLOW, 0x18E3);
  tft.setTextSize(3);
  tft.drawString(WiFi.localIP().toString(), 30, 110);

  // Hướng dẫn nhanh
  tft.setTextSize(1);
  tft.setTextColor(TFT_SILVER, TFT_BLACK);
  tft.drawString("1. Mo web VietASL tren dien thoai", 15, 175);
  tft.drawString("2. Bam nut bieu tuong ESP32 (goc phai man hinh)", 15, 195);
  tft.drawString("3. Nhap IP tren va bam KET NOI", 15, 215);
}

// ----------------------------------------------------------------------------
// 5. XỬ LÝ SỰ KIỆN WEBSOCKET (NHẬN KHUNG HÌNH JPEG TỪ ĐIỆN THOẠI)
// ----------------------------------------------------------------------------
void onWebSocketEvent(uint8_t num, WStype_t type, uint8_t * payload, size_t length) {
  switch (type) {
    case WStype_DISCONNECTED:
      Serial.printf("[WS] Client #%u disconnected | RSSI: %d | largest heap block: %u\n",
                    num, WiFi.RSSI(), (unsigned)ESP.getMaxAllocHeap());
      if (num == connectedClientNum) {
        connectedClientNum = 255;
        if (WiFi.status() == WL_CONNECTED) drawStandbyScreen();
      }
      break;

    case WStype_CONNECTED: {
      IPAddress ip = webSocket.remoteIP(num);
      Serial.printf("[WS] Dien thoai ket noi thanh cong tu: %d.%d.%d.%d\n", ip[0], ip[1], ip[2], ip[3]);
      connectedClientNum = num;
      tft.fillScreen(TFT_BLACK);
      char ready[72];
      snprintf(ready, sizeof(ready), "{\"type\":\"display_ready\",\"maxFrameBytes\":%u}",
               (unsigned)WEBSOCKETS_MAX_DATA_SIZE);
      webSocket.sendTXT(num, ready);
      break;
    }

    case WStype_BIN: {
      const bool wantsAck = length >= 4 && memcmp(payload, "ACK1", 4) == 0;
      if (wantsAck) {
        payload += 4;
        length -= 4;
      }
      // Nhận được khối dữ liệu nhị phân (Binary JPEG image frame)
      if (length > 100) {
        // Giải mã và vẽ trực tiếp lên tọa độ (0, 0) của màn hình
        const JRESULT result = TJpgDec.drawJpg(0, 0, payload, length);
        // tft_output stops the decoder at the bottom edge once the visible rows are drawn.
        const bool drawn = result == JDR_OK || result == JDR_INTR;
        if (wantsAck) {
          webSocket.sendTXT(num, drawn
            ? "{\"type\":\"frame_done\",\"drawn\":true}"
            : "{\"type\":\"frame_done\",\"drawn\":false}");
        }
        if (!drawn) break;
        frameCount++;

        // Tính toán & in FPS mỗi 2 giây vào Serial Monitor
        if (millis() - lastFpsCheck >= 2000) {
          currentFps = (frameCount * 1000) / (millis() - lastFpsCheck);
          Serial.printf("Live 3D Stream: %u FPS (Kich thuoc frame: %u bytes)\n", currentFps, (unsigned int)length);
          frameCount = 0;
          lastFpsCheck = millis();
        }
      } else if (wantsAck) {
        webSocket.sendTXT(num, "{\"type\":\"frame_done\",\"drawn\":false}");
      }
      break;
    }

    case WStype_TEXT:
      Serial.printf("[WS] Text nhan duoc: %s\n", payload);
      break;

    default:
      break;
  }
}

// Start the listener when Wi-Fi gets an IP, including after an outage.
bool serviceDisplayNetwork() {
  static bool listening = false;
  static uint32_t lastRetry = millis();
  if (WiFi.status() != WL_CONNECTED) {
    if (listening) {
      webSocket.close();
      listening = false;
      Serial.println("[Wi-Fi] Mat ket noi, dang thu lai");
    }
    if (millis() - lastRetry >= 15000) {
      lastRetry = millis();
      WiFi.reconnect();
    }
    return false;
  }

  if (!listening) {
    webSocket.begin();
    listening = true;
    Serial.println("[Wi-Fi] Dia chi IP: " + WiFi.localIP().toString());
    drawStandbyScreen();
  }
  lastRetry = millis();
  webSocket.loop();
  return true;
}

// ----------------------------------------------------------------------------
// 6. SETUP & KHỞI CHẠY HỆ THỐNG
// ----------------------------------------------------------------------------
void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.printf("[Boot] reset reason: %d\n", (int)esp_reset_reason());
  Serial.println("\n[VietASL] Khoi dong bo thu man hinh ESP32 3D...");

  // Khởi động màn hình LCD
  tft.begin();
  tft.setRotation(1); // 1: Màn hình ngang 320x240
  tft.fillScreen(TFT_BLACK);
  tft.setTextColor(TFT_WHITE, TFT_BLACK);
  tft.setTextSize(2);
  tft.setCursor(20, 40);
  tft.println("VietASL Starting...");
  tft.setTextSize(1);
  tft.setCursor(20, 80);
  tft.print("Dang ket noi Wi-Fi: ");
  tft.println(WIFI_SSID);

  // Cấu hình thư viện giải mã JPEG siêu tốc
  TJpgDec.setJpgScale(1);          // Tỷ lệ 1:1 không co giãn
  TJpgDec.setSwapBytes(true);      // Chuẩn hóa byte order màu RGB565 cho TFT_eSPI
  TJpgDec.setCallback(tft_output); // Gán hàm vẽ pixel

  // Kết nối Wi-Fi
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  webSocket.onEvent(onWebSocketEvent);
  webSocket.enableHeartbeat(15000, 4000, 2);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
}

// ----------------------------------------------------------------------------
// 7. VÒNG LẶP CHÍNH (LOOP)
// ----------------------------------------------------------------------------
void loop() {
  if (!serviceDisplayNetwork()) delay(10);
}
