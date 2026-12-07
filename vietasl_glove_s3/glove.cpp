// Recognition and speech from newbie4/esp32_s3_gang_tay_16_tu.
#include <Arduino.h>
#include <Wire.h>
#include <Adafruit_MPU6050.h>
#include <Preferences.h>
#include <new>
#include "esp_heap_caps.h"
#include "combined.h"
#include "dialog.h"
using Dialog::Phase;
using Dialog::session;
#include "config.h"
#include "features.h"
#include "model.h"
#include "sentence.h"
#include "speech.h"
#include "spoken_sentence.h"

#if !defined(CONFIG_IDF_TARGET_ESP32S3)
#error Select ESP32S3 Dev Module, not ESP32 Dev Module
#endif

using GloveFeatures::Sample;
using GloveFeatures::Calibration;
namespace Glove {
namespace {
uint8_t mpuAddress=0;
uint32_t lastMpuAttempt=0;
Preferences preferences;
Calibration calibration{};
GloveFeatures::Imu imu;
constexpr int RING_SIZE=200;
Sample ring[RING_SIZE], snapshot[150];
struct InferenceWorkspace {
  float features[2850];
  double grid[150][14], flex[150][5];
};
InferenceWorkspace* workspace = nullptr;
StaticTask_t samplerTask;
StackType_t samplerStack[8192];
bool speakerReady = false;
portMUX_TYPE ringMux=portMUX_INITIALIZER_UNLOCKED;
int ringHead=0, ringCount=0;
uint32_t serialSample=0, generation=0;
int pendingError=0; // 1..5 flex rails, 6 I2C, 7 timing, 8..10 ACC, 11..13 GYR.
double pendingErrorValue=0;
bool sentences=true, showFlex=false;
Sentence sentence;
int lastCandidate=-1, streak=0;

void handleSerialCommands(bool volumeOnly);

void waitWithVolumeCommands(uint32_t durationMs) {
  const uint32_t started = millis();
  do {
    handleSerialCommands(true);
    const uint32_t elapsed = millis() - started;
    if (elapsed >= durationMs) break;
    delay(durationMs - elapsed < 20 ? durationMs - elapsed : 20);
  } while (true);
}

bool speak(const std::string& text) {
  if (!speakerReady) {
    speakerReady = Speech::begin();
    if (!speakerReady) {
      Serial.printf("[GANG] Loa chua san sang: %s\n", text.c_str());
      return false;
    }
  }
  return Speech::say(text);
}

bool speakerTaskReady = false;
void queueSpeech(const std::string& text, bool show = false) {
  if (!speakerTaskReady || !session.enqueueSpeech(text, show)) {
    Serial.printf("[GANG] Khong the xep hang phat: %s\n", text.c_str());
  }
}

void speakerTask(void*) {
  for (;;) {
    Dialog::Utterance item;
    if (session.takeSpeech(item, millis())) {
      const bool played = speak(item.text);
      session.finishSpeech(item.id, played, millis());
      Serial.printf("[TTS] id=%lu ok=%u stack_free=%u\n", (unsigned long)item.id, unsigned(played),
                    unsigned(uxTaskGetStackHighWaterMark(nullptr)));
    } else {
      vTaskDelay(pdMS_TO_TICKS(20));
    }
  }
}

bool readRegisters(uint8_t address,uint8_t reg,uint8_t* bytes,size_t count) {
  Wire.beginTransmission(address);
  Wire.write(reg);
  if(Wire.endTransmission(false)!=0 || Wire.requestFrom(address,count,true)!=count) return false;
  return Wire.readBytes(bytes,count)==count;
}

bool setRegister(uint8_t address,uint8_t reg,uint8_t value) {
  Wire.beginTransmission(address);
  Wire.write(reg);
  Wire.write(value);
  return Wire.endTransmission()==0;
}

bool connectMpu() {
  for(uint8_t address=0x68;address<=0x69;++address) {
    uint8_t who=0;
    if(!readRegisters(address,0x75,&who,1) || who!=0x68) continue;
    // Wake all axes. Restore the training configuration after a sensor power cycle.
    if(!setRegister(address,0x6B,1) || !setRegister(address,0x6C,0)) continue;
    delay(100);
    if(!setRegister(address,0x1C,MPU6050_RANGE_4_G<<3) ||
       !setRegister(address,0x1B,MPU6050_RANGE_1000_DEG<<3) ||
       !setRegister(address,0x1A,MPU6050_BAND_21_HZ) || !setRegister(address,0x19,9)) continue;
    mpuAddress=address;
    return true;
  }
  return false;
}

bool readSensors(Sample& s) {
  if(!mpuAddress) {
    if(millis()-lastMpuAttempt<1000) return false;
    lastMpuAttempt=millis();
    if(!connectMpu()) return false;
  }
  s.stamp=millis();
  for (int k=0;k<5;++k) {
    int sum=0; for (int j=0;j<3;++j) sum+=analogRead(FLEX_PINS[k]);
    s.flex[k]=sum/3; // Same integer average as the original ESP32 firmware.
  }
  uint8_t bytes[14];
  if(!readRegisters(mpuAddress,0x3B,bytes,sizeof(bytes))) {
    mpuAddress=0; lastMpuAttempt=millis(); return false;
  }
  auto axis=[&](int offset){return int16_t(uint16_t(bytes[offset])<<8 | bytes[offset+1]);};
  for(int k=0;k<3;++k) {
    s.acc[k]=(axis(2*k)/8192.f)*SENSORS_GRAVITY_STANDARD;
    s.gyro[k]=(axis(8+2*k)/32.8f)*SENSORS_DPS_TO_RADS;
  }
  return true;
}

// 1 second settling + 2 seconds measured; no synthetic catch-up samples.
bool pose(Sample* out) {
  for (int n=5;n>0;--n) { Serial.println(n); waitWithVolumeCommands(1000); }
  Serial.println("GIU YEN 3 GIAY...");
  uint32_t next=millis(),previous=0;
  for (int i=0;i<300;++i) {
    while (int32_t(millis()-next)<0) delay(1);
    Sample s{};
    if (!readSensors(s)) {
      Serial.printf("LOI MPU: kiem tra SDA=%d SCL=%d, nguon va GND.\n", MPU_SDA, MPU_SCL);
      return false;
    }
    if (previous && (s.stamp<=previous || s.stamp-previous>20)) {
      Serial.println("LOI: mat nhip cam bien khi hieu chuan; thu lai."); return false;
    }
    previous=s.stamp; next=s.stamp+10;
    for (int k=0;k<5;++k) if (s.flex[k]<=8 || s.flex[k]>=4087) {
      Serial.printf("LOI F%d GPIO%d: ADC=%.0f; sua day roi thu lai.\n",k+1,FLEX_PINS[k],s.flex[k]); return false;
    }
    if (i>=100) out[i-100]=s;
  }
  return true;
}

bool calibrateFlex() {
  // Reuse ring as temporary calibration storage before acquisition task starts.
  static double opened[5][200], closed[5][200], work[200];
  const char* const fingers[]={u8"ngón cái",u8"ngón trỏ",u8"ngón giữa",u8"ngón áp út",u8"ngón út"};
  bool accepted[5]={};
  while (true) {
    session.glove(Phase::Warmup, 0, "Duỗi bàn tay");
    speak(u8"Duỗi cả bàn tay và giữ yên.");
    if (!pose(ring)) continue;
    for (int k=0;k<5;++k) for (int i=0;i<200;++i) opened[k][i]=ring[i].flex[k];
    session.glove(Phase::Warmup, 0, "Gập bàn tay");
    speak(u8"Gập cả năm ngón và giữ yên.");
    if (!pose(ring)) continue;
    for (int k=0;k<5;++k) for (int i=0;i<200;++i) closed[k][i]=ring[i].flex[k];
    std::string retry;
    for (int k=0;k<5;++k) {
      if (accepted[k]) continue;
      double drift[2],lo[2],hi[2],med[2];
      for (int mode=0;mode<2;++mode) {
        const double* values=mode?closed[k]:opened[k];
        memcpy(work,values,50*sizeof(double)); double first=GloveFeatures::median(work,50);
        memcpy(work,values+150,50*sizeof(double)); double last=GloveFeatures::median(work,50);
        drift[mode]=fabs(last-first);
        memcpy(work,values,200*sizeof(double)); med[mode]=GloveFeatures::median(work,200);
        lo[mode]=work[9]*.05+work[10]*.95;
        hi[mode]=work[189]*.95+work[190]*.05;
      }
      double span=med[0]-med[1], separation=lo[0]-hi[1];
      const double driftLimit=fmax(5,.2*span);
      bool ok=span>=15 && separation>=5 && fmax(drift[0],drift[1])<=driftLimit;
      Serial.printf("%s F%d/GPIO%d: duoi=%.1f gap=%.1f span=%.1f tach=%.1f drift=%.1f\n",
        ok?"DAT":"CHUA DAT",k+1,FLEX_PINS[k],med[0],med[1],span,separation,fmax(drift[0],drift[1]));
      if (ok) {
        calibration.opened[k]=med[0]; calibration.closed[k]=med[1]; accepted[k]=true;
      } else {
        if (span<15) Serial.println("  Bien do duoi - gap can dat it nhat 15 ADC.");
        if (separation<5) Serial.println("  Hai vung duoi/gap chua tach du 5 ADC.");
        for (int mode=0;mode<2;++mode) if (drift[mode]>driftLimit)
          Serial.printf("  Tu the %s con troi %.1f ADC, muc cho phep %.1f.\n",mode?"GAP":"DUOI",drift[mode],driftLimit);
        if (!retry.empty()) retry+=", ";
        retry+=fingers[k];
      }
    }
    if (!retry.empty()) {
      std::string notice=u8"Chỉnh lại "+retry+u8".";
      Serial.printf("Giu moc cac ngon da dat. Do lai: %s.\n",retry.c_str());
      session.glove(Phase::Warmup, 0, "Chỉnh lại cảm biến ngón");
      speak(notice);
      continue;
    }
    preferences.putBytes("open",calibration.opened,sizeof(calibration.opened));
    preferences.putBytes("closed",calibration.closed,sizeof(calibration.closed));
    preferences.putUInt("schema",1);
    return true;
  }
}

void calibrateMpu() {
  static double work[200];
  while (true) {
    session.glove(Phase::Warmup, 0, "Giữ tay yên");
    speak(u8"Duỗi tay và đặt yên.");
    Serial.println("DAT TAY YEN: tu dong lay moc MPU. Khong can bam Enter.");
    if (!pose(ring)) { waitWithVolumeCommands(500); continue; }
    double accStd=0,gyroStd=0;
    for (int k=0;k<3;++k) {
      double a=0,g=0,a2=0,g2=0;
      for (int i=0;i<200;++i) { double av=ring[i].acc[k],gv=ring[i].gyro[k]; a+=av;g+=gv;a2+=av*av;g2+=gv*gv;work[i]=gv; }
      accStd=fmax(accStd,sqrt(fmax(0,a2/200-(a/200)*(a/200))));
      gyroStd=fmax(gyroStd,sqrt(fmax(0,g2/200-(g/200)*(g/200))));
      calibration.bias[k]=GloveFeatures::median(work,200);
    }
    for (int i=0;i<200;++i) work[i]=sqrt(ring[i].acc[0]*ring[i].acc[0]+ring[i].acc[1]*ring[i].acc[1]+ring[i].acc[2]*ring[i].acc[2]);
    calibration.gravity=GloveFeatures::median(work,200);
    if (gyroStd>.03 || accStd>.3 || calibration.gravity<7 || calibration.gravity>12) {
      Serial.printf("CANH BAO MPU chua yen/hop le: acc_std=%.3f gyro_std=%.3f g=%.3f. Se do lai.\n",accStd,gyroStd,calibration.gravity);
      waitWithVolumeCommands(1000); continue;
    }
    Serial.println("MPU DAT. Tiep tuc giu yen 2 giay khoi tao bo loc."); return;
  }
}

void invalidate(int error, double value) {
  portENTER_CRITICAL(&ringMux);
  ringCount=0; ++generation; pendingError=error; pendingErrorValue=value;
  portEXIT_CRITICAL(&ringMux);
}

void sampler(void*) {
  TickType_t next=xTaskGetTickCount();
  uint32_t previous=0,quietSince=0;
  bool waitForRest=false;
  for (;;) {
    Sample s{};
    if (!readSensors(s)) { invalidate(6,0); imu.reset(); previous=0; waitForRest=true; quietSince=0; }
    else {
      int bad=0;
      double value=0;
      if (previous && (s.stamp<=previous || s.stamp-previous>20)) { bad=7;imu.reset(); }
      previous=s.stamp;
      for (int k=0;k<5;++k) {
        if (s.flex[k]<=8 || s.flex[k]>=4087) { bad=k+1; value=s.flex[k]; break; }
      }
      // In-range flex readings go through the model's normal median filter.
      for (int k=0;k<3;++k) {
        if (!isfinite(s.acc[k]) || fabs(s.acc[k])>=39) { bad=8+k; value=s.acc[k]; break; }
        if (!isfinite(s.gyro[k]) || fabs(s.gyro[k])>=17.36) { bad=11+k; value=s.gyro[k]; break; }
      }
      if (bad) { invalidate(bad,value); waitForRest=true; quietSince=0; }
      if (bad>=8) imu.reset();
      bool ready=bad<8 && imu.process(s,calibration);
      if (!bad && waitForRest) {
        double speed2=0;
        for(int k=0;k<3;++k){double v=s.gyro[k]-calibration.bias[k];speed2+=v*v;}
        if(speed2>=0.22*0.22) quietSince=0;
        else if(!quietSince) quietSince=s.stamp;
        else if(s.stamp-quietSince>=300) waitForRest=false;
      }
      if (!bad && ready && !waitForRest) {
        portENTER_CRITICAL(&ringMux);
        ring[ringHead]=s; ringHead=(ringHead+1)%RING_SIZE;
        if (ringCount<RING_SIZE) ++ringCount;
        ++serialSample;
        portEXIT_CRITICAL(&ringMux);
      }
    }
    vTaskDelayUntil(&next,pdMS_TO_TICKS(SAMPLE_MS));
    // A late task starts a new schedule; never synthesize catch-up readings.
    if (int32_t(xTaskGetTickCount()-next)>0) next=xTaskGetTickCount();
  }
}

void printSentence() {
  if (!sentence.active) return;
  Serial.print("CUA SO: ");
  for (int i=0;i<sentence.size;++i) {
    if (i) Serial.print(", ");
    Serial.printf("%sx%d",GloveModel::LABELS[sentence.runs[i].label],sentence.runs[i].count);
  }
  Serial.println();
  int words[128],n=sentence.words(words);
  sentence.reset();
  if (!n) { session.glove(Phase::Ready); Serial.println("KET QUA: (chua nhan duoc tu nao). San sang cho cau tiep."); return; }
  const std::string result=spokenSentence(words,n);
  Serial.printf("KET QUA CAU: %s\n",result.c_str());
  session.glove(Phase::Ready);
  queueSpeech(result, true);
}

void initialize() {
  delay(2000); // Do not block standalone boot waiting for a USB host.
  Serial.println("\nSMART GLOVE ESP32-S3 N16R8 - 16 TU + NONE - NHAN DIEN TREN CHIP");
  Serial.printf("Flash=%u | PSRAM=%u | heap=%u bytes\n",ESP.getFlashChipSize(),ESP.getPsramSize(),ESP.getFreeHeap());
  Serial.printf("Model flash tables=%u bytes; khong chep model vao RAM.\n",unsigned(sizeof(GloveModel::NODES)+sizeof(GloveModel::ROOTS)));
  preferences.begin("glove-s3",false);
  Speech::setVolume(preferences.getUChar("volume",Speech::DEFAULT_VOLUME_PERCENT));
  Serial.println("LOA: gui V10 den V100 de chinh am luong, vi du V20.");
  handleSerialCommands(true);
  analogReadResolution(12);
  for (int k=0;k<5;++k) { pinMode(FLEX_PINS[k],INPUT);analogSetPinAttenuation(FLEX_PINS[k],ADC_11db); }
  Wire.begin(MPU_SDA,MPU_SCL,400000);Wire.setTimeOut(20);
  while (!connectMpu()) {
    Serial.printf("CHO MPU6050: kiem tra SDA=%d, SCL=%d, nguon/GND. May se tu thu lai.\n", MPU_SDA, MPU_SCL);
    session.glove(Phase::Warmup, 0, "Kiểm tra MPU6050");
    queueSpeech(u8"Kiểm tra dây cảm biến chuyển động."); waitWithVolumeCommands(2000);
  }
  bool stored=preferences.getUInt("schema",0)==1 &&
    preferences.getBytes("open",calibration.opened,sizeof(calibration.opened))==sizeof(calibration.opened) &&
    preferences.getBytes("closed",calibration.closed,sizeof(calibration.closed))==sizeof(calibration.closed);
  if (stored) for (int k=0;k<5;++k)
    if (!isfinite(calibration.opened[k]) || !isfinite(calibration.closed[k]) || calibration.opened[k]-calibration.closed[k]<15) stored=false;
  if (stored) Serial.println("Da nap moc FLEX luu tren chip. Go C sau khoi dong neu can hieu chuan lai.");
  else calibrateFlex();
  calibrateMpu();
  ringCount=ringHead=0;
  if (!xTaskCreateStaticPinnedToCore(sampler,"glove100Hz",sizeof(samplerStack),nullptr,3,
                                     samplerStack,&samplerTask,1)) {
    session.glove(Phase::Warmup, 0, "Lỗi khởi động cảm biến");
    Serial.println("DUNG: khong tao duoc task cam bien."); while (true) waitWithVolumeCommands(1000);
  }
  Serial.println("LENH: W=test tu | S=ghep cau | F=bat/tat thong so flex | C=hieu chuan lai va reboot | Enter=chot cau.");
  Serial.println("LOA: T=doc cau mau | V10 den V100=am luong.");
  Serial.println("CHO DU LIEU: giu tay yen de lay cua so dau tien.");
}

void handleSerialCommands(bool volumeOnly) {
  constexpr uint32_t volumeIdleMs = 250;
  static bool readingVolume = false;
  static bool invalidVolume = false;
  static bool trailingSpace = false;
  static bool skipLf = false;
  static unsigned digits = 0;
  static int percent = 0;
  static uint32_t lastVolumeByte = 0;
  const auto submitVolume = [&]() {
    readingVolume = false;
    if (invalidVolume || digits < 2 || !Speech::setVolume(percent)) {
      Serial.println("Lenh am luong khong hop le. Gui V10 den V100, vi du V20.");
      return;
    }
    // Avoid repeated writes when the saved setting is already correct.
    if (preferences.getUChar("volume",0) != percent &&
        preferences.putUChar("volume",percent) != sizeof(uint8_t)) {
      Serial.printf("AM LUONG: %d%%. Khong luu duoc sau khi tat nguon.\n",percent);
    } else {
      Serial.printf("AM LUONG: %d%% (da luu).\n",percent);
    }
  };
  while (Serial.available()) {
    char c=Serial.read();
    if (skipLf) {
      skipLf = false;
      if (c=='\n') continue;
    }
    if (readingVolume) {
      lastVolumeByte = millis();
      if (c=='\r' || c=='\n') {
        skipLf = c=='\r';
        submitVolume();
      } else if (c==' ' || c=='\t') {
        if (digits) trailingSpace = true;
      } else if (c>='0' && c<='9' && digits<3 && !trailingSpace) {
        percent = percent*10+(c-'0');
        ++digits;
      } else {
        invalidVolume = true;
      }
      continue;
    }
    if (c=='v' || c=='V') {
      readingVolume = true;
      invalidVolume = false;
      trailingSpace = false;
      digits = 0;
      percent = 0;
      lastVolumeByte = millis();
      continue;
    }
    if (volumeOnly) continue;
    if (c=='c' || c=='C') {
      preferences.remove("schema");
      preferences.remove("open");
      preferences.remove("closed");
      Serial.println("Xoa moc flex, khoi dong lai de hieu chuan.");
      delay(100);
      ESP.restart();
    }
    if (c=='w' || c=='W' || c=='s' || c=='S') {
      session.glove(Phase::Ready);
      sentences=c=='s' || c=='S'; sentence.reset(); lastCandidate=-1;streak=0;
      portENTER_CRITICAL(&ringMux);ringCount=0;++generation;portEXIT_CRITICAL(&ringMux);
      Serial.println(sentences?"GHEP CAU: ket thuc khi 10 NONE lien tiep. Enter chot thu cong.":"TEST TUNG TU LIEN TUC.");
    }
    if (c=='f' || c=='F') showFlex=!showFlex;
    if (c=='t' || c=='T') {
      if (sentence.active) Serial.println("Cho chot cau truoc khi thu loa.");
      else {
        Serial.println(u8"CAU MAU: Xin chào. Tôi cảm ơn bạn.");
        queueSpeech(u8"Xin chào. Tôi cảm ơn bạn.", true);
      }
      continue;
    }
    if ((c=='\n' || c=='\r') && sentences) printSentence();
  }
  if (readingVolume && millis()-lastVolumeByte>=volumeIdleMs) submitVolume();
}

void recognize() {
  static uint32_t used=0,seenGeneration=0,lastError=0,lastFlexDisplay=0;
  static int lastPrintedError=0;
  static bool firstReady=true, recovering=false;
  handleSerialCommands(false);
  uint32_t count,gen; int error; double errorValue; bool available=false;
  portENTER_CRITICAL(&ringMux);
  count=serialSample;gen=generation;error=pendingError;errorValue=pendingErrorValue;pendingError=0;
  if (ringCount>=150 && count-used>=25) {
    for (int i=0;i<150;++i) snapshot[i]=ring[(ringHead-150+i+RING_SIZE)%RING_SIZE];
    available=true;
  }
  portEXIT_CRITICAL(&ringMux);
  if (gen!=seenGeneration) { seenGeneration=gen;sentence.reset();lastCandidate=-1;streak=0; }
  if (error && !recovering) {
    session.glove(Phase::Warmup, 0, "Kiểm tra găng · Giữ tay yên");
    recovering=true;
    Serial.println("HUY LUOT NAY. Giu tay yen; may tu nhan lai khi du mau tot.");
  }
  if (error && (error!=lastPrintedError || millis()-lastError>=3000)) {
    lastError=millis();lastPrintedError=error;
    if (error<=5) Serial.printf("LOI F%d GPIO%d: ADC=%.0f sat bien; huy cua so/cau.\n",error,FLEX_PINS[error-1],errorValue);
    else if(error>=8) Serial.printf("LOI MPU %s%c=%.3f %s: sat bien/khong hop le; huy cua so/cau.\n",
        error<11?"ACC":"GYR","XYZ"[(error-8)%3],errorValue,error<11?"m/s2":"rad/s");
    else Serial.println(error==6?"LOI MPU: doc I2C that bai; huy cua so/cau.":"LOI NHiP: mat nhip; lay lai huong MPU va cua so moi.");
  }
  if (!available) { delay(2);return; }
  used=count;
  if (!GloveFeatures::build(snapshot,calibration,workspace->features,workspace->grid,workspace->flex)) {
    sentence.reset();lastCandidate=-1;streak=0;
    recovering=true;
    session.glove(Phase::Warmup, 0, "Giữ tay yên");
    portENTER_CRITICAL(&ringMux); ringCount=0; ++generation; portEXIT_CRITICAL(&ringMux);
    if (millis()-lastError>1000) { Serial.println("LOI CUA SO: timestamp/flex khong hop le; bo cua so.");lastError=millis(); }
    return;
  }
  uint16_t votes[GloveModel::CLASS_COUNT]; uint32_t started=micros();
  int label=GloveModel::predict(workspace->features,votes);
  uint32_t elapsed=micros()-started;
  // A sensor fault while inference was running invalidates this result too.
  portENTER_CRITICAL(&ringMux);gen=generation;portEXIT_CRITICAL(&ringMux);
  if (gen!=seenGeneration) { sentence.reset();lastCandidate=-1;streak=0;return; }
  if(firstReady || recovering) {
    Serial.println("SAN SANG: da co du lieu hop le. Lam cau tu dau.");
    recovering=false; lastPrintedError=0;
    if(firstReady) {
      firstReady=false;
      queueSpeech(u8"Sẵn sàng.");
      session.glove(Phase::Ready);
      portENTER_CRITICAL(&ringMux); ringCount=0; ++generation; portEXIT_CRITICAL(&ringMux);
      return;
    }
    session.glove(Phase::Ready);
  }
  if (sentences) {
    // Keep the first predictions while confirming a takeover from the live avatar.
    int confirmedWindows=1;
    if (!sentence.active && session.streamsAvatar() && !session.avatarOwnsDisplay()) {
      if (label==sentence.id("NONE")) { lastCandidate=-1; streak=0; return; }
      streak=lastCandidate==label ? streak+1 : 1;
      lastCandidate=label;
      if (streak<WORD_CONFIRMATIONS) return;
      confirmedWindows=streak;
      lastCandidate=-1;
      streak=0;
    }
    if ((sentence.active || label!=sentence.id("NONE")) && !session.claimGesture()) return;
    if (!sentence.active && label!=sentence.id("NONE")) {
      Serial.println("BAT DAU THU CAU; cho 10 NONE lien tiep de chot.");
      for (int i=1;i<confirmedWindows;++i) sentence.push(label);
    }
    int state=sentence.push(label);
    if (sentence.active) session.glove(Phase::Signing, sentence.noneCount);
    else if (state < 0) session.glove(Phase::Ready);
    if (state<0) Serial.println("HUY CAU: qua 128 nhom nhan; hay chia cau ngan hon.");
    if (state==1) printSentence();
  } else {
    streak=lastCandidate==label?streak+1:1;lastCandidate=label;
    if (streak>=WORD_CONFIRMATIONS) Serial.printf("KET QUA: %s | %.2f Hz | model %.2f ms\n",GloveModel::LABELS[label],149000.0/(snapshot[149].stamp-snapshot[0].stamp),elapsed/1000.0);
    else Serial.printf("CHO XAC NHAN: %s\n",GloveModel::LABELS[label]);
  }
  if (showFlex && millis()-lastFlexDisplay>=1000) {
    lastFlexDisplay=millis(); Serial.print("FLEX (0=duoi,1=gap): ");
    for (int k=0;k<5;++k) Serial.printf("F%d=%.2f ADC=%.0f%s",k+1,workspace->flex[149][k],snapshot[149].flex[k],k==4?"\n":" | ");
  }
}

void run(void*) {
  initialize();
  for (;;) {
    recognize();
    vTaskDelay(1);
  }
}
}  // namespace

void start() {
  // Reserve recognition and speaker resources before Wi-Fi and microphone tasks.
  void* storage = ps_malloc(sizeof(InferenceWorkspace));
  if (!storage) storage = heap_caps_malloc(sizeof(InferenceWorkspace), MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
  if (!storage) {
    session.glove(Phase::Warmup, 0, "Thiếu RAM cho găng");
    Serial.println("[GANG] Khong du RAM cho model 16 tu.");
    return;
  }
  workspace = new (storage) InferenceWorkspace;
  speakerReady = Speech::begin();
  speakerTaskReady = xTaskCreatePinnedToCore(speakerTask, "speaker", 12288, nullptr, 1, nullptr, 0) == pdPASS;
  if (!speakerTaskReady) Serial.println("[TTS] Khong tao duoc task loa.");
  Serial.printf("[GANG] Model 16 tu, PSRAM %u KB, loa %s. Khoi dong cam bien.\n",
                ESP.getFreePsram()/1024, speakerReady ? "OK" : "chua san sang");
  if (xTaskCreatePinnedToCore(run, "glove", 16384, nullptr, 1, nullptr, 0) != pdPASS) {
    heap_caps_free(workspace);
    workspace = nullptr;
    session.glove(Phase::Warmup, 0, "Lỗi khởi động găng");
    Serial.println("GANG: khong tao duoc task nhan dien.");
  }
}

bool speakerActive() {
  return session.speakerActive(millis());
}
}  // namespace Glove
