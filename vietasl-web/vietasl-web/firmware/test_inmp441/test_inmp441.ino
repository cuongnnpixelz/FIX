/**
 * ============================================================================
 * TEST MICRO I2S INMP441 ĐA NĂNG - TỰ ĐỘNG CHẨN ĐOÁN LỖI PHẦN CỨNG
 * Tham chiếu chuẩn từ Sign Studio (cuongnnpixelz/sign-studio)
 * ============================================================================
 * SƠ ĐỒ ĐẤU DÂY MICRO INMP441 -> ESP32-S3:
 * ----------------------------------------------------------------------------
 *   INMP441 Pin       ESP32-S3 Pin     Mô tả chức năng
 *   -----------       ------------     ---------------
 *   VDD         --->  3.3V             Nguồn 3.3V (TUYỆT ĐỐI KHÔNG CẮM 5V)
 *   GND         --->  GND              Nối đất
 *   L/R         --->  GND              Kênh Trái (Nếu cắm 3.3V hoặc hở sẽ thành Kênh Phải)
 *   SCK (BCLK)  --->  GPIO 5           Xung nhịp I2S Serial Clock
 *   WS  (LRC)   --->  GPIO 6           Xung nhịp chọn kênh Word Select
 *   SD  (DOUT)  --->  GPIO 7           Dữ liệu âm thanh Serial Data
 * ============================================================================
 * TÍNH NĂNG ĐẶC BIỆT CỦA CODE NÀY:
 *   1. Quét đồng thời cả Kênh TRÁI và Kênh PHẢI để phát hiện:
 *      - Nếu chân L/R bị hở hoặc cắm nhầm 3.3V -> Cảnh báo ngay lập tức!
 *      - Nếu dây VDD, GND, SCK, WS, SD bị lỏng/đứt -> Cảnh báo ngay lập tức!
 *   2. Khử hoàn toàn trôi DC (DC Offset Subtraction) theo chuẩn Sign Studio:
 *      RMS = sqrt(sumSq/N - mean*mean) giúp đo chính xác tiếng thì thầm.
 *   3. Vẽ biểu đồ âm lượng ASCII VU Meter sống động trên Serial Monitor (115200).
 * ============================================================================
 */

#include <Arduino.h>

#if __has_include(<ESP_I2S.h>)
  #include <ESP_I2S.h>
  #define USE_ESP_I2S 1
  I2SClass I2S;
#else
  #include <driver/i2s.h>
  #define USE_ESP_I2S 0
#endif

#define I2S_SCK     5
#define I2S_WS      6
#define I2S_SD      7

#define SAMPLE_RATE 16000
#define SAMPLES_PER_CHANNEL 128
#define TOTAL_SAMPLES (SAMPLES_PER_CHANNEL * 2) // Stereo: Left + Right interleaved

int32_t rawBuffer[TOTAL_SAMPLES];

unsigned long lastPrintTime = 0;
uint32_t zeroCount = 0;

void setup() {
  setCpuFrequencyMhz(240);
  Serial.begin(115200);
  delay(1200);

  Serial.println("\n==================================================================");
  Serial.println("  KIỂM TRA & CHẨN ĐOÁN LỖI MICRO INMP441 (CHUẨN SIGN-STUDIO)      ");
  Serial.println("==================================================================");
  Serial.println(" Chân SCK (BCLK) : GPIO 5");
  Serial.println(" Chân WS  (LRC)  : GPIO 6");
  Serial.println(" Chân SD  (DOUT) : GPIO 7");
  Serial.println(" Chân L/R        : Nối GND (Kênh Trái)");
  Serial.println(" Chân VDD        : Nối 3.3V");
  Serial.println("------------------------------------------------------------------");

#if USE_ESP_I2S
  Serial.println("[Driver] Sử dụng ESP_I2S.h (ESP32 Core 3.x)");
  I2S.setPins(I2S_SCK, I2S_WS, -1, I2S_SD);
  // Khởi động ở chế độ Stereo để bắt cả 2 kênh Trái/Phải
  if (!I2S.begin(I2S_MODE_STD, SAMPLE_RATE, I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_STEREO, I2S_STD_SLOT_BOTH)) {
    Serial.println("[LỖI] Không thể khởi động I2S! Kiểm tra board package.");
    while (true) delay(1000);
  }
#else
  Serial.println("[Driver] Sử dụng driver/i2s.h (ESP32 Core 2.x)");
  i2s_config_t i2s_config = {
    .mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_RX),
    .sample_rate = SAMPLE_RATE,
    .bits_per_sample = I2S_BITS_PER_SAMPLE_32BIT,
    .channel_format = I2S_CHANNEL_FMT_RIGHT_LEFT, // Stereo
    .communication_format = i2s_comm_format_t(I2S_COMM_FORMAT_STAND_I2S),
    .intr_alloc_flags = ESP_INTR_FLAG_LEVEL1,
    .dma_buf_count = 4,
    .dma_buf_len = SAMPLES_PER_CHANNEL,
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

  Serial.println("[OK] I2S đã sẵn sàng! Đang đọc tín hiệu đồng thời cả 2 kênh...\n");
  Serial.println("Hãy nói vào mic, vỗ tay hoặc đếm '1, 2, 3':\n");
}

void loop() {
  size_t bytesRead = 0;

#if USE_ESP_I2S
  bytesRead = I2S.readBytes((char*)rawBuffer, sizeof(rawBuffer));
#else
  i2s_read(I2S_NUM_0, rawBuffer, sizeof(rawBuffer), &bytesRead, portMAX_DELAY);
#endif

  if (bytesRead == 0) {
    Serial.println("[CẢNH BÁO] Không đọc được byte nào từ I2S! Kiểm tra dây SCK(5) và WS(6).");
    delay(200);
    return;
  }

  int totalSamples = bytesRead / sizeof(int32_t);
  int pairs = totalSamples / 2;

  double sumL = 0, sumSqL = 0;
  double sumR = 0, sumSqR = 0;
  int16_t minL = 32767, maxL = -32768;
  int16_t minR = 32767, maxR = -32768;
  int nonZeroL = 0, nonZeroR = 0;

  for (int i = 0; i < pairs; i++) {
    // Kênh Trái (Left)
    int32_t valL = rawBuffer[i * 2] >> 14;
    valL = constrain(valL, -32768L, 32767L);
    int16_t sL = (int16_t)valL;
    if (sL != 0) nonZeroL++;
    if (sL < minL) minL = sL;
    if (sL > maxL) maxL = sL;
    sumL += sL;
    sumSqL += (double)sL * sL;

    // Kênh Phải (Right)
    int32_t valR = rawBuffer[i * 2 + 1] >> 14;
    valR = constrain(valR, -32768L, 32767L);
    int16_t sR = (int16_t)valR;
    if (sR != 0) nonZeroR++;
    if (sR < minR) minR = sR;
    if (sR > maxR) maxR = sR;
    sumR += sR;
    sumSqR += (double)sR * sR;
  }

  // Khử trôi DC theo chuẩn Sign Studio: RMS = sqrt(sumSq/N - mean^2)
  double meanL = sumL / pairs;
  float rmsL = sqrt(fmax(0.0, (sumSqL / pairs) - (meanL * meanL)));
  int16_t peakL = maxL - minL;

  double meanR = sumR / pairs;
  float rmsR = sqrt(fmax(0.0, (sumSqR / pairs) - (meanR * meanR)));
  int16_t peakR = maxR - minR;

  if (nonZeroL == 0 && nonZeroR == 0) {
    zeroCount++;
  } else {
    zeroCount = 0;
  }

  // Cập nhật lên Serial Monitor mỗi 70ms
  if (millis() - lastPrintTime >= 70) {
    lastPrintTime = millis();

    // 1. Chẩn đoán đứt dây hoàn toàn
    if (zeroCount > 15) {
      Serial.println("❌ [LỖI KẾT NỐI] Cả 2 kênh đều toàn số 0! -> Kiểm tra: Dây VDD (3.3V), GND, SD (7).");
      return;
    }

    // 2. Chẩn đoán nhầm kênh do chân L/R
    if (rmsL < 3.0f && rmsR > 15.0f) {
      // Âm thanh đang lọt vào kênh Phải thay vì kênh Trái
      Serial.printf("⚠️ [CẢNH BÁO CHÂN L/R] Âm thanh vào Kênh PHẢI (RMS: %5.1f)! -> Chân L/R đang bị hở hoặc cắm nhầm vào 3.3V! HÃY CẮM L/R VÀO GND!\n", rmsR);
      return;
    }

    // 3. Kênh Trái chuẩn (L/R nối GND)
    float activeRms = rmsL;
    int16_t activePeak = peakL;

    // Tạo thanh VU Meter ASCII (25 vạch)
    int meterLen = (int)(activeRms / 8.0f);
    if (meterLen > 25) meterLen = 25;

    char meter[26];
    for (int j = 0; j < 25; j++) {
      meter[j] = (j < meterLen) ? '#' : '-';
    }
    meter[25] = '\0';

    const char* status = "[Yên tĩnh]";
    if (activeRms > 100.0f || activePeak > 4000) {
      status = "🔥 [VỖ TAY / ÂM THANH TO!]";
    } else if (activeRms > 35.0f || activePeak > 1200) {
      status = "🎙️ [PHÁT HIỆN GIỌNG NÓI]";
    } else if (activeRms > 15.0f) {
      status = "🔉 [Tiếng thì thầm / gõ nhẹ]";
    }

    Serial.printf("[%s] RMS: %5.1f | Peak-Peak: %5d | %s\n",
                  meter, activeRms, activePeak, status);
  }
}
