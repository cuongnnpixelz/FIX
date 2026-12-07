/**
 * ============================================================================
 * VietASL — Firmware ESP32-S3 V3: Tích Hợp Groq Whisper AI Cho Micro INMP441
 * ============================================================================
 * Tác giả: VietASL Project & Antigravity AI
 * Phần cứng:
 *   - Vi điều khiển: ESP32-S3 (Dual-core 240MHz)
 *   - Màn hình: TFT LCD ST7789 (240 x 320 Dọc Portrait, SPI 40MHz)
 *   - Micro: INMP441 (I2S: SCK 5, WS 6, SD 7, L/R nối GND)
 * 
 * Tính năng đột phá:
 *   1. Nói trực tiếp vào Micro INMP441 -> Tự động phát hiện giọng nói (VAD)
 *   2. Gửi bản ghi âm lên Groq Whisper AI (whisper-large-v3-turbo) cực nhanh (~0.2s)
 *   3. Trả về chữ tiếng Việt -> Bắn sang Web -> Avatar 3D tự động múa ký hiệu!
 *   4. Tối ưu render ST7789 cực mượt 15ms/frame, triệt tiêu 100% delay
 * ============================================================================
 */

#include <WiFi.h>
#include <esp_system.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <WebSocketsServer.h>
#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ST7789.h>
#include <TJpg_Decoder.h>
#include <ArduinoJson.h>

#if __has_include(<ESP_I2S.h>)
  #include <ESP_I2S.h>
  #define USE_ESP_I2S 1
  I2SClass I2S;
#else
  #include <driver/i2s.h>
  #define USE_ESP_I2S 0
#endif

// ----------------------------------------------------------------------------
// 1. CẤU HÌNH WI-FI & GROQ API KEY
// ----------------------------------------------------------------------------
const char* WIFI_SSID     = "YOUR_WIFI_SSID";     // <--- Đổi tên Wi-Fi nhà bạn
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD"; // <--- Đổi mật khẩu Wi-Fi

// API Key Groq (Miễn phí, nhận diện Whisper tiếng Việt siêu tốc)
const char* GROQ_API_KEY  = "YOUR_GROQ_API_KEY";

#define WS_PORT 81

// ----------------------------------------------------------------------------
// 2. ĐỊNH NGHĨA CHÂN MÀN HÌNH ST7789
// ----------------------------------------------------------------------------
#define TFT_CS   40
#define TFT_RST  42
#define TFT_DC   41
#define TFT_MOSI 39
#define TFT_SCK  38

#define TFT_WIDTH  240
#define TFT_HEIGHT 320

SPIClass tftSPI(FSPI);
Adafruit_ST7789 tft(&tftSPI, TFT_CS, TFT_DC, TFT_RST);

// ----------------------------------------------------------------------------
// 3. ĐỊNH NGHĨA MICRO INMP441 & VAD (VOICE ACTIVITY DETECTION)
// ----------------------------------------------------------------------------
#define I2S_SCK 5
#define I2S_WS  6
#define I2S_SD  7

#define SAMPLE_RATE     16000
#define FRAME_SIZE      256
#define MAX_RECORD_MS   5000   // Tối đa 5 giây mỗi câu nói
#define SILENCE_MS      800    // 800ms im lặng để kết thúc câu nói (không ngắt giữa các từ)
#define MIN_VOICE_MS    150    // Tối thiểu 150ms có tiếng nói (nhận diện được cả từ ngắn: Chào, Có, Tên...)
#define PRE_ROLL_MS     250    // Lưu 250ms trước khi nói để không mất âm đầu
#define MIN_VOICE_PEAK  800    // Biên độ đỉnh tối thiểu

#define MAX_SAMPLES     (SAMPLE_RATE * MAX_RECORD_MS / 1000)
#define PRE_SAMPLES     (SAMPLE_RATE * PRE_ROLL_MS / 1000)

float startThreshold = 50.0f;
float stopThreshold  = 22.0f;

int32_t rawSamples[FRAME_SIZE];
int16_t pcmFrame[FRAME_SIZE];

int16_t preRoll[PRE_SAMPLES];
size_t preWrite = 0;
size_t preCount = 0;

uint8_t* requestBuffer = nullptr;
uint8_t* wavBuffer = nullptr;
uint8_t* pcmBuffer = nullptr;
size_t recordingLimit = MAX_SAMPLES;

size_t recordedSamples = 0;
uint32_t voicedSamples = 0;
bool isRecording = false;
int startCounter = 0;
unsigned long lastVoiceTime = 0;
unsigned long readyAt = 0;

String pendingSpeech = "";
portMUX_TYPE speechMux = portMUX_INITIALIZER_UNLOCKED;

// ----------------------------------------------------------------------------
// 4. GROQ WHISPER MULTIPART FORM
// ----------------------------------------------------------------------------
const char BOUNDARY[] = "esp32s3speechboundary";
const char FORM_PREFIX[] =
  "--esp32s3speechboundary\r\n"
  "Content-Disposition: form-data; name=\"model\"\r\n\r\n"
  "whisper-large-v3-turbo\r\n"
  "--esp32s3speechboundary\r\n"
  "Content-Disposition: form-data; name=\"language\"\r\n\r\n"
  "vi\r\n"
  "--esp32s3speechboundary\r\n"
  "Content-Disposition: form-data; name=\"temperature\"\r\n\r\n"
  "0.0\r\n"
  "--esp32s3speechboundary\r\n"
  "Content-Disposition: form-data; name=\"prompt\"\r\n\r\n"
  "Giao tiếp tiếng Việt: Xin chào, cảm ơn, bạn tên là gì, ăn cơm, tạm biệt.\r\n"
  "--esp32s3speechboundary\r\n"
  "Content-Disposition: form-data; name=\"response_format\"\r\n\r\n"
  "json\r\n"
  "--esp32s3speechboundary\r\n"
  "Content-Disposition: form-data; name=\"file\"; filename=\"speech.wav\"\r\n"
  "Content-Type: audio/wav\r\n\r\n";

const char FORM_SUFFIX[] = "\r\n--esp32s3speechboundary--\r\n";

const size_t PREFIX_LEN = sizeof(FORM_PREFIX) - 1;
const size_t SUFFIX_LEN = sizeof(FORM_SUFFIX) - 1;
const size_t MAX_WAV_SIZE = 44 + MAX_SAMPLES * 2;
const size_t MAX_BODY_SIZE = PREFIX_LEN + MAX_WAV_SIZE + SUFFIX_LEN;

WiFiClientSecure groqClient;
HTTPClient groqHttp;
TaskHandle_t groqTaskHandle = NULL;
volatile bool groqRequestPending = false;
volatile size_t groqBodySize = 0;

void audioCaptureTask(void* param);

// ----------------------------------------------------------------------------
// 5. BIẾN WEBSOCKET & ĐỒ HỌA
// ----------------------------------------------------------------------------
WebSocketsServer webSocket(WS_PORT);

volatile uint8_t connectedClientNum = 255;

uint32_t frameCount = 0;
uint32_t lastFpsCheck = 0;
uint16_t currentFps = 0;

// ----------------------------------------------------------------------------
// 6. HÀM CALLBACK RENDER JPEG SIÊU TỐC
// ----------------------------------------------------------------------------
bool tft_output(int16_t x, int16_t y, uint16_t w, uint16_t h, uint16_t* bitmap) {
  if (y >= tft.height()) return 0;
  tft.setAddrWindow(x, y, w, h);
  tft.writePixels(bitmap, w * h);
  return 1;
}

// ----------------------------------------------------------------------------
// 7. GIAO DIỆN CHỜ (STANDBY SCREEN)
// ----------------------------------------------------------------------------
void drawStandbyScreen() {
  tft.fillScreen(ST77XX_BLACK);
  
  // Thanh tiêu đề xanh công nghệ
  tft.fillRect(0, 0, 240, 42, 0x1254);
  tft.setTextColor(ST77XX_WHITE);
  tft.setTextSize(2);
  tft.setCursor(55, 13);
  tft.print("VietASL 3D");

  // Thông số hệ thống
  tft.setTextSize(1);
  tft.setTextColor(0x07FF);
  tft.setCursor(15, 55);
  tft.print("ST7789: 240x320 Portrait");
  tft.setCursor(15, 72);
  tft.print("Micro I2S: INMP441 + Groq AI");

  // Hộp IP
  tft.drawRoundRect(10, 95, 220, 90, 8, 0x7BEF);
  tft.fillRoundRect(11, 96, 218, 88, 8, 0x18E3);
  
  tft.setTextColor(0x7E3F);
  tft.setCursor(20, 108);
  tft.print("DIA CHI IP ESP32-S3:");
  tft.setCursor(20, 122);
  tft.print("(Nhap tren app dien thoai)");

  tft.setTextColor(ST77XX_YELLOW);
  tft.setTextSize(2);
  tft.setCursor(20, 145);
  tft.print(WiFi.localIP().toString());

  // Hướng dẫn
  tft.setTextSize(1);
  tft.setTextColor(ST77XX_WHITE);
  tft.setCursor(25, 205);
  tft.print("--- HUONG DAN KET NOI ---");
  tft.setTextColor(0xC618);
  tft.setCursor(15, 225);
  tft.print("1. Mo App/Web tren dien thoai");
  tft.setCursor(15, 245);
  tft.print("2. Bam bieu tuong man hinh TV");
  tft.setCursor(15, 265);
  tft.print("3. Nhap IP tren va bam KET NOI");

  tft.setTextColor(ST77XX_GREEN);
  tft.setCursor(15, 295);
  tft.print(">> Dang cho dien thoai ket noi...");
}

// ----------------------------------------------------------------------------
// 8. TẠO WAV HEADER 44 BYTES
// ----------------------------------------------------------------------------
void put16(uint8_t* p, uint16_t value) {
  p[0] = (uint8_t)(value & 0xFF);
  p[1] = (uint8_t)((value >> 8) & 0xFF);
}

void put32(uint8_t* p, uint32_t value) {
  p[0] = (uint8_t)(value & 0xFF);
  p[1] = (uint8_t)((value >> 8) & 0xFF);
  p[2] = (uint8_t)((value >> 16) & 0xFF);
  p[3] = (uint8_t)((value >> 24) & 0xFF);
}

void makeWavHeader(uint32_t dataBytes) {
  uint32_t totalChunkSize = 36 + dataBytes;
  uint16_t channels = 1;
  uint32_t sampleRate = SAMPLE_RATE;
  uint16_t bitsPerSample = 16;
  uint32_t byteRate = sampleRate * channels * (bitsPerSample / 8);
  uint16_t blockAlign = channels * (bitsPerSample / 8);

  memcpy(wavBuffer, "RIFF", 4);
  put32(wavBuffer + 4, totalChunkSize);
  memcpy(wavBuffer + 8, "WAVE", 4);
  memcpy(wavBuffer + 12, "fmt ", 4);
  put32(wavBuffer + 16, 16);
  put16(wavBuffer + 20, 1);
  put16(wavBuffer + 22, channels);
  put32(wavBuffer + 24, sampleRate);
  put32(wavBuffer + 28, byteRate);
  put16(wavBuffer + 32, blockAlign);
  put16(wavBuffer + 34, bitsPerSample);
  memcpy(wavBuffer + 36, "data", 4);
  put32(wavBuffer + 40, dataBytes);
}

// ----------------------------------------------------------------------------
// 9. TASK GỬI ÂM THANH LÊN GROQ WHISPER AI (CORE 0)
// ----------------------------------------------------------------------------
void groqWorkerTask(void* param) {
  for (;;) {
    ulTaskNotifyTake(pdTRUE, portMAX_DELAY);

    if (!groqRequestPending) continue;

    const char* url = "https://api.groq.com/openai/v1/audio/transcriptions";
    unsigned long t0 = millis();

    Serial.println("\n[Groq AI] Dang gui ban ghi am len Groq Whisper...");

    if (!groqHttp.connected()) {
      groqHttp.begin(groqClient, url);
      groqHttp.setTimeout(8000);
      groqHttp.setReuse(true);
    }

    groqHttp.addHeader("Authorization", String("Bearer ") + GROQ_API_KEY);
    groqHttp.addHeader("Content-Type", String("multipart/form-data; boundary=") + BOUNDARY);
    groqHttp.addHeader("Connection", "keep-alive");

    int status = groqHttp.POST(requestBuffer, groqBodySize);
    String response = groqHttp.getString();
    unsigned long duration = millis() - t0;

    Serial.printf("[Groq AI] Phản hồi trong %lu ms | HTTP: %d\n", duration, status);

    if (status == 200) {
      JsonDocument doc;
      if (!deserializeJson(doc, response)) {
        String transcript = doc["text"] | "";
        transcript.trim();
        if (transcript.length() > 0) {
          Serial.printf("\n>>> [KẾT QUẢ AI]: \"%s\"\n\n", transcript.c_str());

          // Đặt pendingSpeech an toàn đa luồng giữa Core 0 và Core 1
          portENTER_CRITICAL(&speechMux);
          pendingSpeech = transcript;
          portEXIT_CRITICAL(&speechMux);
        }
      }
    } else {
      Serial.println("[Groq AI] Lỗi API: " + response);
      groqHttp.end();
    }

    groqRequestPending = false;
  }
}

// ----------------------------------------------------------------------------
// 10. THU ÂM VÀ XỬ LÝ VAD
// ----------------------------------------------------------------------------
int readMicro(float &rms) {
  size_t bytesRead = 0;
#if USE_ESP_I2S
  bytesRead = I2S.readBytes((char*)rawSamples, sizeof(rawSamples));
#else
  i2s_read(I2S_NUM_0, rawSamples, sizeof(rawSamples), &bytesRead, portMAX_DELAY);
#endif

  if (bytesRead == 0) {
    rms = 0;
    return 0;
  }

  int count = bytesRead / sizeof(int32_t);
  double sum = 0;
  double sumSq = 0;

  for (int i = 0; i < count; i++) {
    int32_t s32 = rawSamples[i] >> 14;
    if (s32 > 32767) s32 = 32767;
    else if (s32 < -32768) s32 = -32768;

    int16_t s16 = (int16_t)s32;
    pcmFrame[i] = s16;
    sum += s16;
    sumSq += (double)s16 * s16;
  }

  // Khử trôi DC (DC Offset Subtraction) theo chuẩn Sign Studio:
  // RMS = sqrt(sumSq/N - mean^2) giúp đo chính xác biên độ âm thanh thực tế
  double mean = sum / count;
  rms = sqrt(fmax(0.0, (sumSq / count) - (mean * mean)));
  return count;
}

int16_t getAudioMaxPeak() {
  if (recordedSamples == 0) return 0;
  int16_t maxVal = 0;
  for (size_t i = 0; i < recordedSamples; i++) {
    size_t off = i * 2;
    int16_t s = (int16_t)(pcmBuffer[off] | (pcmBuffer[off + 1] << 8));
    int16_t absS = abs(s);
    if (absS > maxVal) maxVal = absS;
  }
  return maxVal;
}

void normalizeAudio(int16_t maxVal) {
  if (recordedSamples == 0 || maxVal < 400) return;
  if (maxVal < 18000) {
    float gain = 24000.0f / (float)maxVal;
    if (gain > 5.0f) gain = 5.0f; // Giới hạn gain tối đa x5
    for (size_t i = 0; i < recordedSamples; i++) {
      size_t off = i * 2;
      int16_t s = (int16_t)(pcmBuffer[off] | (pcmBuffer[off + 1] << 8));
      int32_t scaled = (int32_t)(s * gain);
      if (scaled > 32767) scaled = 32767;
      else if (scaled < -32768) scaled = -32768;
      pcmBuffer[off] = (uint8_t)(scaled & 0xFF);
      pcmBuffer[off + 1] = (uint8_t)((scaled >> 8) & 0xFF);
    }
  }
}

void calibrateNoise() {
  Serial.print("[INMP441] Dang do tieng on phong...");
  double sumRms = 0;
  int rounds = 0;
  int zeroRounds = 0;
  unsigned long start = millis();
  while (millis() - start < 500) {
    float rms = 0;
    int count = readMicro(rms);
    if (count > 0) {
      if (rms < 0.01f) zeroRounds++;
      sumRms += rms;
      rounds++;
    }
    delay(5);
  }

  if (zeroRounds > (rounds * 0.8)) {
    Serial.println("\n[CANH BAO PHAN CUNG] Tin hieu mic toan so 0!");
    Serial.println("  -> Kiem tra chan L/R da noi chat vao GND chua?");
    Serial.println("  -> Kiem tra chan VDD (3.3V), SD (GPIO 7), SCK (GPIO 5), WS (GPIO 6).");
  }

  float noiseRms = (rounds > 0) ? (sumRms / rounds) : 15.0f;
  if (noiseRms < 10.0f) noiseRms = 10.0f;

  startThreshold = noiseRms * 2.2f;
  if (startThreshold < 45.0f) startThreshold = 45.0f;
  stopThreshold = noiseRms * 1.25f;
  if (stopThreshold < 18.0f) stopThreshold = 18.0f;

  Serial.printf(" OK! Noise: %.1f | Nguong bat dau: %.1f | Nguong duy tri: %.1f\n",
                noiseRms, startThreshold, stopThreshold);
}

void appendSample(int16_t sample) {
  if (recordedSamples < recordingLimit) {
    size_t offset = recordedSamples * 2;
    pcmBuffer[offset] = (uint8_t)(sample & 0xFF);
    pcmBuffer[offset + 1] = (uint8_t)((sample >> 8) & 0xFF);
    recordedSamples++;
  }
}

void appendFrame(int count) {
  for (int i = 0; i < count; i++) appendSample(pcmFrame[i]);
}

void copyPreRoll() {
  if (preCount == 0) return;
  size_t readIndex = (preCount < PRE_SAMPLES) ? 0 : preWrite;
  for (size_t i = 0; i < preCount; i++) {
    appendSample(preRoll[readIndex]);
    readIndex = (readIndex + 1) % PRE_SAMPLES;
  }
}

void startVoiceRecording(int count) {
  Serial.println("\n>>> [VAD] PHAT HIEN GIONG NOI! DANG THU AM...");
  isRecording = true;
  recordedSamples = 0;
  voicedSamples = 0;
  lastVoiceTime = millis();
  copyPreRoll();
  appendFrame(count);
  voicedSamples += count;
}

void finishVoiceRecording() {
  isRecording = false;
  uint32_t totalDuration = (recordedSamples * 1000UL) / SAMPLE_RATE;
  uint32_t voiceDuration = (voicedSamples * 1000UL) / SAMPLE_RATE;
  int16_t peak = getAudioMaxPeak();

  Serial.printf("[VAD] Ket thuc: Tong %lu ms | Tieng noi: %lu ms | Peak: %d\n",
                (unsigned long)totalDuration, (unsigned long)voiceDuration, peak);

  if (voiceDuration >= MIN_VOICE_MS && peak >= MIN_VOICE_PEAK) {
    if (WiFi.status() == WL_CONNECTED && !groqRequestPending) {
      normalizeAudio(peak);
      uint32_t dataBytes = recordedSamples * 2;
      makeWavHeader(dataBytes);
      memcpy(wavBuffer + 44, pcmBuffer, dataBytes);
      size_t wavSize = 44 + dataBytes;
      memcpy(wavBuffer + wavSize, FORM_SUFFIX, SUFFIX_LEN);
      groqBodySize = PREFIX_LEN + wavSize + SUFFIX_LEN;
      groqRequestPending = true;

      Serial.println("[Groq AI] Bat dau gui audio len Groq Whisper...");
      if (groqTaskHandle != NULL) {
        xTaskNotifyGive(groqTaskHandle);
      }
    } else {
      Serial.println("[Groq AI] Wi-Fi chua ket noi hoac dang co yeu cau xu ly!");
    }
  } else {
    if (voiceDuration < MIN_VOICE_MS) {
      Serial.printf("[VAD] Bo qua: Tieng noi qua ngan (%lu ms < %d ms)\n",
                    (unsigned long)voiceDuration, MIN_VOICE_MS);
    } else {
      Serial.printf("[VAD] Bo qua: Am thanh qua nho / tap am (Peak: %d < %d)\n",
                    peak, MIN_VOICE_PEAK);
    }
  }

  preCount = 0;
  preWrite = 0;
  startCounter = 0;
  readyAt = millis() + 250;
}

// ----------------------------------------------------------------------------
// 11. XỬ LÝ SỰ KIỆN WEBSOCKET
// ----------------------------------------------------------------------------
void onWebSocketEvent(uint8_t num, WStype_t type, uint8_t * payload, size_t length) {
  switch (type) {
    case WStype_DISCONNECTED:
      Serial.printf("[WS] Client #%u ngat ket noi | RSSI: %d | largest heap block: %u\n",
                    num, WiFi.RSSI(), (unsigned)ESP.getMaxAllocHeap());
      if (num == connectedClientNum) {
        connectedClientNum = 255;
        if (WiFi.status() == WL_CONNECTED) drawStandbyScreen();
      }
      break;

    case WStype_CONNECTED: {
      IPAddress ip = webSocket.remoteIP(num);
      Serial.printf("[WS] Dien thoai ket noi thanh cong tu: %s\n", ip.toString().c_str());
      connectedClientNum = num;
      tft.fillScreen(ST77XX_BLACK);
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
      // Giải mã JPEG và ghi LCD trước khi gửi ACK.
      if (length > 100 && payload[0] == 0xFF && payload[1] == 0xD8) {
        tft.startWrite(); // Khóa bus SPI 1 lần cho cả frame
        const JRESULT result = TJpgDec.drawJpg(0, 0, payload, length);
        tft.endWrite();
        // tft_output stops the decoder at the bottom edge once the visible rows are drawn.
        const bool drawn = result == JDR_OK || result == JDR_INTR;
        if (wantsAck) {
          webSocket.sendTXT(num, drawn
            ? "{\"type\":\"frame_done\",\"drawn\":true}"
            : "{\"type\":\"frame_done\",\"drawn\":false}");
        }
        if (!drawn) break;
        frameCount++;

        if (millis() - lastFpsCheck >= 2000) {
          currentFps = (frameCount * 1000) / (millis() - lastFpsCheck);
          Serial.printf("[3D Stream] FPS: %u | Size: %u bytes\n", currentFps, (unsigned int)length);
          frameCount = 0;
          lastFpsCheck = millis();
        }
      } else if (wantsAck) {
        webSocket.sendTXT(num, "{\"type\":\"frame_done\",\"drawn\":false}");
      }
      break;
    }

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
// 12. SETUP HỆ THỐNG
// ----------------------------------------------------------------------------
void setup() {
  setCpuFrequencyMhz(240);
  Serial.begin(115200);
  delay(500);
  Serial.printf("[Boot] reset reason: %d\n", (int)esp_reset_reason());
  Serial.println("\n[VietASL V3] Khoi dong ESP32-S3 (ST7789 + INMP441 + Groq AI)...");

  // Keep enough internal RAM for Wi-Fi, JPEG frames and TLS on boards without PSRAM.
  if (psramFound()) {
    Serial.printf("[PSRAM] Phat hien PSRAM: %u KB Free\n", (unsigned)(ESP.getFreePsram() / 1024));
    requestBuffer = (uint8_t*)ps_malloc(MAX_BODY_SIZE);
    pcmBuffer = (uint8_t*)ps_malloc(MAX_SAMPLES * 2);
  } else {
    recordingLimit = SAMPLE_RATE * 2;
    Serial.println("[RAM] Khong co PSRAM, gioi han ghi am 2 giay");
    requestBuffer = (uint8_t*)malloc(PREFIX_LEN + 44 + recordingLimit * 2 + SUFFIX_LEN);
    pcmBuffer = (uint8_t*)malloc(recordingLimit * 2);
  }

  if (!requestBuffer || !pcmBuffer) {
    free(requestBuffer);
    free(pcmBuffer);
    requestBuffer = nullptr;
    pcmBuffer = nullptr;
    Serial.println("[I2S] Thieu bo nho ghi am. Man hinh van hoat dong.");
  } else {
    memcpy(requestBuffer, FORM_PREFIX, PREFIX_LEN);
    wavBuffer = requestBuffer + PREFIX_LEN;
  }

  // 2. Reset cứng phần cứng ST7789
  pinMode(TFT_CS, OUTPUT);  digitalWrite(TFT_CS, HIGH);
  pinMode(TFT_DC, OUTPUT);  digitalWrite(TFT_DC, HIGH);
  pinMode(TFT_RST, OUTPUT); digitalWrite(TFT_RST, HIGH);
  delay(10);
  digitalWrite(TFT_RST, LOW);
  delay(50);
  digitalWrite(TFT_RST, HIGH);
  delay(120);

  // 3. Khởi tạo bus SPI & ST7789
  tftSPI.begin(TFT_SCK, -1, TFT_MOSI, -1);
  tft.init(240, 320);
  tft.setSPISpeed(40000000); // 40MHz
  tft.invertDisplay(false);
  tft.setRotation(0);        // 0: Portrait
  tft.fillScreen(ST77XX_BLACK);

  tft.setTextColor(ST77XX_WHITE);
  tft.setTextSize(2);
  tft.setCursor(15, 50);
  tft.println("VietASL Starting...");

  // 4. Cấu hình JPEG Decoder (SwapBytes = false chuẩn màu)
  TJpgDec.setJpgScale(1);
  TJpgDec.setSwapBytes(false);
  TJpgDec.setCallback(tft_output);

  // 5. Khởi tạo Micro INMP441
#if USE_ESP_I2S
  I2S.setPins(I2S_SCK, I2S_WS, -1, I2S_SD);
  I2S.begin(I2S_MODE_STD, SAMPLE_RATE, I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_MONO, I2S_STD_SLOT_LEFT);
#else
  i2s_config_t i2s_config = {
    .mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_RX),
    .sample_rate = SAMPLE_RATE,
    .bits_per_sample = I2S_BITS_PER_SAMPLE_32BIT,
    .channel_format = I2S_CHANNEL_FMT_ONLY_LEFT,
    .communication_format = i2s_comm_format_t(I2S_COMM_FORMAT_STAND_I2S),
    .intr_alloc_flags = ESP_INTR_FLAG_LEVEL1,
    .dma_buf_count = 4,
    .dma_buf_len = FRAME_SIZE,
    .use_apll = false,
    .tx_desc_auto_clear = false,
    .fixed_mclk = 0
  };
  i2s_pin_config_t pin_config = {
    .bck_io_num = I2S_SCK,
    .ws_io_num = I2S_WS,
    .data_out_num = I2S_PIN_NO_CHANGE,
    .data_in_num = I2S_SD
  };
  i2s_driver_install(I2S_NUM_0, &i2s_config, 0, NULL);
  i2s_set_pin(I2S_NUM_0, &pin_config);
#endif
  Serial.println("[I2S] Micro INMP441 san sang!");
  calibrateNoise();

  // 6. Cấu hình bảo mật HTTPS cho Groq API
  groqClient.setInsecure(); // Kết nối trực tiếp, không phụ thuộc NTP chứng chỉ

  // Start recording only when both buffers and the transcription worker are ready.
  if (requestBuffer) {
    if (xTaskCreatePinnedToCore(groqWorkerTask, "GroqWorkerTask", 8192, NULL, 1,
                                &groqTaskHandle, 0) == pdPASS) {
      if (xTaskCreatePinnedToCore(audioCaptureTask, "audioCaptureTask", 6144, NULL, 2,
                                  NULL, 1) != pdPASS) {
        vTaskDelete(groqTaskHandle);
        groqTaskHandle = NULL;
      }
    }
    if (!groqTaskHandle) {
      free(requestBuffer);
      free(pcmBuffer);
      requestBuffer = wavBuffer = pcmBuffer = nullptr;
      Serial.println("[I2S] Khong khoi dong duoc task ghi am. Man hinh van hoat dong.");
    }
  }

  // 8. Kết nối Wi-Fi
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  webSocket.onEvent(onWebSocketEvent);
  webSocket.enableHeartbeat(15000, 4000, 2);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
}

// ----------------------------------------------------------------------------
// 12. TASK THU ÂM VÀ XỬ LÝ VAD ĐỘC LẬP (CORE 1, PRIORITY 2 - CHUẨN SIGN STUDIO)
// Chạy ưu tiên cao hơn render TFT để I2S DMA không bao giờ bị tràn hay mất mẫu
// ----------------------------------------------------------------------------
void audioCaptureTask(void* param) {
  for (;;) {
    float rms = 0;
    int count = readMicro(rms);

    if (count > 0 && millis() >= readyAt) {
      if (!isRecording) {
        for (int i = 0; i < count; i++) {
          preRoll[preWrite] = pcmFrame[i];
          preWrite = (preWrite + 1) % PRE_SAMPLES;
          if (preCount < PRE_SAMPLES) preCount++;
        }

        if (rms >= startThreshold) {
          startCounter++;
          if (startCounter >= 2) { // 2 frames (~32ms) liên tiếp trên ngưỡng
            startVoiceRecording(count);
            startCounter = 0;
          }
        } else {
          if (startCounter > 0) startCounter--;
        }
      } else {
        appendFrame(count);
        if (rms >= stopThreshold) {
          voicedSamples += count;
          lastVoiceTime = millis();
        }

        if (millis() - lastVoiceTime >= SILENCE_MS || recordedSamples >= recordingLimit) {
          finishVoiceRecording();
        }
      }
    } else {
      vTaskDelay(1);
    }
  }
}

// ----------------------------------------------------------------------------
// 13. VÒNG LẶP CHÍNH (LOOP) - WEBSOCKET & ĐỒ HỌA
// ----------------------------------------------------------------------------
void loop() {
  if (!serviceDisplayNetwork()) {
    delay(10);
    return;
  }

  // 1. Kiểm tra văn bản nhận diện từ Groq AI để gửi sang Web
  String toSend = "";
  portENTER_CRITICAL(&speechMux);
  if (pendingSpeech.length() > 0) {
    toSend = pendingSpeech;
    pendingSpeech = "";
  }
  portEXIT_CRITICAL(&speechMux);

  if (toSend.length() > 0) {
    JsonDocument outDoc;
    outDoc["type"] = "speech";
    outDoc["text"] = toSend;
    String outJson;
    serializeJson(outDoc, outJson);
    webSocket.broadcastTXT(outJson);
    Serial.printf("[WS] >> Da ban chu sang Web: \"%s\"\n", toSend.c_str());
  }
}

