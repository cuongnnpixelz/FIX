// Standalone Ngoc Huyen / TiHon-TTS FP32 CPU port for ESP32-S3 N16R8.
// Enter Vietnamese UTF-8 text in Serial Monitor (115200, Newline).
// No Python, Internet, prerecorded sentence or eSpeak voice at runtime.
#include <Arduino.h>
#include "driver/i2s.h"
#include "tihon.h"

#if !defined(CONFIG_IDF_TARGET_ESP32S3)
#error Select ESP32S3 Dev Module, N16R8
#endif

constexpr int BCLK=17,LRC=18,DIN=21;
int gainPercent=50;
bool ready=false;
std::string input,lastText=u8"Xin chào. Tôi cảm ơn bạn.";
bool discardLine=false;
bool previousWasCr=false;
uint32_t lastInputAt=0;

void progress(const char* stage,int step) {
  static uint32_t last=0;static const char* previous=nullptr;
  if(previous!=stage || millis()-last>=750){Serial.printf("DANG TAO GIONG: %s %d\n",stage,step);previous=stage;last=millis();}
  delay(1);
}

bool beginAudio() {
  i2s_config_t cfg{};
  cfg.mode=(i2s_mode_t)(I2S_MODE_MASTER|I2S_MODE_TX);cfg.sample_rate=24000;
  cfg.bits_per_sample=I2S_BITS_PER_SAMPLE_16BIT;cfg.channel_format=I2S_CHANNEL_FMT_RIGHT_LEFT;
  cfg.communication_format=I2S_COMM_FORMAT_STAND_I2S;
  cfg.dma_buf_count=8;cfg.dma_buf_len=128;cfg.use_apll=false;cfg.tx_desc_auto_clear=true;
  esp_err_t err=i2s_driver_install(I2S_NUM_0,&cfg,0,nullptr);
  if(err!=ESP_OK){Serial.printf("LOI I2S install: %d\n",err);return false;}
  i2s_pin_config_t pins{};pins.bck_io_num=BCLK;pins.ws_io_num=LRC;pins.data_out_num=DIN;pins.data_in_num=I2S_PIN_NO_CHANGE;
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
bool play(const TiHon::Floats& audio) {
  int16_t block[256*2];
  for(size_t pos=0;pos<audio.size();pos+=256) {
    size_t n=std::min(size_t(256),audio.size()-pos);
    for(size_t j=0;j<n;++j){float v=audio[pos+j]*(gainPercent/100.f);int16_t sample=(int16_t)lrintf(fminf(1,fmaxf(-1,v))*32767);block[j*2]=block[j*2+1]=sample;}
    if(!writeFrames(block,n*4))return false;delay(1);
  }
  memset(block,0,sizeof(block));for(int j=0;j<10;++j)if(!writeFrames(block,sizeof(block)))return false;
  delay(70);return true;
}
void info() {
  Serial.printf("Flash=%u | PSRAM=%u | Heap_free=%u | PSRAM_free=%u\n",ESP.getFlashChipSize(),ESP.getPsramSize(),ESP.getFreeHeap(),ESP.getFreePsram());
  Serial.println("Ngoc Huyen: 386368 byte trong so FP32 (1 giong). Xem build_report.json cho toan firmware.");
}
void say(const std::string& text) {
  Serial.printf("DA NHAN VAN BAN: %s\n",text.c_str());
  if(!ready){Serial.println("CHUA SAN SANG. Kiem tra log khoi dong.");return;}
  if(ESP.getFreePsram()<5*1024*1024){Serial.println("Can it nhat 5 MiB PSRAM trong cho ban test. Kiem tra N16R8, OPI PSRAM.");return;}
  Serial.println("DANG KIEM TRA VAN BAN...");
  TiHon::Ids ids;std::string error;
  if(!TiHon::tokenize(text,ids,error)){Serial.println(error.c_str());return;}
  Serial.printf("VAN BAN: %s\nSO AM TIET: %u | GIONG: NGOC HUYEN | NGOAI TUYEN\n",text.c_str(),unsigned(ids.size()/7));
  uint32_t started=millis();TiHon::Floats head,audio;std::vector<int> durations;
  if(!TiHon::acoustic(ids.data(),ids.size()/7,head,durations,error,progress) || !TiHon::synthesize(head,audio,error,progress)){
    Serial.printf("KHONG DOC: %s\n",error.c_str());return;
  }
  float generation=(millis()-started)/1000.f,seconds=audio.size()/24000.f;
  Serial.printf("TAO XONG: %.2fs xu ly / %.2fs am thanh (RTF %.2f). DANG PHAT...\n",generation,seconds,generation/seconds);
  Serial.println(play(audio)?"DOC XONG. Nhap cau tiep theo:":"PHAT LOI. Kiem tra I2S.");
  info(); // Temporary audio/head buffers are released when this function returns.
}

void submitInput() {
  if(discardLine){discardLine=false;input.clear();return;}
  std::string text=input;input.clear();
  if(text=="/INFO"){Serial.println("DA NHAN LENH: /INFO");info();return;}
  if(text.size()>2 && text.substr(0,2)=="/V") {
    const char* v=text.c_str()+2;bool digits=*v!=0;
    for(const char* p=v;*p;++p)if(*p<'0'||*p>'9')digits=false;
    int value=digits?atoi(v):-1;
    if(value<10 || value>100)Serial.println("Dung /V10 .. /V100.");else{gainPercent=value;Serial.printf("Am luong=%d%%\n",gainPercent);}return;
  }
  if(text=="/TEST")text=u8"Xin chào. Tôi cảm ơn bạn.";
  if(text.empty())text=lastText;
  say(text);lastText=text;
}

void setup() {
  Serial.begin(115200);delay(2000);
  Serial.println("\nNGOC HUYEN / TIHON-TTS - ESP32-S3 N16R8 - CPU FP32 - OFFLINE TEST");
  info();
  if(!ESP.getPsramSize()){Serial.println("DUNG: khong co PSRAM. Chon OPI PSRAM va nap lai dung bo S3 N16R8.");return;}
  ready=beginAudio();
  if(ready){
    Serial.println("Nhap cau roi Enter. Neu chon No Line Ending, cho 0.25 giay de nhan het cau.");
    Serial.println("Nhap tieng Viet CO DAU roi Send. Toi da 32 am tiet, ~8 giay am thanh moi lan.");
    Serial.println("Enter rong: lap cau truoc | /TEST: Xin chao... | /V50: am luong 50% | /INFO: bo nho.");
    Serial.println("Day la ban CPU thu nghiem: phai cho tao tieng xong moi phat, co the cham tren chip.");
  }
}
void loop() {
  while(Serial.available()) {
    char c=Serial.read();lastInputAt=millis();
    if(c=='\n' && previousWasCr){previousWasCr=false;continue;}
    previousWasCr=(c=='\r');
    if(c=='\r' || c=='\n') {
      submitInput();
    } else if(!discardLine) {
      if(input.size()>=1024){Serial.println("Dong qua dai, da bo. Gui dong ngan hon.");discardLine=true;input.clear();}
      else {
        if(input.empty())Serial.println("DA NHAN DU LIEU SERIAL...");
        input+=c;
      }
    }
  }
  if((!input.empty() || discardLine) && uint32_t(millis()-lastInputAt)>=250) {
    Serial.println("HET CHO XUONG DONG: xu ly du lieu da nhan.");
    submitInput();
  }
  delay(5);
}
