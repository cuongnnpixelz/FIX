#ifdef GLOVE_WEB_TFT
#include <Arduino.h>
#include <WiFi.h>
#include <ArduinoJson.h>
#include <WebSocketsServer.h>
#include <SPI.h>
#include <Adafruit_ST7789.h>
#include <JPEGDecoder.h>
#include <atomic>
#include <esp_heap_caps.h>
#include "tft_link.h"
#include "tft_protocol.h"
#include "tft_runtime.h"

#if __has_include("tft_wifi.local.h")
#include "tft_wifi.local.h"
#endif

namespace WebTft {
namespace {
// ST7789 wiring and frame protocol from Sign Studio's testmic sketch.
constexpr int TFT_CS=40, TFT_RST=42, TFT_DC=41, TFT_MOSI=39, TFT_SCK=38;
constexpr int TFT_WIDTH=320, TFT_HEIGHT=240;

SPIClass tftSPI(FSPI);
Adafruit_ST7789 tft(&tftSPI,TFT_CS,TFT_DC,TFT_RST);
WebSocketsServer webSocket(81);
tftstream::Receiver tftReceiver;
uint16_t* tftStripe = nullptr;
QueueHandle_t tftJobs = nullptr, tftResults = nullptr, tftControls = nullptr;
QueueHandle_t statusQueue = nullptr, gestureQueue = nullptr;
struct StatusText { char text[61]; };
struct GestureMessage { char text[501]; };

TftSettings tftSettings;
bool tftAvailable = false, tftStartPending = false;
uint8_t tftClient = 255;
uint32_t tftPendingSession = 0;
uint16_t tftPendingChunk = tftstream::MAX_CHUNK;
uint32_t tftReceived = 0, tftRendered = 0, tftDropped = 0, tftDecodeErrors = 0;
uint32_t tftStatsAt = 0, tftStatsRendered = 0;
TftResult tftLastResult{};
std::atomic<uint32_t> tftRenderSession{0};

void sendTftError(uint8_t client, uint32_t session, uint32_t frame, const char* reason) {
  JsonDocument doc;
  doc["type"] = "tft_frame_error"; doc["sessionId"] = session;
  doc["frameId"] = frame; doc["error"] = reason;
  String msg; serializeJson(doc, msg); webSocket.sendTXT(client, msg);
}

void sendTftReady(uint8_t client, uint32_t session, bool active) {
  JsonDocument doc;
  doc["type"] = "tft_ready"; doc["protocol"] = tftstream::VERSION;
  doc["sessionId"] = session; doc["active"] = active;
  doc["available"] = tftAvailable;
  doc["width"] = TFT_WIDTH; doc["height"] = TFT_HEIGHT;
  doc["maxChunk"] = active ? tftReceiver.chunkSize : tftstream::MAX_CHUNK;
  doc["maxFrameSize"] = tftstream::MAX_JPEG;
  String msg; serializeJson(doc, msg); webSocket.sendTXT(client, msg);
}

void activateTftSession() {
  if (!tftStartPending || tftReceiver.busy) return;
  tftStartPending = false;
  if (!tftReceiver.start(tftPendingSession, tftPendingChunk)) {
    sendTftError(tftClient, tftPendingSession, 0, "NO_BUFFER"); return;
  }
  tftReceived = tftRendered = tftDropped = tftDecodeErrors = tftStatsRendered = 0;
  tftStatsAt = millis();
  tftRenderSession.store(tftReceiver.session);
  sendTftReady(tftClient, tftReceiver.session, true);
}

void wsEvent(uint8_t num, WStype_t type, uint8_t* payload, size_t length) {
  switch (type) {
    case WStype_CONNECTED:
      sendTftReady(num, 0, false);
      break;
    case WStype_DISCONNECTED:
      if (num == tftClient) {
        tftRenderSession.store(0);
        tftReceiver.stop(); tftStartPending = false; tftClient = 255;
        tftSettings.splash = true;
        if (tftControls) xQueueOverwrite(tftControls, &tftSettings);
      }
      break;
    case WStype_TEXT: {
      JsonDocument doc;
      if (deserializeJson(doc, payload, length)) break;
      const char* type = doc["type"] | "";
      if (strcmp(type, "tft_stream_start") == 0) {
        uint32_t session = doc["sessionId"] | 0U;
        uint16_t chunk = doc["chunkSize"] | 0;
        if (tftClient != 255 && tftClient != num) {
          sendTftError(num, session, 0, "CLIENT_BUSY"); break;
        }
        if (!tftAvailable || !session || (doc["protocol"] | 0) != tftstream::VERSION ||
            (doc["width"] | 0) != TFT_WIDTH || (doc["height"] | 0) != TFT_HEIGHT ||
            chunk < 256 || chunk > tftstream::MAX_CHUNK) {
          sendTftError(num, session, 0, "UNSUPPORTED_CONFIG"); break;
        }
        tftRenderSession.store(0);
        tftReceiver.stop(); // keep render ownership until its result is consumed
        tftClient = num; tftPendingSession = session; tftPendingChunk = chunk;
        tftStartPending = true;
        tftSettings.splash = false; xQueueOverwrite(tftControls, &tftSettings);
        activateTftSession();
      } else if (strcmp(type, "tft_stream_stop") == 0) {
        const uint32_t session = doc["sessionId"] | 0U;
        if (num == tftClient && session == (tftStartPending ? tftPendingSession : tftReceiver.session)) {
          tftRenderSession.store(0);
          tftReceiver.stop(); tftStartPending = false; tftClient = 255;
          tftSettings.splash = true;
          if (tftControls) xQueueOverwrite(tftControls, &tftSettings);
        }
      } else if (tftAvailable && (tftClient == 255 || num == tftClient)) {
        if (strcmp(type, "tft_invert") == 0) tftSettings.invert = doc["invert"] | false;
        else if (strcmp(type, "tft_rotation") == 0) tftSettings.rotation = (doc["rotation"] | 1) & 3;
        else break;
        xQueueOverwrite(tftControls, &tftSettings);
      }
      break;
    }
    case WStype_BIN: {
      if (num != tftClient || !tftReceiver.active) break;
      const auto result = tftReceiver.accept(payload, length, millis());
      if (result == tftstream::Result::Error) {
        tftDropped++;
        sendTftError(num, tftReceiver.session, tftReceiver.errorFrame, tftReceiver.error);
      } else if (result == tftstream::Result::Complete) {
        TftJob job{tftReceiver.session, tftReceiver.frame, tftReceiver.size, num};
        tftReceived++;
        if (xQueueSend(tftJobs, &job, 0) != pdTRUE) {
          tftReceiver.release(); tftDropped++;
          sendTftError(num, job.session, job.frame, "RENDER_BUSY");
        }
      }
      break;
    }
    default: break;
  }
}


void drawTftSplash() {
  tft.fillScreen(0x0821);
  tft.setTextColor(0xFFFF);
  tft.setTextSize(2);
  tft.setCursor(16,20);
  tft.print("SIGN STUDIO 3D");
  tft.setTextSize(1);
  tft.setCursor(16,58);
  if (WiFi.status()==WL_CONNECTED) {
    tft.print("IP ESP32: ");
    tft.print(WiFi.localIP());
    tft.setCursor(16,80);
    tft.print("Tren web: ESP32 > Truyen TFT");
  } else {
    tft.print("Cho Wi-Fi. Kiem tra cau hinh mang.");
  }
}

TftResult renderTftJpeg(const TftJob& job) {
  TftResult result{}; result.job = job;
  const uint32_t started = micros();
  if (tftRenderSession.load() != job.session) return result;
  uint32_t t = micros();
  const uint8_t* jpeg = tftReceiver.data;
  // Reject truncated containers before touching the display.
  const bool hasEoi = job.size >= 4 && ( (jpeg[job.size - 2] == 0xff && jpeg[job.size - 1] == 0xd9) ||
                      (job.size >= 5 && jpeg[job.size - 3] == 0xff && jpeg[job.size - 2] == 0xd9));
  if (job.size < 4 || jpeg[0] != 0xff || jpeg[1] != 0xd8 || !hasEoi ||
      !JpegDec.decodeArray(jpeg, job.size)) {
    JpegDec.abort(); result.renderUs = micros() - started; return result;
  }
  result.decodeUs += micros() - t;
  const int mw = JpegDec.MCUWidth, mh = JpegDec.MCUHeight;
  if (JpegDec.width != TFT_WIDTH || JpegDec.height != TFT_HEIGHT || mw <= 0 || mh <= 0 || mh > 16) {
    JpegDec.abort(); result.renderUs = micros() - started; return result;
  }
  const int columns = JpegDec.MCUSPerRow, rows = JpegDec.MCUSPerCol;
  const int visibleWidth = min(TFT_WIDTH, int(tft.width()));
  const int visibleHeight = min(TFT_HEIGHT, int(tft.height()));
  int blocks = 0;
  t = micros();
  tft.startWrite();
  tft.setAddrWindow(0, 0, visibleWidth, visibleHeight);
  result.spiUs += micros() - t;
  for (;;) {
    if (tftRenderSession.load() != job.session) break;
    t = micros();
    const int ok = JpegDec.read();
    result.decodeUs += micros() - t;
    if (!ok) break;
    const int col = JpegDec.MCUx, row = JpegDec.MCUy;
    if (col != blocks % columns || row != blocks / columns) break;
    const int x = col * mw, y = row * mh;
    const int copyWidth = max(0, min(mw, visibleWidth - x));
    const int copyHeight = max(0, min(mh, visibleHeight - y));
    t = micros();
    // Preserve the decoder's MCU stride, including partial right-edge blocks.
    for (int line = 0; line < copyHeight; line++) {
      if (copyWidth) memcpy(tftStripe + line * visibleWidth + x,
                            JpegDec.pImage + line * mw, copyWidth * sizeof(uint16_t));
    }
    result.copyUs += micros() - t;
    blocks++;
    if (col == columns - 1 && copyHeight) {
      t = micros();
      tft.writePixels(tftStripe, visibleWidth * copyHeight); // blocking; no buffer reuse before return
      result.spiUs += micros() - t;
      taskYIELD();
    }
  }
  t = micros(); tft.endWrite(); result.spiUs += micros() - t;
  JpegDec.abort();
  result.success = blocks == columns * rows;
  result.renderUs = micros() - started;
  result.completedAt = millis();
  return result;
}

void tftRenderTask(void* param) {
  TftSettings settings;
  TftJob job;
  StatusText status;
  for (;;) {
    if (xQueueReceive(tftControls, &settings, 0) == pdTRUE) {
      tft.invertDisplay(settings.invert);
      if (tft.getRotation() != settings.rotation) {
        tft.setRotation(settings.rotation); tft.fillScreen(0x0821);
      }
      if (settings.splash) drawTftSplash();
    }
    if (!tftRenderSession.load() && xQueueReceive(statusQueue,&status,0)==pdTRUE) {
      tft.fillRect(12,116,tft.width()-24,58,0x0821);
      tft.setCursor(16,124);
      tft.setTextSize(2);
      tft.setTextColor(0xFFFF,0x0821);
      tft.print(status.text);
    }
    if (xQueueReceive(tftJobs, &job, pdMS_TO_TICKS(1)) != pdTRUE) continue;
    TftResult result = renderTftJpeg(job);
    // Queue length one; buffer remains borrowed until loop consumes this result.
    xQueueSend(tftResults, &result, portMAX_DELAY);
  }
}

void pollWebSocket() {
  webSocket.loop(); // sole owner of all WebSocket API calls
  TftResult result;
  if (tftResults && xQueueReceive(tftResults, &result, 0) == pdTRUE) {
    const bool current = tftReceiver.active && result.job.session == tftReceiver.session && result.job.client == tftClient;
    tftReceiver.release();
    if (current) {
      tftLastResult = result;
      if (result.success) {
        tftRendered++;
        JsonDocument ack;
        ack["type"] = "tft_frame_ack"; ack["sessionId"] = result.job.session;
        ack["frameId"] = result.job.frame;
        ack["renderMs"] = result.renderUs / 1000.0;
        ack["decodeMs"] = result.decodeUs / 1000.0;
        ack["spiMs"] = result.spiUs / 1000.0;
        String msg; serializeJson(ack, msg); webSocket.sendTXT(tftClient, msg);
      } else {
        tftDecodeErrors++;
        sendTftError(tftClient, result.job.session, result.job.frame, "DECODE_FAILED");
      }
    }
    activateTftSession(); // acknowledge reset only after the old renderer relinquishes ownership
  }
  if (tftReceiver.expire(millis())) {
    tftDropped++;
    sendTftError(tftClient, tftReceiver.session, tftReceiver.errorFrame, tftReceiver.error);
  }
  GestureMessage gesture;
  if (xQueueReceive(gestureQueue,&gesture,0)==pdTRUE && WiFi.status()==WL_CONNECTED) {
    JsonDocument message;
    message["type"]="gesture";
    message["text"]=gesture.text;
    message["lang"]="vi-VN";
    String json;
    serializeJson(message,json);
    webSocket.broadcastTXT(json);
  }
  const uint32_t now = millis();
  if (tftReceiver.active && now - tftStatsAt >= 1000) {
    JsonDocument stats;
    stats["type"] = "tft_stats"; stats["sessionId"] = tftReceiver.session;
    stats["displayFps"] = (tftRendered - tftStatsRendered) * 1000.0 / (now - tftStatsAt);
    stats["received"] = tftReceived; stats["rendered"] = tftRendered;
    stats["dropped"] = tftDropped; stats["decodeErrors"] = tftDecodeErrors;
    stats["decodeMs"] = tftLastResult.decodeUs / 1000.0;
    stats["spiMs"] = tftLastResult.spiUs / 1000.0;
    stats["copyMs"] = tftLastResult.copyUs / 1000.0;
    stats["renderMs"] = tftLastResult.renderUs / 1000.0;
    stats["freeHeap"] = ESP.getFreeHeap(); stats["freePsram"] = ESP.getFreePsram();
    String msg; serializeJson(stats, msg); webSocket.sendTXT(tftClient, msg);
    Serial.println(msg);
    tftStatsAt = now; tftStatsRendered = tftRendered;
  }
  delay(1);
}

void webSocketTask(void*) {
  webSocket.begin();
  webSocket.onEvent(wsEvent);
  bool connected = false;
  for (;;) {
    const bool online = WiFi.status()==WL_CONNECTED;
    if (online != connected) {
      connected = online;
      if (online) Serial.printf("IP ESP32 TFT: %s\n",WiFi.localIP().toString().c_str());
      TftSettings view = tftSettings;
      view.splash = !tftRenderSession.load();
      xQueueOverwrite(tftControls,&view);
    }
    pollWebSocket();
  }
}
} // namespace

bool begin() {
  tftSPI.begin(TFT_SCK,-1,TFT_MOSI,-1);
  tft.init(240,320);
  tft.setRotation(1);
  tft.invertDisplay(false);
  tft.setSPISpeed(40000000);
  drawTftSplash();

  tftReceiver.data = static_cast<uint8_t*>(ps_malloc(tftstream::MAX_JPEG));
  tftStripe = static_cast<uint16_t*>(heap_caps_malloc(TFT_WIDTH*16*sizeof(uint16_t),
                                                    MALLOC_CAP_INTERNAL|MALLOC_CAP_8BIT));
  tftJobs = xQueueCreate(1,sizeof(TftJob));
  tftResults = xQueueCreate(1,sizeof(TftResult));
  tftControls = xQueueCreate(1,sizeof(TftSettings));
  statusQueue = xQueueCreate(1,sizeof(StatusText));
  gestureQueue = xQueueCreate(1,sizeof(GestureMessage));
  tftAvailable = tftReceiver.data && tftStripe && tftJobs && tftResults && tftControls &&
                 statusQueue && gestureQueue;
  if (!tftAvailable) {
    Serial.println("LOI TFT: khong du bo nho.");
    return false;
  }
  if (xTaskCreatePinnedToCore(tftRenderTask,"tftRender",6144,nullptr,1,nullptr,1)!=pdPASS) {
    Serial.println("LOI TFT: khong tao duoc task ve.");
    tftAvailable = false;
    return false;
  }

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
#ifdef TFT_WIFI_SSID
  WiFi.begin(TFT_WIFI_SSID,TFT_WIFI_PASS);
#else
  WiFi.begin(); // Reuse credentials already stored in ESP32 Wi-Fi NVS.
#endif
  if (xTaskCreatePinnedToCore(webSocketTask,"tftSocket",6144,nullptr,1,nullptr,0)!=pdPASS) {
    Serial.println("LOI TFT: khong tao duoc task WebSocket.");
    return false;
  }
  return true;
}

void showStatus(const char* text) {
  if (!tftAvailable) return;
  StatusText status{};
  snprintf(status.text,sizeof(status.text),"%s",text);
  xQueueOverwrite(statusQueue,&status);
}

void sendGesture(const std::string& text) {
  if (!tftAvailable || WiFi.status()!=WL_CONNECTED || text.empty()) return;
  GestureMessage gesture{};
  if (text.size() >= sizeof(gesture.text)) {
    Serial.println("CAU QUA DAI DE GUI WEB.");
    return;
  }
  memcpy(gesture.text,text.data(),text.size());
  xQueueOverwrite(gestureQueue,&gesture);
}
} // namespace WebTft
#endif
