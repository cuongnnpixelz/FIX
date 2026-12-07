// CPU implementation of the published TiHon-TTS graph. No retraining/quantization.
#ifdef ARDUINO_ARCH_ESP32
#pragma GCC optimize("O3")
#endif
#include "tihon.h"
#include "weights.h"
#include <math.h>
#include <algorithm>

namespace TiHon {
static const float* w(const std::string& key) { const float* p=TiHonWeights::get(key.c_str());if(!p) abort();return p; }
static float sigmoid(float x) { return 1.f/(1.f+expf(-x)); }
static void norm(const Floats& in,Floats& out,int n,int c,const std::string& key) {
  const float* scale=w(key+".weight"),*bias=w(key+".bias");out.resize(n*c);
  for(int t=0;t<n;++t) {
    const float* x=&in[t*c];float mean=0,var=0;
    for(int k=0;k<c;++k)mean+=x[k];mean/=c;
    for(int k=0;k<c;++k){float d=x[k]-mean;var+=d*d;}
    float inv=1.f/sqrtf(var/c+1e-5f);
    for(int k=0;k<c;++k)out[t*c+k]=(x[k]-mean)*inv*scale[k]+bias[k];
  }
}
static void linear(const Floats& in,Floats& out,int n,int ci,int co,const std::string& key) {
  const float* weights=w(key+".weight"),*bias=w(key+".bias");out.resize(n*co);
  for(int t=0;t<n;++t)for(int o=0;o<co;++o){
    const float* x=&in[t*ci],*p=weights+o*ci;float sum=bias[o];
    for(int k=0;k<ci;++k)sum+=x[k]*p[k];out[t*co+o]=sum;
  }
}
static void depthwise(const Floats& in,Floats& out,int n,int c,int dilation,const std::string& key) {
  const float* weights=w(key+".weight"),*bias=w(key+".bias");out.resize(n*c);
  for(int t=0;t<n;++t)for(int k=0;k<c;++k){
    float sum=bias[k];
    for(int j=0;j<5;++j){int pos=t+(j-2)*dilation;if(pos>=0 && pos<n)sum+=in[pos*c+k]*weights[k*5+j];}
    out[t*c+k]=sum;
  }
}
static void ffn(const Floats& in,Floats& out,int n,const std::string& key) {
  Floats up;linear(in,up,n,56,112,key+".up");
  for(float& v:up)v=.5f*v*(1.f+erff(v*.7071067811865475f));
  linear(up,out,n,112,56,key+".down");
}
static void mask(Floats& x,const std::vector<int>& active,int c) {
  for(size_t t=0;t<active.size();++t)if(!active[t])for(int k=0;k<c;++k)x[t*c+k]=0;
}
static void predictor(const Floats& x,const std::vector<int>& active,Floats& output,const std::string& key) {
  int n=active.size();Floats a,b,c;
  norm(x,a,n,56,key+".norm");mask(a,active,56);
  depthwise(a,b,n,56,1,key+".depthwise");
  linear(b,a,n,56,32,key+".proj1");for(float& v:a)v=fmaxf(0,v);
  linear(a,c,n,32,32,key+".proj2");for(float& v:c)v=fmaxf(0,v);
  linear(c,output,n,32,1,key+".out");
}
static void gru(const Floats& x,Floats& output,int n,bool reverse) {
  std::string suffix=reverse?"_reverse":"";
  const float* wi=w("context.gru.weight_ih_l0"+suffix),*wh=w("context.gru.weight_hh_l0"+suffix);
  const float* bi=w("context.gru.bias_ih_l0"+suffix),*bh=w("context.gru.bias_hh_l0"+suffix);
  float hidden[28]{},gates[84], recurrent[84];
  for(int t=reverse?n-1:0;reverse?t>=0:t<n;reverse?--t:++t) {
    for(int o=0;o<84;++o) {
      float a=bi[o],b=bh[o];
      for(int k=0;k<56;++k)a+=wi[o*56+k]*x[t*56+k];
      for(int k=0;k<28;++k)b+=wh[o*28+k]*hidden[k];
      gates[o]=a;recurrent[o]=b;
    }
    for(int k=0;k<28;++k) {
      float r=sigmoid(gates[k]+recurrent[k]);
      float z=sigmoid(gates[28+k]+recurrent[28+k]);
      float candidate=tanhf(gates[56+k]+r*recurrent[56+k]);
      hidden[k]=(1-z)*candidate+z*hidden[k];
      output[t*56+(reverse?28:0)+k]=hidden[k];
    }
  }
}

bool acoustic(const int16_t* syllables,int n,Floats& head,std::vector<int>& durations,std::string& error,Progress progress) {
  if(n<1 || n>MAX_SYLLABLES){error="Toi da 32 am tiet moi lan. Hay chia cau ngan hon.";return false;}
  int tokens=1+5*n;
  std::vector<int> active(tokens,1),phonetic(tokens,0);
  Floats x(tokens*56),a,b,c;
  const float* roles=w("roles.weight"),*speaker=w("speaker_embedding.weight");
  for(int k=0;k<56;++k)x[k]=roles[k]+speaker[k];
  const int sizes[7]={25,2,15,11,6,4,6};
  for(int i=0;i<n;++i) {
    const int16_t* s=syllables+i*7;
    for(int k=0;k<7;++k)if(s[k]<0 || s[k]>=sizes[k]){error="Ma am tiet khong hop le.";return false;}
    const float* tone=w("components.4.weight")+s[4]*56;
    for(int role=0;role<5;++role) {
      int t=1+i*5+role;active[t]=role==0?s[0]!=0:role==1?s[1]!=0:role==3?s[3]!=0:1;
      phonetic[t]=active[t] && role!=4;
      const float* base=w("components."+std::to_string(role<4?role:5)+".weight")+s[role<4?role:5]*56;
      const float* extra=role<4?tone:w("components.6.weight")+s[6]*56;
      for(int k=0;k<56;++k)x[t*56+k]=(base[k]+extra[k]+roles[(role+1)*56+k]+speaker[k])*active[t];
    }
  }
  for(int loop=0;loop<4;++loop) {
    if(progress)progress("ENCODER",loop+1);
    norm(x,a,tokens,56,"encoder.norm_conv."+std::to_string(loop));mask(a,active,56);
    depthwise(a,b,tokens,56,1,"encoder.depthwise");linear(b,c,tokens,56,112,"encoder.glu_proj");
    for(int t=0;t<tokens;++t)for(int k=0;k<56;++k)x[t*56+k]+=c[t*112+k]*sigmoid(c[t*112+56+k]);
    norm(x,a,tokens,56,"encoder.norm_ffn."+std::to_string(loop));mask(a,active,56);ffn(a,b,tokens,"encoder.ffn");
    for(size_t i=0;i<x.size();++i)x[i]+=b[i];mask(x,active,56);
  }
  if(progress)progress("GRU",0);
  norm(x,a,tokens,56,"context.norm");b.resize(tokens*56);
  gru(a,b,tokens,false);gru(a,b,tokens,true);
  for(size_t i=0;i<x.size();++i)x[i]+=b[i];mask(x,active,56);
  Floats logd,pitch;predictor(x,active,logd,"duration");predictor(x,active,pitch,"pitch");
  durations.resize(tokens);int frames=1;
  for(int t=0;t<tokens;++t) {
    float predicted=expf(logd[t])-1;
    if(!isfinite(predicted) || predicted>MAX_FRAMES){error="Du doan thoi luong khong hop le.";return false;}
    int d=active[t]?int(fmaxf(0,nearbyintf(predicted))):0;
    if(phonetic[t])d=std::max(d,1);durations[t]=d;frames+=d;
  }
  if(frames<4 || frames>MAX_FRAMES){error="Cau vuot gioi han ~8 giay; hay nhap cau ngan hon.";return false;}
  const float* pw=w("pitch_embedding.weight"),*pb=w("pitch_embedding.bias");
  for(int t=0;t<tokens;++t)for(int k=0;k<56;++k)x[t*56+k]+=(pitch[t]*pw[k]+pb[k])*active[t];
  std::vector<float> centers(tokens),safe(tokens);float cumulative=0;
  for(int t=0;t<tokens;++t){cumulative+=durations[t];centers[t]=cumulative-durations[t]/2.f;safe[t]=std::max(1,durations[t]);}
  float sigma=log1pf(expf(w("sigma_raw")[0]));
  a.assign(frames*58,0);std::vector<float> scores(tokens);
  for(int t=0;t<frames;++t) {
    if(progress && t%32==0)progress("UPSAMPLE",t);
    float best=-1e30f;
    for(int j=0;j<tokens;++j) { float diff=t+.5f-centers[j];scores[j]=durations[j]>0?-diff*diff/(2*sigma*sigma):-1e30f;best=fmaxf(best,scores[j]); }
    float total=0;for(float& v:scores){v=expf(v-best);total+=v;}
    for(int j=0;j<tokens;++j) {
      float v=scores[j]/total;
      for(int k=0;k<56;++k)a[t*58+k]+=v*x[j*56+k];
      a[t*58+56]+=v*(t+.5f-centers[j])/safe[j];a[t*58+57]+=v*logf(safe[j]);
    }
  }
  linear(a,x,frames,58,56,"decoder.input_proj");
  const float* film=w("speaker_film.weight");
  const int dilations[3]={1,2,4};
  for(int layer=0;layer<9;++layer) {
    if(progress)progress("DECODER",layer+1);
    depthwise(x,a,frames,56,dilations[layer%3],"decoder.depthwise."+std::to_string(layer));
    norm(a,b,frames,56,"decoder.norms."+std::to_string(layer));
    ffn(b,c,frames,"decoder.ffns."+std::to_string(layer%3));
    for(int t=0;t<frames;++t)for(int k=0;k<56;++k)x[t*56+k]=(x[t*56+k]+c[t*56+k])*(1+film[layer*56+k])+film[560+layer*56+k];
  }
  norm(x,a,frames,56,"decoder.out_norm");
  for(int t=0;t<frames;++t)for(int k=0;k<56;++k)a[t*56+k]=a[t*56+k]*(1+film[9*56+k])+film[560+9*56+k];
  linear(a,head,frames,56,66,"head");
  const float mean=w("f0_mean")[0],std=w("f0_std")[0];
  for(int t=0;t<frames;++t) {
    head[t*66]=fminf(600,fmaxf(60,expf(head[t*66]*std+mean)));
    head[t*66+1]=head[t*66+1]>0?1:0;
    for(int k=2;k<66;++k)head[t*66+k]=fminf(2,fmaxf(-14,head[t*66+k]));
  }
  return true;
}
}
