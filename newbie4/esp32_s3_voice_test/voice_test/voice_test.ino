// ESP32-S3 N16R8: offline Vietnamese speech only; no glove/model/network.
// MAX98357A BCLK=17, LRC=18, DIN=21, VIN=3.3V, common GND.
#include <Arduino.h>
#include "driver/i2s.h"
#include "FileSystems.h"
#include "espeak.h"

#if !defined(CONFIG_IDF_TARGET_ESP32S3)
#error Select ESP32S3 Dev Module / N16R8
#endif

constexpr int BCLK=17, LRC=18, DIN=21;
const char* TEST_TEXT = u8"Xin chào. Tôi cần sự giúp đỡ của bạn , tôi bận quá bạn làm việc này giúp tôi được ko.";

// eSpeak generates mono PCM16. Duplicate every sample to L/R so MAX98357A
// works with its default channel selection. Keep an odd byte across writes.
class SpeakerOutput : public Print {
 public:
  using Print::write;
  bool started=false;
  bool failed=false;
  int gain=50; // 0..100%, digital attenuation; start at half amplitude.
  int pending=-1;
  uint32_t pcmBytes=0;
  int peak=0;
  bool begin(int sampleRate) {
    i2s_config_t cfg{};
    cfg.mode=(i2s_mode_t)(I2S_MODE_MASTER|I2S_MODE_TX);
    cfg.sample_rate=sampleRate;
    cfg.bits_per_sample=I2S_BITS_PER_SAMPLE_16BIT;
    cfg.channel_format=I2S_CHANNEL_FMT_RIGHT_LEFT;
    cfg.communication_format=I2S_COMM_FORMAT_STAND_I2S;
    cfg.intr_alloc_flags=0; cfg.dma_buf_count=8;cfg.dma_buf_len=128;
    cfg.use_apll=false;cfg.tx_desc_auto_clear=true;cfg.fixed_mclk=0;
    esp_err_t err=i2s_driver_install(I2S_NUM_0,&cfg,0,nullptr);
    if (err!=ESP_OK) { Serial.printf("LOI I2S install: %d\n",err);return false; }
    i2s_pin_config_t pins{};
    pins.bck_io_num=BCLK;pins.ws_io_num=LRC;pins.data_out_num=DIN;
    pins.data_in_num=I2S_PIN_NO_CHANGE;
    err=i2s_set_pin(I2S_NUM_0,&pins);
    if (err!=ESP_OK) { i2s_driver_uninstall(I2S_NUM_0);Serial.printf("LOI I2S pin: %d\n",err);return false; }
    i2s_zero_dma_buffer(I2S_NUM_0); started=true;return true;
  }
  size_t write(uint8_t b) override { return write(&b,1); }
  size_t write(const uint8_t* bytes,size_t len) override {
    if (!started || failed) return 0;
    int16_t stereo[256*2]; size_t consumed=0;
    while (consumed<len) {
      size_t frames=0;
      while (consumed<len && frames<256) {
        if (pending<0) { pending=bytes[consumed++];continue; }
        int16_t value=(int16_t)((uint16_t)pending | ((uint16_t)bytes[consumed++]<<8));
        pending=-1;
        value=(int16_t)((int32_t)value*gain/100);
        peak=max(peak,abs((int)value));
        stereo[2*frames]=stereo[2*frames+1]=value;++frames;
      }
      if (frames && !send(stereo,frames*4)) { failed=true;return 0; }
      delay(1); // service idle/watchdog while synchronous speech is playing.
    }
    pcmBytes+=len;
    return len;
  }
  bool send(const void* data,size_t bytes) {
    size_t offset=0;
    while (offset<bytes) {
      size_t written=0;
      esp_err_t result=i2s_write(I2S_NUM_0,(const uint8_t*)data+offset,bytes-offset,&written,pdMS_TO_TICKS(2000));
      if (result!=ESP_OK || !written) { Serial.printf("LOI I2S write: %d\n",result);return false; }
      offset+=written;
    }
    return true;
  }
  bool finish(int sampleRate) {
    if (pending>=0) { Serial.println("LOI: PCM le byte.");pending=-1;return false; }
    // Push enough silence to drain all queued DMA blocks before returning.
    int16_t silence[256*2]{};
    for (int i=0;i<10;++i) if (!send(silence,sizeof(silence))) return false;
    delay((8*128*1000)/sampleRate+20);
    return !failed;
  }
} speaker;

ESpeak speech(speaker);
bool ready=false,automatic=true;
uint32_t nextSpeech=0;
int sampleRate=22050;

void speakTest() {
  if (!ready) return;
  speaker.failed=false;speaker.pending=-1;speaker.pcmBytes=0;speaker.peak=0;
  Serial.println("DANG DOC: Xin chao. Toi cam on ban.");
  uint32_t started=millis();
  bool good=speech.say(TEST_TEXT);
  good=speaker.finish(sampleRate) && good && speaker.pcmBytes>0 && speaker.peak>0;
  Serial.printf("%s | %.2f giay | PCM=%u byte peak=%d | heap=%u PSRAM_free=%u\n",good?"DOC XONG":"DOC LOI",(millis()-started)/1000.0,speaker.pcmBytes,speaker.peak,ESP.getFreeHeap(),ESP.getFreePsram());
  nextSpeech=millis()+12000;
}

void setup() {
  Serial.begin(115200);delay(2000);
  Serial.println("\nTEST ESPEAK NG TIENG VIET - ESP32-S3 N16R8 - OFFLINE");
  Serial.printf("Flash=%u PSRAM=%u Heap=%u\n",ESP.getFlashChipSize(),ESP.getPsramSize(),ESP.getFreeHeap());
  if (ESP.getPsramSize()==0) {
    Serial.println("DUNG: khong thay PSRAM. Chon dung S3 N16R8 va OPI PSRAM, roi nap lai.");return;
  }
  // English is retained as an initialization fallback inside eSpeak; Vietnamese
  // must still load successfully or this test stops instead of speaking English.
  speech.add("/mem/data/vi_dict",espeak_ng_data_vi_dict,espeak_ng_data_vi_dict_len);
  speech.add("/mem/data/lang/vi",espeak_ng_data_lang_aav_vi,espeak_ng_data_lang_aav_vi_len);
  speech.setUsePSRAM(true);
  if (!speech.begin(30)) { Serial.println("DUNG: eSpeak khoi tao that bai. Kiem tra OPI PSRAM / heap.");return; }
  if (!speech.setVoice("vi")) { Serial.println("DUNG: khong nap duoc giong Viet vi.");return; }
  speech.setFlags(espeakCHARS_UTF8);
  speech.setRate(150);speech.setVolume(100);speech.setPitch(50);
  audio_info info=speech.audioInfo();
  Serial.printf("GIONG vi: %d Hz, %d kenh, %d bit\n",info.sample_rate,info.channels,info.bits_per_sample);
  if (info.channels!=1 || info.bits_per_sample!=16 || info.sample_rate<8000) {
    Serial.println("DUNG: dinh dang PCM khong dung.");return;
  }
  sampleRate=info.sample_rate;
  if (!speaker.begin(sampleRate)) return;
  ready=true;nextSpeech=millis()+3000;
  Serial.println("SAN SANG: tu doc sau 3s, lap lai sau moi 12s nghi.");
  Serial.println("Gui 1/Enter: doc lai | A: bat/tat tu lap | + / -: am luong (10..100%).");
}

void loop() {
  bool manual=false;
  while (Serial.available()) {
    char c=Serial.read();
    if (c=='1' || c=='\r' || c=='\n') manual=true;
    if (c=='a' || c=='A') { automatic=!automatic;Serial.printf("TU LAP: %s\n",automatic?"BAT":"TAT");nextSpeech=millis()+3000; }
    if (c=='+') { speaker.gain=min(100,speaker.gain+10);Serial.printf("Am luong: %d%%\n",speaker.gain); }
    if (c=='-') { speaker.gain=max(10,speaker.gain-10);Serial.printf("Am luong: %d%%\n",speaker.gain); }
  }
  if (ready && (manual || (automatic && int32_t(millis()-nextSpeech)>=0))) speakTest();
  delay(10);
}
