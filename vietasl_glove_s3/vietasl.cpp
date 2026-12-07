/**
 * ============================================================================
 * VietASL — Firmware ESP32-S3 V3: Tích Hợp Groq Whisper AI Cho Micro INMP441
 * ============================================================================
 * Tác giả: VietASL Project & Antigravity AI
 * Phần cứng:
 *   - Vi điều khiển: ESP32-S3 (Dual-core 240MHz)
 *   - Màn hình: TFT LCD ST7789 (240 x 320 Dọc Portrait, SPI 40MHz)
 *   - Micro: INMP441 (I2S1: SCK 9, WS 10, SD 46, L/R nối GND)
 * 
 * Tính năng đột phá:
 *   1. Nói trực tiếp vào Micro INMP441 -> Tự động phát hiện giọng nói (VAD)
 *   2. Gửi bản ghi âm lên Groq Whisper AI (whisper-large-v3-turbo) cực nhanh (~0.2s)
 *   3. Trả về chữ tiếng Việt -> Bắn sang Web -> Avatar 3D tự động múa ký hiệu!
 *   4. Nhận JPEG từ trình duyệt và hiển thị trên ST7789.
 * ============================================================================
 */

#include <Arduino.h>
#include <atomic>
#include <WiFi.h>
#include <esp_system.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <WebSocketsServer.h>
#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ST7789.h>
#include <JPEGDecoder.h>
#include <ArduinoJson.h>
#include <driver/i2s.h>
#include "combined.h"
#include "dialog.h"
#include <U8g2_for_Adafruit_GFX.h>
namespace Dialog { Session session; }
using Dialog::session;
using Dialog::Phase;
#include "config.h"

#if __has_include("device.local.h")
#include "device.local.h"
#else
#include "device.example.h"
#endif

namespace VietAsl {
namespace {

#define WS_PORT 81

// ----------------------------------------------------------------------------
// 2. ĐỊNH NGHĨA CHÂN MÀN HÌNH ST7789
// ----------------------------------------------------------------------------
#define TFT_CS   42
#define TFT_RST  41
#define TFT_DC   40
#define TFT_MOSI 39
#define TFT_SCK  38

#define TFT_WIDTH  240
#define TFT_HEIGHT 320

SPIClass tftSPI(FSPI);
Adafruit_ST7789 tft(&tftSPI, TFT_CS, TFT_DC, TFT_RST);

// ----------------------------------------------------------------------------
// 3. ĐỊNH NGHĨA MICRO INMP441 & VAD (VOICE ACTIVITY DETECTION)
// ----------------------------------------------------------------------------
constexpr i2s_port_t MIC_PORT = I2S_NUM_1;

#define SAMPLE_RATE     16000
#define FRAME_SIZE      256
constexpr uint32_t SILENCE_MS = 1500;
constexpr uint32_t MIC_NO_DATA_MS = 1000;
#define MIN_VOICE_MS    150    // Tối thiểu 150ms có tiếng nói (nhận diện được cả từ ngắn: Chào, Có, Tên...)
#define PRE_ROLL_MS     250    // Lưu 250ms trước khi nói để không mất âm đầu
#define MIN_VOICE_PEAK  800    // Biên độ đỉnh tối thiểu

constexpr size_t MAX_SAMPLES = SAMPLE_RATE * Dialog::RecordMs / 1000;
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

size_t recordedSamples = 0;
uint32_t voicedSamples = 0;
bool isRecording = false;
unsigned startCounter = 0, startSamples = 0;
size_t lastVoiceSample = 0;
unsigned long readyAt = 0;
QueueHandle_t micEvents = nullptr;
uint32_t clippedSamples = 0, shortReads = 0, overruns = 0;

struct Transcript {
  uint32_t turn;
  char text[1024];
};
QueueHandle_t transcriptQueue = nullptr;

// ----------------------------------------------------------------------------
// 4. GROQ WHISPER MULTIPART FORM
// ----------------------------------------------------------------------------
const char BOUNDARY[] = "esp32s3speechboundary";
const char FORM_PREFIX[] =
  "--esp32s3speechboundary\r\n"
  "Content-Disposition: form-data; name=\"model\"\r\n\r\n"
  "whisper-large-v3-turbo\r\n"
  "--esp32s3speechboundary\r\n"
  "Content-Disposition: form-data; name=\"temperature\"\r\n\r\n"
  "0.0\r\n"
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
enum class GroqWork { Idle, Preparing, Ready };
std::atomic<GroqWork> groqWork{GroqWork::Idle};
size_t groqBodySize = 0;
uint32_t groqTurn = 0;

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
// 6. JPEG -> RGB565 -> TFT. Assemble one MCU row for each SPI write.
// ----------------------------------------------------------------------------
uint16_t* avatarPixels = nullptr;
bool avatarPixelsValid = false;

void writeAvatarStripe(uint16_t* stripe, int y, int width, int rows,
                       uint16_t* previous, bool compare, uint32_t& spiUs) {
  int left = 0, right = width;
  const size_t stripeBytes = size_t(width) * rows * sizeof(uint16_t);
  if (compare) {
    if (memcmp(previous, stripe, stripeBytes) == 0) return;
    left = width;
    right = 0;
    for (int row = 0; row < rows; ++row) {
      const uint16_t* src = stripe + row * width;
      const uint16_t* old = previous + row * width;
      int x = 0;
      while (x < left && src[x] == old[x]) ++x;
      left = x;
      x = width;
      while (x > right && src[x - 1] == old[x - 1]) --x;
      right = x;
      if (!left && right == width) break;
    }
  }
  if (previous) memcpy(previous, stripe, stripeBytes);
  const int span = right - left;
  if (span != width) {
    for (int row = 0; row < rows; ++row)
      memmove(stripe + row * span, stripe + row * width + left, span * sizeof(uint16_t));
  }
  const uint32_t start = micros();
  tft.startWrite();
  tft.setAddrWindow(left, y, span, rows);
  tft.writePixels(stripe, span * rows);
  tft.endWrite();
  spiUs += micros() - start;
}

bool drawFrame(const uint8_t* data, size_t length, uint32_t& spiUs) {
  static uint16_t stripe[TFT_WIDTH * 16];
  if (length < 4 || data[0] != 0xff || data[1] != 0xd8 ||
      data[length - 2] != 0xff || data[length - 1] != 0xd9 ||
      !JpegDec.decodeArray(data, length)) {
    JpegDec.abort();
    return false;
  }
  const int blockWidth = JpegDec.MCUWidth;
  const int blockHeight = JpegDec.MCUHeight;
  if (JpegDec.width <= 0 || JpegDec.height <= 0 ||
      blockWidth <= 0 || blockHeight <= 0 || blockHeight > 16) {
    JpegDec.abort();
    return false;
  }
  const int width = min(int(JpegDec.width), int(tft.width()));
  const int height = min(int(JpegDec.height), int(tft.height()));
  const bool cache = avatarPixels && width == TFT_WIDTH && height == TFT_HEIGHT;
  const bool compare = cache && avatarPixelsValid;
  avatarPixelsValid = false;
  const int visibleColumns = (width + blockWidth - 1) / blockWidth;
  int drawnRows = 0;
  while (JpegDec.read()) {
    const int x = JpegDec.MCUx * blockWidth;
    const int y = JpegDec.MCUy * blockHeight;
    if (y >= height) break;
    if (x >= width) continue;
    const int columns = min(blockWidth, width - x);
    const int rows = min(blockHeight, height - y);
    for (int row = 0; row < rows; ++row) {
      memcpy(stripe + row * width + x,
             JpegDec.pImage + row * blockWidth, columns * sizeof(uint16_t));
    }
    if (JpegDec.MCUx + 1 == visibleColumns) {
      writeAvatarStripe(stripe, y, width, rows, cache ? avatarPixels + y * width : nullptr,
                        compare, spiUs);
      drawnRows += rows;
    }
  }
  JpegDec.abort();
  avatarPixelsValid = cache && drawnRows == height;
  return drawnRows == height;
}

// ----------------------------------------------------------------------------
// 7. GIAO DIỆN CHỜ (STANDBY SCREEN)
// ----------------------------------------------------------------------------
U8G2_FOR_ADAFRUIT_GFX letters;
GFXcanvas1 titleCanvas(108, 18);
U8G2_FOR_ADAFRUIT_GFX titleLetters;
bool refreshPage = true;
uint32_t bootId = 0, deviceSequence = 0, lastDeviceState = 0;
const char* wifiHint = "Đang kết nối";
int wifiCode = 0;

const char* phaseName(Phase phase) {
  switch (phase) {
    case Phase::Ready: return "ready";
    case Phase::Signing: return "signing";
    case Phase::Speaking: return "speaking";
    case Phase::Browser: return "browser";
    case Phase::Board: return "board";
    case Phase::Processing: return "processing";
    case Phase::Avatar: return "avatar";
    default: return "warmup";
  }
}

void sendTurn(const Dialog::View& state, uint32_t request = 0) {
  if (connectedClientNum == 255) return;
  JsonDocument doc;
  doc["live"]=state.liveAvatar;
  if (request) doc["request"]=request;
  doc["type"]="turn"; doc["phase"]=phaseName(state.phase); doc["id"]=state.turn;
  doc["retry"]=state.phase==Phase::Ready && state.retry;
  String msg; serializeJson(doc,msg); webSocket.sendTXT(connectedClientNum,msg);
}

void sendDeviceState(bool force = false) {
  const uint32_t now = millis();
  if (connectedClientNum == 255 || (!force && now - lastDeviceState < 200)) return;
  lastDeviceState = now;
  const auto state = session.view(now);
  const char* micStates[] = {"idle", "waiting", "recording", "transcribing", "final"};
  const char* speakerStates[] = {"idle", "speaking", "cooldown"};
  JsonDocument doc;
  doc["type"] = "device_state";
  doc["bootId"] = bootId;
  doc["seq"] = ++deviceSequence;
  doc["glove"] = state.glove == Phase::Signing ? "recognizing" : state.glove == Phase::Warmup ? "warmup" : "idle";
  doc["gloveId"] = state.gloveId;
  doc["speaker"] = speakerStates[static_cast<unsigned>(state.speaker)];
  doc["speakerId"] = state.speakerId;
  doc["mic"] = micStates[static_cast<unsigned>(state.mic)];
  doc["micId"] = state.micId;
  doc["display"] = state.displayId == 0 ? "glove" : state.phase == Phase::Avatar ? "playing" : "mirror";
  doc["displayId"] = state.displayId;
  doc["holdId"] = state.holdId;
  doc["ttsQueued"] = state.queued;
  doc["ttsDropped"] = state.dropped;
  String message;
  serializeJson(doc, message);
  webSocket.sendTXT(connectedClientNum, message);
}

// Presentation time only. Both inputs can claim a new turn while a result is visible.
constexpr uint16_t background = 0x0884, panel = 0x1147, muted = 0xAE39;
constexpr uint16_t mint = 0x6F18, lavender = 0xC51F, amber = 0xFE4C;

void label(int x, int baseline, const char* value, uint16_t color) {
  letters.setForegroundColor(color);
  letters.drawUTF8(x,baseline,value);
}

// Fit on a glyph boundary, including when the network name contains accented letters.
std::string fitLine(std::string value, int width, bool more=false) {
  if (!more && letters.getUTF8Width(value.c_str())<=width) return value;
  while (!value.empty() && letters.getUTF8Width((value+"...").c_str())>width) {
    size_t start=value.size()-1;
    while (start && (static_cast<unsigned char>(value[start])&0xc0)==0x80) --start;
    value.resize(start);
  }
  return value+"...";
}

void largeLine(const std::string& line, int top) {
  if (!titleCanvas.getBuffer() || letters.getUTF8Width(line.c_str())>108) {
    label(12,top+22,fitLine(line,216).c_str(),ST77XX_WHITE);
    return;
  }
  titleCanvas.fillScreen(0);
  titleLetters.drawUTF8(0,14,line.c_str());
  for (int y=0;y<18;++y) {
    for (int x=0;x<108;) {
      if (!titleCanvas.getPixel(x,y)) { ++x; continue; }
      const int start=x++;
      while (x<108 && titleCanvas.getPixel(x,y)) ++x;
      tft.fillRect(12+2*start,top+2*y,2*(x-start),2,ST77XX_WHITE);
    }
  }
}

void titleLine(const char* text) {
  const std::string title(text);
  if (letters.getUTF8Width(text)<=108) { largeLine(title,70); return; }
  size_t split=title.rfind(' ');
  while (split!=std::string::npos && letters.getUTF8Width(title.substr(0,split).c_str())>108) {
    split=title.rfind(' ',split-1);
  }
  if (split!=std::string::npos && letters.getUTF8Width(title.c_str()+split+1)<=108) {
    largeLine(title.substr(0,split),57);
    largeLine(title.substr(split+1),88);
  } else label(12,99,fitLine(title,216).c_str(),ST77XX_WHITE);
}

void drawLastSentence(const std::string& text, bool current) {
  tft.fillRoundRect(8,162,224,88,8,panel);
  label(18,181,current ? "Câu vừa nhận" : "Câu gần nhất",mint);
  if (text.empty()) { label(18,210,"Chưa có câu",muted); return; }
  std::string line;
  int baseline=202;
  for (size_t pos=0;pos<text.size();) {
    const size_t end=text.find(' ',pos);
    const auto word=text.substr(pos,end-pos);
    const auto next=line.empty() ? word : line+" "+word;
    if (!line.empty() && letters.getUTF8Width(next.c_str())>204) {
      label(18,baseline,fitLine(line,204,baseline==240).c_str(),ST77XX_WHITE);
      if (baseline==240) return;
      baseline+=19;
      line=word;
    } else line=next;
    if (end==std::string::npos) break;
    pos=end+1;
  }
  label(18,baseline,fitLine(line,204).c_str(),ST77XX_WHITE);
}

void progressBar(unsigned rest) {
  const unsigned width=216*min(rest,unsigned(NONE_END_WINDOWS))/NONE_END_WINDOWS;
  if (width) tft.fillRect(12,150,width,5,mint);
  if (width<216) tft.fillRect(12+width,150,216-width,5,panel);
}

void renderDialog() {
  using Dialog::Completion;
  static Dialog::View previous;
  static String oldFooter;
  static Completion previousResult=Completion::None;
  static uint32_t lastCheck=0;
  const uint32_t now=millis();
  if (!refreshPage && now-lastCheck<80) return;
  lastCheck=now;
  const auto state=session.view(now);
  const bool online=WiFi.status()==WL_CONNECTED;
  String footer=online ? String("IP ")+WiFi.localIP().toString() : String(wifiHint);
  if (!online && wifiCode>0) footer+=" ("+String(wifiCode)+")";
  Completion result=state.completed;
  if (state.phase!=Phase::Ready || now-state.completedAt>=Dialog::GloveResultMs) result=Completion::None;

  const bool changed=refreshPage || state.liveAvatar!=previous.liveAvatar || state.phase!=previous.phase || state.turn!=previous.turn ||
                     state.prompt!=previous.prompt || state.last!=previous.last || state.retry!=previous.retry ||
                     result!=previousResult || footer!=oldFooter;
  if (!changed) {
    if (state.phase==Phase::Signing && state.rest!=previous.rest) progressBar(state.rest);
    previous.rest=state.rest;
    return;
  }
  previous=state; previousResult=result; oldFooter=footer; refreshPage=false;
  sendTurn(state);
  if (state.liveAvatar) return;
  avatarPixelsValid = false;
  const bool replying=Dialog::reply(state.phase);
  const uint16_t accent=state.phase==Phase::Warmup ? amber : replying ? lavender : mint;
  const char* title=state.prompt;
  const char* hint="";
  switch (state.phase) {
    case Phase::Ready:
      title=result==Completion::Glove ? "Đã đọc xong" : "Mời làm ký hiệu";
      hint=result!=Completion::None ? "Có thể bắt đầu lượt mới" : state.retry ? "Chưa nghe rõ · Nói lại" : state.prompt;
      break;
    case Phase::Signing: title="Đang nhận ký hiệu"; hint="Nghỉ tay để kết thúc"; break;
    case Phase::Speaking: title="Găng đang đọc"; break;
    case Phase::Browser: title="Đang nghe"; hint="Nói vào micro trình duyệt"; break;
    case Phase::Board: title="Đang nghe"; hint="Nói vào micro trên găng"; break;
    case Phase::Processing: title="Đang dịch câu"; break;
    default: break;
  }
  tft.fillScreen(background);
  label(12,23,"VietASL",ST77XX_WHITE);
  const bool web=connectedClientNum!=255;
  const char* connection=web ? "Web đã kết nối" : "Web chưa kết nối";
  int left=228-letters.getUTF8Width(connection);
  tft.fillCircle(left-9,18,3,web ? mint : muted);
  label(left,23,connection,web ? mint : muted);
  tft.drawFastHLine(12,33,216,panel);
  label(12,53,replying ? "LƯỢT TRẢ LỜI" : "GĂNG TAY",accent);
  titleLine(title);
  label(12,142,hint,muted);
  if (state.phase==Phase::Signing) progressBar(state.rest);
  drawLastSentence(state.last,state.phase==Phase::Speaking || result==Completion::Glove);
  label(12,278,fitLine(std::string("Wi-Fi  ")+WIFI_SSID,216).c_str(),muted);
  label(12,303,fitLine(footer.c_str(),216).c_str(),ST77XX_WHITE);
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

    if (groqWork.load() != GroqWork::Ready) continue;

    Transcript message{};
    message.turn=groqTurn;
    if (!session.transcribing(message.turn, millis())) {
      groqWork.store(GroqWork::Idle);
      continue;
    }
    const char* url = "https://api.groq.com/openai/v1/audio/transcriptions";
    unsigned long t0 = millis();

    Serial.println("\n[Groq AI] Dang gui ban ghi am len Groq Whisper...");

    if (!groqHttp.begin(groqClient, url)) {
      Serial.println("[Groq AI] Khong the mo HTTPS.");
      xQueueOverwrite(transcriptQueue,&message);
      groqWork.store(GroqWork::Idle);
      continue;
    }
    groqHttp.setConnectTimeout(8000);
    groqHttp.setTimeout(8000);
    groqHttp.setReuse(false);

    groqHttp.addHeader("Authorization", String("Bearer ") + GROQ_API_KEY);
    groqHttp.addHeader("Content-Type", String("multipart/form-data; boundary=") + BOUNDARY);
    int status = groqHttp.POST(requestBuffer, groqBodySize);
    String response = status == 200 ? groqHttp.getString() : String();
    unsigned long duration = millis() - t0;

    Serial.printf("[Groq AI] Phản hồi trong %lu ms | HTTP: %d\n", duration, status);
    Serial.printf("[MEM] heap_free=%u heap_min=%u PSRAM_free=%u groq_stack_free=%u\n",
                  unsigned(ESP.getFreeHeap()), unsigned(ESP.getMinFreeHeap()), unsigned(ESP.getFreePsram()),
                  unsigned(uxTaskGetStackHighWaterMark(nullptr)));

    if (status == 200) {
      JsonDocument doc;
      if (!deserializeJson(doc, response)) {
        String transcript = doc["text"] | "";
        transcript.trim();
        if (transcript.length() > 0) {
          Serial.printf("\n>>> [KẾT QUẢ AI]: \"%s\"\n\n", transcript.c_str());


          if (transcript.length() < sizeof(message.text)) {
            transcript.toCharArray(message.text, sizeof(message.text));

          } else {
            Serial.println("[Groq AI] Van ban vuot gioi han gui sang web.");
          }
        }
      }
    } else {
      Serial.printf("[Groq AI] Loi API/ket noi: %d\n", status);
    }

    xQueueOverwrite(transcriptQueue,&message);
    groqHttp.end();
    groqWork.store(GroqWork::Idle);
  }
}

// ----------------------------------------------------------------------------
// 10. THU ÂM VÀ XỬ LÝ VAD
// ----------------------------------------------------------------------------
int readMicro(float &rms) {
  size_t bytesRead = 0;
  const auto status = i2s_read(MIC_PORT, rawSamples, sizeof(rawSamples), &bytesRead, pdMS_TO_TICKS(100));
  if (status != ESP_OK || bytesRead != sizeof(rawSamples)) ++shortReads;
  i2s_event_t event;
  while (micEvents && xQueueReceive(micEvents, &event, 0) == pdPASS) {
    if (event.type == I2S_EVENT_RX_Q_OVF || event.type == I2S_EVENT_DMA_ERROR) ++overruns;
  }

  if (bytesRead < sizeof(int32_t)) {
    rms = 0;
    return 0;
  }

  int count = bytesRead / sizeof(int32_t);
  double sum = 0;
  double sumSq = 0;

  for (int i = 0; i < count; i++) {
    int32_t s32 = rawSamples[i] >> 14;
    if (s32 > 32767) { s32 = 32767; ++clippedSamples; }
    else if (s32 < -32768) { s32 = -32768; ++clippedSamples; }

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

int getAudioMaxPeak() {
  if (recordedSamples == 0) return 0;
  int maxVal = 0;
  for (size_t i = 0; i < recordedSamples; i++) {
    size_t off = i * 2;
    int16_t s = (int16_t)(pcmBuffer[off] | (pcmBuffer[off + 1] << 8));
    int absS = abs(int(s));
    if (absS > maxVal) maxVal = absS;
  }
  return maxVal;
}

void normalizeAudio(int maxVal) {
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
    if (count > 0 && !Glove::speakerActive()) {
      if (rms < 0.01f) zeroRounds++;
      sumRms += rms;
      rounds++;
    }
    delay(5);
  }

  if (zeroRounds > (rounds * 0.8)) {
    Serial.println("\n[CANH BAO PHAN CUNG] Tin hieu mic toan so 0!");
    Serial.println("  -> Kiem tra chan L/R da noi chat vao GND chua?");
    Serial.printf("  -> Kiem tra VDD 3.3V, SD GPIO%u, SCK GPIO%u, WS GPIO%u.\n", MIC_SD, MIC_SCK, MIC_WS);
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
  if (recordedSamples < MAX_SAMPLES) {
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

void startVoiceRecording() {
  Serial.println("\n>>> [VAD] PHAT HIEN GIONG NOI! DANG THU AM...");
  isRecording = true;
  recordedSamples = 0;
  voicedSamples = startSamples;
  copyPreRoll();
  lastVoiceSample = recordedSamples;
}

void finishVoiceRecording(uint32_t turn) {
  isRecording = false;
  uint32_t totalDuration = (recordedSamples * 1000UL) / SAMPLE_RATE;
  uint32_t voiceDuration = (voicedSamples * 1000UL) / SAMPLE_RATE;
  int peak = getAudioMaxPeak();

  Serial.printf("[VAD] Ket thuc: Tong %lu ms | Tieng noi: %lu ms | Peak: %d\n",
                (unsigned long)totalDuration, (unsigned long)voiceDuration, peak);

  Serial.printf("[PCM] clipped=%lu short_reads=%lu dma_overruns=%lu stack_free=%u\n",
                (unsigned long)clippedSamples, (unsigned long)shortReads, (unsigned long)overruns,
                unsigned(uxTaskGetStackHighWaterMark(nullptr)));
  if (voiceDuration >= MIN_VOICE_MS && peak >= MIN_VOICE_PEAK) {
    auto expected = GroqWork::Idle;
    if (WiFi.status() == WL_CONNECTED && groqTaskHandle && groqWork.compare_exchange_strong(expected, GroqWork::Preparing)) {
      if (session.advance(turn,Phase::Board,Phase::Processing,millis())) {
        groqTurn=turn;
        normalizeAudio(peak);
        uint32_t dataBytes = recordedSamples * 2;
        makeWavHeader(dataBytes);
        size_t wavSize = 44 + dataBytes;
        memcpy(wavBuffer + wavSize, FORM_SUFFIX, SUFFIX_LEN);
        groqBodySize = PREFIX_LEN + wavSize + SUFFIX_LEN;
        // Only one job owns the WAV buffer, including while HTTPS drains after a disconnect.
        groqWork.store(GroqWork::Ready);
        Serial.println("[Groq AI] Bat dau gui audio len Groq Whisper...");
        xTaskNotifyGive(groqTaskHandle);
      } else {
        groqWork.store(GroqWork::Idle);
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

  if(session.boardMic()==turn) session.end(turn,true);
  preCount = 0;
  preWrite = 0;
  startCounter = startSamples = 0;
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
        session.disconnect();
        refreshPage=true;
      }
      break;

    case WStype_CONNECTED: {
      IPAddress ip = webSocket.remoteIP(num);
      Serial.printf("[WS] Dien thoai ket noi thanh cong tu: %s\n", ip.toString().c_str());
      if (connectedClientNum!=255 && connectedClientNum!=num) {
        webSocket.disconnect(num); break;
      }
      connectedClientNum = num;
      refreshPage=true;
      char ready[256];
      snprintf(ready, sizeof(ready), "{\"type\":\"display_ready\",\"dialog\":true,\"boardMic\":%s,\"maxFrameBytes\":%u,\"protocolVersion\":2,\"bootId\":%lu,\"capabilities\":{\"deviceState\":true,\"speakerHold\":true}}",
               transcriptQueue ? "true" : "false", (unsigned)WEBSOCKETS_MAX_DATA_SIZE, (unsigned long)bootId);
      webSocket.sendTXT(num, ready);
      sendTurn(session.view(millis()));
      sendDeviceState(true);
      break;
    }

    case WStype_TEXT: {
      if(num!=connectedClientNum || length>512) break;
      JsonDocument cmd;
      if(deserializeJson(cmd,payload,length)) break;
      const String action=cmd["type"] | "";
      uint32_t id=cmd["id"] | 0u;
      if(action=="reply_start") {
        const String source=cmd["source"] | "";
        const Phase initial=source=="board" ? Phase::Board : source=="browser" ? Phase::Browser : Phase::Processing;
        const bool available=source=="board" ? transcriptQueue && WiFi.status()==WL_CONNECTED && groqWork.load()==GroqWork::Idle : source=="browser" || source=="text";
        const uint32_t request=cmd["request"] | 0u;
        if (available && session.start(initial, millis(), (cmd["protocolVersion"] | 1) < 2)) {
          sendTurn(session.view(millis()),request);
          break;
        }
        JsonDocument denied;
        denied["type"]="reply_denied";
        denied["request"]=request;
        String message;
        serializeJson(denied,message);
        webSocket.sendTXT(num,message);
      } else if (action == "speaker_hold" || action == "speaker_release") {
        if ((cmd["bootId"] | 0u) != bootId || !id) break;
        if (action == "speaker_hold") {
          const bool granted = session.holdSpeaker(id, millis());
          JsonDocument ack;
          ack["type"] = "speaker_hold_ack";
          ack["bootId"] = bootId;
          ack["id"] = id;
          ack["granted"] = granted;
          ack["leaseMs"] = granted ? Dialog::SpeakerHoldMs : 0;
          String message;
          serializeJson(ack, message);
          webSocket.sendTXT(num, message);
        } else session.releaseSpeaker(id);
        sendDeviceState(true);
        break;
      } else if(action=="reply_processing") {
        session.advance(id,Phase::Browser,Phase::Processing,millis());
      } else if(action=="reply_play") {
        session.advance(id,Phase::Processing,Phase::Avatar,millis());
      } else if(action=="reply_end") {
        session.end(id,cmd["retry"] | false,(cmd["completed"] | false) && (cmd["live"] | false));
      }
      sendTurn(session.view(millis()));
      break;
    }
    case WStype_BIN: {
      const bool wantsAck = length >= 4 && memcmp(payload, "ACK1", 4) == 0;
      if (wantsAck) {
        payload += 4;
        length -= 4;
      }
      if(num!=connectedClientNum || !session.streamsAvatar()) {
        if(wantsAck) webSocket.sendTXT(num,R"({"type":"frame_done","drawn":false})");
        break;
      }
      // Giải mã JPEG và ghi LCD trước khi gửi ACK.
      if (length > 100 && payload[0] == 0xFF && payload[1] == 0xD8) {
        uint32_t spiUs = 0;
        const uint32_t start = micros();
        const bool drawn = drawFrame(payload, length, spiUs);
        const uint32_t prepUs = micros() - start - spiUs;
        if (wantsAck) {
          char ack[100];
          snprintf(ack, sizeof(ack), R"({"type":"frame_done","drawn":%s,"prepUs":%u,"spiUs":%u})",
                   drawn ? "true" : "false", (unsigned)prepUs, (unsigned)spiUs);
          webSocket.sendTXT(num, ack);
        }
        if (!drawn) break;
        session.frameDrawn(millis());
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

// Wi-Fi events run on another task. Only the display loop draws on the TFT.
constexpr int waitingForIp = -1;
constexpr int stationFailed = -2;
std::atomic<int> wifiState{0};  // Positive values are Wi-Fi disconnect reason codes.

void beginWifiConnection() {
  if (!WiFi.mode(WIFI_STA)) {
    wifiState.store(stationFailed);
    Serial.printf("[Wi-Fi] Khong bat duoc STA. Heap lon nhat: %u bytes\n",
                  (unsigned)ESP.getMaxAllocHeap());
    return;
  }
  const wl_status_t status = WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.printf("[Wi-Fi] Ket noi '%s', status=%d\n", WIFI_SSID, int(status));
}

void showWifiProgress(int state) {
  const char* message = "Đang kết nối...";
  if (state == waitingForIp) message = "Đã vào Wi-Fi, chờ IP";
  else if (state == stationFailed) message = "Lỗi khởi tạo Wi-Fi";
  else if (state == WIFI_REASON_NO_AP_FOUND) message = "Không tìm thấy mạng";
  else if (state == WIFI_REASON_AUTH_FAIL ||
           state == WIFI_REASON_4WAY_HANDSHAKE_TIMEOUT ||
           state == WIFI_REASON_HANDSHAKE_TIMEOUT) message = "Kiểm tra mật khẩu";
  else if (state > 0) message = "Mất kết nối Wi-Fi";
  wifiHint=message;
  wifiCode=state;

}

// Start the listener when Wi-Fi gets an IP, including after an outage.
bool serviceDisplayNetwork() {
  static bool listening = false;
  static uint32_t lastRetry = millis();
  static int lastShown = 0;
  if (WiFi.status() != WL_CONNECTED) {
    if (listening) {
      session.disconnect();
      connectedClientNum=255;
      refreshPage=true;
      webSocket.close();
      listening = false;
      Serial.println("[Wi-Fi] Mat ket noi, dang thu lai");
    }
    const int state = wifiState.load();
    if (state != lastShown) {
      showWifiProgress(state);
      lastShown = state;
    }
    // Give DHCP time to finish once the station has associated with the AP.
    if (millis() - lastRetry >= (state == waitingForIp ? 60000u : 15000u)) {
      lastRetry = millis();
      if (state == waitingForIp) WiFi.reconnect();
      else beginWifiConnection();
    }
    return false;
  }

  if (!listening) {
    webSocket.begin();
    listening = true;
    Serial.println("[Wi-Fi] Dia chi IP: " + WiFi.localIP().toString());
    refreshPage=true;
    lastShown = -3;
  }
  lastRetry = millis();
  webSocket.loop();
  return true;
}

// ----------------------------------------------------------------------------
// 12. SETUP HỆ THỐNG
// ----------------------------------------------------------------------------
void beginDisplay() {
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
  if (psramFound())
    avatarPixels = static_cast<uint16_t*>(ps_malloc(TFT_WIDTH * TFT_HEIGHT * sizeof(uint16_t)));
}

bool beginMicrophone() {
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
    .mck_io_num = I2S_PIN_NO_CHANGE,
    .bck_io_num = MIC_SCK,
    .ws_io_num = MIC_WS,
    .data_out_num = I2S_PIN_NO_CHANGE,
    .data_in_num = MIC_SD
  };
  esp_err_t result = i2s_driver_install(MIC_PORT, &i2s_config, 16, &micEvents);
  if (result != ESP_OK) {
    Serial.printf("[INMP441] Khong khoi tao duoc I2S RX: %d\n", result);
    return false;
  }
  result = i2s_set_pin(MIC_PORT, &pin_config);
  if (result != ESP_OK) {
    Serial.printf("[INMP441] Loi cau hinh GPIO: %d\n", result);
    i2s_driver_uninstall(MIC_PORT);
    return false;
  }
  Serial.println("[I2S] Micro INMP441 san sang!");
  calibrateNoise();
  readyAt = millis();
  return true;
}

void startTranscription() {
  if (!GROQ_API_KEY[0]) {
    Serial.println("[INMP441] Chua co Groq API key. Co the dung micro trinh duyet.");
    return;
  }

  requestBuffer = static_cast<uint8_t*>(ps_malloc(MAX_BODY_SIZE));
  transcriptQueue = xQueueCreate(1, sizeof(Transcript));
  if (requestBuffer && transcriptQueue && beginMicrophone()) {
    memcpy(requestBuffer, FORM_PREFIX, PREFIX_LEN);
    wavBuffer = requestBuffer + PREFIX_LEN;
    // Capture writes directly into the multipart WAV payload. The HTTP worker owns it
    // from publication until groqWork returns to Idle.
    pcmBuffer = wavBuffer + 44;
    groqClient.setHandshakeTimeout(8);

    if (GROQ_ROOT_CA[0]) {
      configTime(0, 0, "pool.ntp.org");
      groqClient.setCACert(GROQ_ROOT_CA);
    } else {
      groqClient.setInsecure();  // Preserve the original local demo configuration.
    }
    if (xTaskCreatePinnedToCore(groqWorkerTask, "groq", 8192, nullptr, 1,
                                &groqTaskHandle, 0) == pdPASS) {
      if (xTaskCreatePinnedToCore(audioCaptureTask, "mic", 6144, nullptr, 2,
                                  nullptr, 1) == pdPASS) {
        Serial.printf("[INMP441] multipart=%u PSRAM_free=%u heap_free=%u\n",
                      unsigned(MAX_BODY_SIZE), unsigned(ESP.getFreePsram()), unsigned(ESP.getFreeHeap()));
        return;
      }
      vTaskDelete(groqTaskHandle);
      groqTaskHandle = nullptr;
    }
    i2s_driver_uninstall(MIC_PORT);
  }
  if (transcriptQueue) vQueueDelete(transcriptQueue);
  transcriptQueue = nullptr;
  free(requestBuffer);
  requestBuffer = wavBuffer = pcmBuffer = nullptr;
  Serial.println("[INMP441] Khong khoi dong duoc. TFT va micro trinh duyet van dung duoc.");
}

// ----------------------------------------------------------------------------
// 12. TASK THU ÂM VÀ XỬ LÝ VAD ĐỘC LẬP (CORE 1, PRIORITY 2 - CHUẨN SIGN STUDIO)
// Drain I2S DMA independently of the TFT loop and detect gaps while recording.
// ----------------------------------------------------------------------------
void audioCaptureTask(void* param) {
  for (;;) {
    const uint32_t mic = session.boardMic();
    static uint32_t previousMic = 0, lastFrameAt = 0;
    if (mic != previousMic) {
      previousMic = mic;
      lastFrameAt = millis();
      isRecording = false;
      recordedSamples = voicedSamples = 0;
      preCount = preWrite = 0;
      startCounter = startSamples = 0;
      clippedSamples = shortReads = overruns = 0;
    }
    float rms = 0;
    const uint32_t beforeOverruns = overruns;
    int count = readMicro(rms);
    if (!mic || session.boardMic() != mic) {
      if (!count) vTaskDelay(1);
      continue;
    }
    if (count > 0) lastFrameAt = millis();
    if (millis() - lastFrameAt >= MIC_NO_DATA_MS || (overruns != beforeOverruns && isRecording)) {
      Serial.printf("[PCM] RX gap, id=%lu short_reads=%lu dma_overruns=%lu\n",
                    (unsigned long)mic, (unsigned long)shortReads, (unsigned long)overruns);
      session.end(mic, true);
      continue;
    }
    if (count > 0 && int32_t(millis() - readyAt) >= 0) {
      if (!isRecording) {
        if (overruns != beforeOverruns) { preCount = preWrite = 0; startCounter = startSamples = 0; }
        for (int i = 0; i < count; i++) {
          preRoll[preWrite] = pcmFrame[i];
          preWrite = (preWrite + 1) % PRE_SAMPLES;
          if (preCount < PRE_SAMPLES) preCount++;
        }

        if (rms >= startThreshold) {
          startCounter++;
          startSamples += count;
          if (startCounter >= 2) { // 2 frames (~32ms) liên tiếp trên ngưỡng
            if (session.beginRecording(mic, millis())) startVoiceRecording();
            startCounter = startSamples = 0;
          }
        } else {
          startCounter = startSamples = 0;
        }
      } else {
        appendFrame(count);
        if (rms >= stopThreshold) {
          voicedSamples += count;
          lastVoiceSample = recordedSamples;
        }

        if (recordedSamples - lastVoiceSample >= SAMPLE_RATE * SILENCE_MS / 1000 || recordedSamples >= MAX_SAMPLES) {
          finishVoiceRecording(mic);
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
}  // namespace

void begin() {
  bootId = esp_random();
  if (!bootId) bootId = 1;
  Serial.printf("[VietASL] protocol=2 boot=%lu\n", (unsigned long)bootId);
  beginDisplay();
  letters.begin(tft);
  letters.setFont(u8g2_font_unifont_t_vietnamese2);
  letters.setFontMode(1);
  titleLetters.begin(titleCanvas);
  titleLetters.setFont(u8g2_font_unifont_t_vietnamese2);
  titleLetters.setFontMode(1); titleLetters.setForegroundColor(1);
  renderDialog();
  WiFi.setAutoReconnect(true);
  webSocket.onEvent(onWebSocketEvent);
  webSocket.enableHeartbeat(15000, 4000, 2);
  if (!WIFI_SSID[0]) {
    wifiHint="Chưa đặt tên Wi-Fi";
    refreshPage=true;
    Serial.println("[Wi-Fi] Chua co SSID trong device.local.h.");
    return;
  }
  showWifiProgress(0);
  WiFi.onEvent([](arduino_event_id_t event, arduino_event_info_t info) {
    if (event == ARDUINO_EVENT_WIFI_STA_DISCONNECTED) {
      const int reason = info.wifi_sta_disconnected.reason;
      wifiState.store(reason);
      Serial.printf("[Wi-Fi] Mat ket noi '%s', reason=%d\n", WIFI_SSID, reason);
    } else if (event == ARDUINO_EVENT_WIFI_STA_CONNECTED ||
               event == ARDUINO_EVENT_WIFI_STA_LOST_IP) {
      wifiState.store(waitingForIp);
      Serial.println("[Wi-Fi] Dang cho dia chi IP tu DHCP");
    } else if (event == ARDUINO_EVENT_WIFI_STA_GOT_IP) {
      wifiState.store(0);
      Serial.println("[Wi-Fi] IP cua ESP32: " + WiFi.localIP().toString());
    }
  });
  beginWifiConnection();
  startTranscription();
}

void poll() {
  const bool online=WIFI_SSID[0] && serviceDisplayNetwork();
  const auto expired = session.expire(millis());
  if (expired != Dialog::Expiry::None) Serial.printf("[DIALOG] Timeout %u\n", unsigned(expired));
  renderDialog();
  sendDeviceState();
  if (!online) return;
  Transcript received;
  if (transcriptQueue && xQueueReceive(transcriptQueue, &received, 0) == pdPASS) {
    if (!session.acceptTranscript(received.turn, millis())) return;
    const auto current=session.view(millis());
    if(!received.text[0]) { session.end(current.turn,true); return; }
    sendTurn(current);
    JsonDocument outDoc;
    outDoc["id"]=received.turn;
    outDoc["bootId"]=bootId;
    outDoc["type"] = "speech";
    outDoc["text"] = received.text;
    String outJson;
    serializeJson(outDoc, outJson);
    if(connectedClientNum!=255) webSocket.sendTXT(connectedClientNum,outJson);
    Serial.printf("[WS] >> Da gui chu sang web: \"%s\"\n", received.text);
  }
}
}  // namespace VietAsl
