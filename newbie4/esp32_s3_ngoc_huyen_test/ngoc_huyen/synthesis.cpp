// TiHon harmonic + shaped-noise synthesis, including Ngoc Huyen's recommended
// maximum-voiced-frequency, minimum-phase dispersion and EQ post-processing.
#ifdef ARDUINO_ARCH_ESP32
#pragma GCC optimize("O3")
#endif
#include "tihon.h"
#include "weights.h"
#include <math.h>
#include <algorithm>

namespace TiHon {
static constexpr float PI=3.14159265358979323846f;
static constexpr int FFT=1024,BINS=513,HARM=80;
static void fft(Floats& re,Floats& im,bool inverse) {
  for(int i=1,j=0;i<FFT;++i) {
    int bit=FFT>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;
    if(i<j){std::swap(re[i],re[j]);std::swap(im[i],im[j]);}
  }
  for(int len=2;len<=FFT;len<<=1) {
    float angle=(inverse?2:-2)*PI/len,wr0=cosf(angle),wi0=sinf(angle);
    for(int i=0;i<FFT;i+=len) {
      float wr=1,wi=0;
      for(int j=0;j<len/2;++j) {
        int a=i+j,b=a+len/2;
        float vr=re[b]*wr-im[b]*wi,vi=re[b]*wi+im[b]*wr;
        float ur=re[a],ui=im[a];re[a]=ur+vr;im[a]=ui+vi;re[b]=ur-vr;im[b]=ui-vi;
        float next=wr*wr0-wi*wi0;wi=wr*wi0+wi*wr0;wr=next;
      }
    }
  }
  if(inverse)for(int i=0;i<FFT;++i){re[i]/=FFT;im[i]/=FFT;}
}
static float mel(float hz){return 2595.f*log10f(1+hz/700);}
struct BandPoint {
  int index;
  float fraction;
  float sample(const float* values) const {
    return values[index]*(1-fraction)+values[index+1]*fraction;
  }
};
static BandPoint locateBand(int n,float hz) {
  float pos=fminf(1,fmaxf(0,mel(hz)/mel(12000)))*(n-1);
  int i=std::min(n-2,int(pos));
  return {i,pos-i};
}
static float mvf(float hz) {
  float r=fminf(1,fmaxf(0,(hz-4000)/2000));return .5f-.5f*cosf(PI*r);
}
static float equalizer(float hz) {
  const float points[5]={700,1400,2800,5700,9400},db[5]={0,-2.6f,2.5f,1,-6.5f};
  hz=fminf(points[4],fmaxf(points[0],hz));int i=1;while(i<4 && hz>points[i])++i;
  float f=logf(hz/points[i-1])/logf(points[i]/points[i-1]);
  return powf(10,(db[i-1]+f*(db[i]-db[i-1]))/20);
}
static uint32_t rng=1;
static float uniform() { rng^=rng<<13;rng^=rng>>17;rng^=rng<<5;return (float((rng>>8)+1))/(16777217.f); }
static void fillNoise(Floats& white) {
  rng=0x12345678;
  for(size_t i=0;i<white.size();i+=2) {
    float r=sqrtf(-2*logf(uniform())),a=2*PI*uniform();
    white[i]=r*cosf(a);if(i+1<white.size())white[i+1]=r*sinf(a);
  }
}
static float readReflected(const Floats& white,int i) {
  int length=white.size();if(i<0)i=-i;if(i>=length)i=2*length-2-i;
  return white[i];
}

bool synthesize(const Floats& head,Floats& audio,std::string& error,Progress progress) {
  int frames=head.size()/66,length=(frames-1)*256;
  if(frames<4 || frames>MAX_FRAMES || head.size()!=size_t(frames*66)) {error="So frame khong hop le.";return false;}
  Floats amplitude(frames*HARM),phaseOffsets(frames*HARM),re(FFT),im(FFT),window(FFT);
  const float* harmonicPhase=TiHonWeights::get("synth.harmonic_phase");
  const float* fir=TiHonWeights::get("synth.fir");
  for(int j=0;j<FFT;++j)window[j]=.5f-.5f*cosf(2*PI*j/FFT);
  struct BinFilter { BandPoint harmonic, noise; float removed, eq; };
  std::vector<BinFilter> filters(BINS);
  for(int bin=0;bin<BINS;++bin) {
    float hz=bin*(24000.f/FFT);
    filters[bin]={locateBand(40,hz),locateBand(24,hz),hz<11400?mvf(hz):0.f,equalizer(hz)};
  }
  for(int t=0;t<frames;++t) {
    if(progress && t%16==0)progress("ENVELOPE",t);
    const float* f=&head[t*66];
    for(int bin=0;bin<BINS;++bin){re[bin]=filters[bin].harmonic.sample(f+2);im[bin]=0;}
    for(int bin=BINS;bin<FFT;++bin){re[bin]=re[FFT-bin];im[bin]=0;}
    fft(re,im,true);
    for(int j=0;j<FFT;++j){re[j]*=j==0?1:j<60?2:0;im[j]=0;}
    fft(re,im,false);
    for(int h=0;h<HARM;++h) {
      float hz=f[0]*(h+1);
      amplitude[t*HARM+h]=(hz<6000 && f[1]!=0)?expf(locateBand(40,hz).sample(f+2))*f[1]*sqrtf(fmaxf(0,1-mvf(hz)))*equalizer(hz):0;
      float pos=fminf(510.999f,fmaxf(0,hz/(24000.f/FFT)));int bin=int(floorf(pos));float frac=pos-bin;
      float p=(im[bin]*(1-frac)+im[bin+1]*frac)*fminf(1,fmaxf(0,(hz-1500)/1500));
      if(t) {
        // Torch unwraps successive raw phases. Keeping the previous unwrapped
        // value is algebraically equivalent modulo full 2pi turns.
        float previous=phaseOffsets[(t-1)*HARM+h];float diff=p-previous;
        p=previous+diff-2*PI*nearbyintf(diff/(2*PI));
      }
      phaseOffsets[t*HARM+h]=p;
    }
  }
  Floats mix(length),noise(length,0),normalization(length,0),white(length);
  fillNoise(white);
  for(int t=0;t<frames;++t) {
    if(progress && t%16==0)progress("NOISE_FFT",t);
    const float* f=&head[t*66];
    for(int j=0;j<FFT;++j){re[j]=readReflected(white,t*256+j-512)*window[j];im[j]=0;}
    fft(re,im,false);
    for(int bin=0;bin<BINS;++bin) {
      const BinFilter& filter=filters[bin];
      float power=expf(2*filter.noise.sample(f+42));
      float removed=0;
      if(filter.removed!=0 && f[1]!=0)
        removed=filter.removed*expf(2*filter.harmonic.sample(f+2))*f[1]*f[1]*(24000/(4*fmaxf(50,f[0])));
      float gain=sqrtf(power+removed)*filter.eq;
      re[bin]*=gain;im[bin]*=gain;
    }
    im[0]=im[512]=0;
    for(int bin=BINS;bin<FFT;++bin){re[bin]=re[FFT-bin];im[bin]=-im[FFT-bin];}
    fft(re,im,true);
    for(int j=0;j<FFT;++j) {
      int dest=t*256+j-512;
      if(dest>=0 && dest<length){noise[dest]+=re[j]*window[j];normalization[dest]+=window[j]*window[j];}
    }
  }
  // Lookup sine with linear interpolation; 16 KiB table avoids 80 expensive
  // sinf calls per sample. Its approximation is checked by host verification.
  Floats sine(4097);for(int i=0;i<=4096;++i)sine[i]=sinf(2*PI*i/4096);
  constexpr double fullTurn=6.28318530717958647692;
  double phase=0;
  for(int t=0;t<frames-1;++t) {
    if(progress && t%8==0)progress("HARMONICS",t);
    int activeHarmonics=HARM;
    while(activeHarmonics>0 && amplitude[t*HARM+activeHarmonics-1]==0 &&
          amplitude[(t+1)*HARM+activeHarmonics-1]==0) --activeHarmonics;
    for(int j=0;j<256;++j) {
      int s=t*256+j;float f=j/256.f;
      float f0=head[t*66]*(1-f)+head[(t+1)*66]*f;
      phase+=double(f0)*(fullTurn/24000);
      if(phase>=fullTurn)phase-=fullTurn;
      float base=float(phase);
      float sum=0;
      for(int h=0;h<activeHarmonics;++h) {
        float amp=amplitude[t*HARM+h]*(1-f)+amplitude[(t+1)*HARM+h]*f;
        float offset=phaseOffsets[t*HARM+h]*(1-f)+phaseOffsets[(t+1)*HARM+h]*f;
        float angle=float(base*(h+1))+harmonicPhase[h]+offset;
        float index=angle*(4096/(2*PI));
        int whole=int(index);
        whole-=index<whole;
        int i=static_cast<unsigned>(whole)&4095;
        float fraction=index-whole;
        sum+=amp*(sine[i]*(1-fraction)+sine[i+1]*fraction);
      }
      mix[s]=sum+noise[s]/fmaxf(1e-10f,normalization[s]);
    }
  }
  audio.assign(length,0);
  for(int s=0;s<length;++s) {
    if(progress && s%4096==0)progress("FIR",s);
    float sum=0;
    for(int j=0;j<65;++j){int i=s+j-32;if(i>=0 && i<length)sum+=mix[i]*fir[j];}
    if(!isfinite(sum)){error="DSP tao mau khong huu han.";audio.clear();return false;}
    audio[s]=fminf(1,fmaxf(-1,sum));
  }
  return true;
}
}
