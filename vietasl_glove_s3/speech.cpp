#include <Arduino.h>
#include "driver/i2s.h"
#include "config.h"
#include "speech.h"
#include "tihon.h"
#include <algorithm>
#include <atomic>
namespace Speech {
static std::atomic<int> gainPercent{DEFAULT_VOLUME_PERCENT};
constexpr uint32_t UtteranceBudgetMs = 120000;
constexpr int OUTPUT_RATE = 48000;
constexpr size_t BLOCK_FRAMES = 256;
static_assert(OUTPUT_RATE == 2 * TiHon::SAMPLE_RATE, "Playback resampler requires a 2x ratio");

bool setVolume(int percent) {
  if (percent < 10 || percent > 100) return false;
  gainPercent = percent;
  return true;
}
void progress(const char* stage,int step) {
  static uint32_t last=0;static const char* previous=nullptr;
  if(previous!=stage || millis()-last>=750){Serial.printf("DANG TAO GIONG: %s %d\n",stage,step);previous=stage;last=millis();}
  delay(1);
}

bool beginAudio() {
  i2s_config_t cfg{};
  cfg.mode=(i2s_mode_t)(I2S_MODE_MASTER|I2S_MODE_TX);cfg.sample_rate=OUTPUT_RATE;
  cfg.bits_per_sample=I2S_BITS_PER_SAMPLE_16BIT;cfg.channel_format=I2S_CHANNEL_FMT_RIGHT_LEFT;
  cfg.communication_format=I2S_COMM_FORMAT_STAND_I2S;
  cfg.dma_buf_count=8;cfg.dma_buf_len=BLOCK_FRAMES;cfg.use_apll=false;cfg.tx_desc_auto_clear=true;
  esp_err_t err=i2s_driver_install(I2S_NUM_0,&cfg,0,nullptr);
  if(err!=ESP_OK){Serial.printf("LOI I2S install: %d\n",err);return false;}
  i2s_pin_config_t pins{};
  pins.mck_io_num=I2S_PIN_NO_CHANGE;
  pins.bck_io_num=AUDIO_BCLK;pins.ws_io_num=AUDIO_LRC;pins.data_out_num=AUDIO_DIN;pins.data_in_num=I2S_PIN_NO_CHANGE;
  err=i2s_set_pin(I2S_NUM_0,&pins);
  if(err!=ESP_OK){Serial.printf("LOI I2S pins: %d\n",err);i2s_driver_uninstall(I2S_NUM_0);return false;}
  i2s_zero_dma_buffer(I2S_NUM_0);return true;
}

bool writeFrames(const int16_t* pcm,size_t bytes) {
  size_t pos=0;
  while(pos<bytes){size_t done=0;esp_err_t err=i2s_write(I2S_NUM_0,(const uint8_t*)pcm+pos,bytes-pos,&done,pdMS_TO_TICKS(2000));
    if(err!=ESP_OK || !done){Serial.printf("LOI I2S write: %d\n",err);return false;}pos+=done;}
  return true;
}
// Two-pole Butterworth high-pass at 225 Hz for the 24 kHz speech output.
// Match the original peak when possible, with at most 25% makeup gain.
static float shapeForSmallSpeaker(TiHon::Floats& audio) {
  constexpr float b0 = 0.95920315f;
  constexpr float b1 = -2.f * b0;
  constexpr float a1 = -1.91674122f;
  constexpr float a2 = 0.92007138f;
  float state1 = 0.f, state2 = 0.f;
  float originalPeak = 0.f, filteredPeak = 0.f;
  for (float& sample : audio) {
    originalPeak = fmaxf(originalPeak, fabsf(sample));
    const float filtered = b0 * sample + state1;
    state1 = b1 * sample - a1 * filtered + state2;
    state2 = b0 * sample - a2 * filtered;
    sample = filtered;
    filteredPeak = fmaxf(filteredPeak, fabsf(filtered));
  }
  if (filteredPeak == 0.f) return 1.f;
  return fminf(1.25f, fminf(originalPeak, 0.90f) / filteredPeak);
}

static TiHon::Floats resample48k(const TiHon::Floats& source) {
  // Original samples are the even phase. Windowed sinc fills the odd phase.
  constexpr float taps[] = {0.6265481763f, -0.1838220161f, 0.0849361269f, -0.0403416098f,
                            0.0175787207f, -0.0064579991f, 0.0017078792f, -0.0001492781f};
  TiHon::Floats result(source.size()*2);
  const int length = static_cast<int>(source.size());
  for (int i=0; i<length; ++i) {
    result[2*i] = source[i];
    float interpolated = 0.f;
    for (int j=0; j<8; ++j) {
      const int left = std::max(0,i-j);
      const int right = std::min(length-1,i+1+j);
      interpolated += taps[j]*(source[left]+source[right]);
    }
    result[2*i+1] = interpolated;
  }
  return result;
}

static float blockGain(const TiHon::Floats& audio,size_t start,float desiredGain) {
  // Leave headroom at VIN=3.3 V with MAX98357A's usual floating GAIN (9 dB).
  constexpr float peakCeiling = 0.62f;
  const size_t end = std::min(start+BLOCK_FRAMES,audio.size());
  float peak = 0.f;
  for (size_t i=start; i<end; ++i) peak = fmaxf(peak,fabsf(audio[i]));
  return peak*desiredGain > peakCeiling ? peakCeiling/peak : desiredGain;
}

bool play(TiHon::Floats& audio, uint32_t started) {
  const int volume = gainPercent.load();
  const float desiredGain = 1.15f * shapeForSmallSpeaker(audio) * (volume / 100.f);
  const TiHon::Floats samples = resample48k(audio);
  int16_t block[BLOCK_FRAMES*2];
  Serial.printf("PHAT AM: %d%% | I2S %u Hz.\n",volume,unsigned(OUTPUT_RATE));
  float limit = blockGain(samples,0,desiredGain);
  float startGain = limit;
  for (size_t pos=0; pos<samples.size(); pos+=BLOCK_FRAMES) {
    if (millis() - started >= UtteranceBudgetMs) return false;
    const size_t n = std::min(BLOCK_FRAMES,samples.size()-pos);
    const float nextLimit = blockGain(samples,pos+BLOCK_FRAMES,desiredGain);
    // Both endpoints are safe for this block. Prepare for the next peak and
    // release slowly so one loud transient doesn't turn down the whole phrase.
    const float endGain = std::min(std::min(limit,nextLimit),startGain+0.06f*desiredGain);
    for (size_t j=0; j<n; ++j) {
      const float fraction = float(j+1)/float(n);
      const float gain = startGain + (endGain-startGain)*fraction;
      const int16_t sample = static_cast<int16_t>(lrintf(samples[pos+j]*gain*32767.f));
      block[2*j] = block[2*j+1] = sample;
    }
    if (!writeFrames(block,n*4)) return false;
    startGain = endGain;
    limit = nextLimit;
    delay(1);
  }
  memset(block,0,sizeof(block));for(int j=0;j<10;++j)if(!writeFrames(block,sizeof(block)))return false;
  delay(70);return true;
}

bool begin() { return ESP.getFreePsram()>=5*1024*1024 && beginAudio(); }
static bool sayChunk(const std::string& text, uint32_t started) {
  TiHon::Ids ids; TiHon::Floats head,audio; std::vector<int> durations; std::string error;
  if (!TiHon::tokenize(text,ids,error) ||
      !TiHon::acoustic(ids.data(),ids.size()/7,head,durations,error,progress) ||
      millis() - started >= UtteranceBudgetMs ||
      !TiHon::synthesize(head,audio,error,progress) || millis() - started >= UtteranceBudgetMs) {
    Serial.println(error.c_str()); return false;
  }
  return play(audio, started);
}
bool say(const std::string& text) {
  // Vocabulary and prompts use space-separated Vietnamese syllables.
  // Break long results before exceeding the acoustic model's frame limit.
  size_t start=0;
  const uint32_t started = millis();
  while(start<text.size()){
    size_t end=start;
    for(int syllable=0;syllable<10;++syllable){
      end=text.find(' ',end);
      if(end==std::string::npos){end=text.size();break;}
      ++end;
    }
    if (millis() - started >= UtteranceBudgetMs || !sayChunk(text.substr(start,end-start), started)) {
      i2s_zero_dma_buffer(I2S_NUM_0);
      return false;
    }
    start=end;
  }
  return true;
}
}
