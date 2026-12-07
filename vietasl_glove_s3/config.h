#pragma once
#include <stdint.h>
// ESP32-S3-WROOM-1 N16R8 / DevKitC-style headers. See README before wiring.
// F1 thumb, F2 index, F3 middle, F4 ring, F5 little; ADC1 only.
constexpr uint8_t FLEX_PINS[5] = {8, 7, 6, 5, 4};
constexpr uint8_t MPU_SDA = 17, MPU_SCL = 18;
constexpr uint32_t SAMPLE_MS = 10, PREDICT_STEP_MS = 250;
constexpr int WORD_CONFIRMATIONS = 2, SENTENCE_MIN_VOTES = 5;
constexpr int NONE_END_WINDOWS = 10;
constexpr int AUDIO_BCLK=47, AUDIO_LRC=48, AUDIO_DIN=21;
constexpr uint8_t MIC_SCK = 9, MIC_WS = 10, MIC_SD = 46;
