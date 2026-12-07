// Vietnamese written syllables -> the seven category IDs used by TiHon.
// This test front end supports Vietnamese text and plain nonnegative integers.
// Complex date/money/email normalization from Python is not silently assumed.
#include "tihon.h"
#include "unicode_fold.h"
#include <string.h>
#include <algorithm>

namespace TiHon {
static bool starts(const std::string& s,const std::string& p){return s.compare(0,p.size(),p)==0;}
static bool ends(const std::string& s,const std::string& p){return s.size()>=p.size() && s.compare(s.size()-p.size(),p.size(),p)==0;}
static std::string utf8(unsigned cp) {
  std::string out;
  if(cp<128)out+=char(cp);
  else if(cp<2048){out+=char(0xc0|(cp>>6));out+=char(0x80|(cp&63));}
  else{out+=char(0xe0|(cp>>12));out+=char(0x80|((cp>>6)&63));out+=char(0x80|(cp&63));}
  return out;
}
static bool decode(const std::string& text,std::vector<unsigned>& cps) {
  for(size_t i=0;i<text.size();) {
    unsigned a=(unsigned char)text[i++],cp;int rest;
    if(a<128){cp=a;rest=0;}else if(a>=0xc2 && a<0xe0){cp=a&31;rest=1;}
    else if(a<0xf0 && a>=0xe0){cp=a&15;rest=2;}
    else if(a>=0xf0 && a<=0xf4){cp=a&7;rest=3;}else return false;
    if(i+rest>text.size())return false;
    for(int j=0;j<rest;++j){unsigned b=(unsigned char)text[i++];if((b&0xc0)!=0x80)return false;cp=(cp<<6)|(b&63);}
    if((rest==1 && cp<128) || (rest==2 && cp<2048) || (rest==3 && cp<65536) || cp>0x10ffff || (cp>=0xd800 && cp<=0xdfff))return false;
    cps.push_back(cp);
  }
  return true;
}
static bool toneMark(unsigned cp,int& tone) {
  int t=cp==0x300?1:cp==0x301?2:cp==0x309?3:cp==0x303?4:cp==0x323?5:0;
  if(!t)return false;tone=t;return true;
}
static bool vowel(unsigned cp) {
  return cp=='a'||cp=='e'||cp=='i'||cp=='o'||cp=='u'||cp=='y'||cp==0x103||cp==0xe2||cp==0xea||cp==0xf4||cp==0x1a1||cp==0x1b0;
}
static unsigned fold(unsigned cp,int& tone) {
  if(cp>='A' && cp<='Z')return cp+32;
  if(cp==0x110)return 0x111;
  size_t lo=0,hi=sizeof(FOLDS)/sizeof(FOLDS[0]);
  while(lo<hi){size_t m=(lo+hi)/2;if(FOLDS[m].cp<cp)lo=m+1;else hi=m;}
  if(lo<sizeof(FOLDS)/sizeof(FOLDS[0]) && FOLDS[lo].cp==cp){if(FOLDS[lo].tone)tone=FOLDS[lo].tone;return FOLDS[lo].base;}
  return cp;
}
struct Mapping {const char* text;int value;};
static const Mapping nuclei[]={{"a",0},{"ă",1},{"â",2},{"e",3},{"ê",4},{"i",5},{"y",5},{"o",6},{"ô",7},{"ơ",8},{"u",9},{"ư",10},{"oo",14},{"iê",11},{"yê",11},{"ia",11},{"ya",11},{"uô",12},{"ua",12},{"ươ",13},{"ưa",13}};
static int nucleus(const std::string& s){for(const auto& v:nuclei)if(s==v.text)return v.value;return -1;}
static int group(const std::string& s,bool w,int& medial) {
  if(w){medial=1;return nucleus(s);}
  const Mapping glides[]={{"oa",0},{"oă",1},{"oe",3},{"uâ",2},{"uê",4},{"uy",5},{"uơ",8},{"uyê",11},{"uya",11}};
  for(const auto& v:glides)if(s==v.text){medial=1;return v.value;}
  medial=0;return nucleus(s);
}
static bool categories(const std::vector<unsigned>& raw,int16_t* out) {
  int tone=0;std::vector<unsigned> cps;
  for(unsigned input:raw) {
    int t=0;if(toneMark(input,t)){if(tone && tone!=t)return false;tone=t;continue;}
    if(input==0x302 || input==0x306 || input==0x31b) {
      if(cps.empty())return false;unsigned& b=cps.back();
      if(input==0x302 && b=='a')b=0xe2;else if(input==0x302 && b=='e')b=0xea;else if(input==0x302 && b=='o')b=0xf4;
      else if(input==0x306 && b=='a')b=0x103;else if(input==0x31b && b=='o')b=0x1a1;else if(input==0x31b && b=='u')b=0x1b0;else return false;
      continue;
    }
    unsigned cp=fold(input,t);
    if(t){if(tone && tone!=t)return false;tone=t;}
    if(!vowel(cp) && !(cp<128 && strchr("bcdghklmnpqrstvx",cp)) && cp!=0x111)return false;
    cps.push_back(cp);
  }
  std::string s;for(unsigned cp:cps)s+=utf8(cp);if(s.empty())return false;
  int onset=0,coda=0,medial=0;bool w=false;
  if(starts(s,"gi")) {
    onset=10;size_t pos=2;unsigned next=pos<s.size()?(unsigned char)s[pos]:0;
    // Split next Unicode character to distinguish ê from other vowels.
    std::vector<unsigned> tail;decode(s.substr(2),tail);
    if(!tail.empty() && vowel(tail[0]) && tail[0]!=0xea)s=s.substr(2);else s=s.substr(1);
    (void)next;
  } else if(starts(s,"qu")) {
    onset=24;
    if(starts(s.substr(2),"ô"))s=s.substr(1);else{s=s.substr(2);w=true;}
  } else {
    const Mapping onsets[]={{"ngh",20},{"ng",20},{"gh",21},{"kh",19},{"nh",16},{"ph",3},{"th",6},{"tr",15},{"ch",14},{"b",1},{"c",18},{"k",18},{"d",9},{"đ",7},{"g",21},{"h",22},{"l",17},{"m",2},{"n",8},{"p",23},{"r",11},{"s",13},{"t",5},{"v",4},{"x",12}};
    for(const auto& v:onsets)if(starts(s,v.text)){onset=v.value;s=s.substr(strlen(v.text));break;}
  }
  const Mapping codas[]={{"ng",3},{"nh",4},{"ch",8},{"c",7},{"m",1},{"n",2},{"p",5},{"t",6}};
  for(const auto& v:codas)if(ends(s,v.text) && s.size()>strlen(v.text)){coda=v.value;s.resize(s.size()-strlen(v.text));break;}
  int nuc=group(s,w,medial);
  if(nuc<0 && !coda && s.size()>=2 && strchr("iyou",s.back())) {
    char end=s.back();nuc=group(s.substr(0,s.size()-1),w,medial);
    if(nuc>=0){coda=end=='i'||end=='y'?9:10;if(nuc==0 && (end=='y'||end=='u'))nuc=1;}
  }
  bool allowedW=nuc==0||nuc==1||nuc==2||nuc==3||nuc==4||nuc==5||nuc==8||nuc==11;
  if(nuc<0 || (medial && !allowedW) || (coda>=5 && coda<=8 && tone!=2 && tone!=5))return false;
  out[0]=onset;out[1]=medial;out[2]=nuc;out[3]=coda;out[4]=tone;out[5]=1;out[6]=0;return true;
}
static const char* digits[]={"không","một","hai","ba","bốn","năm","sáu","bảy","tám","chín"};
static std::string two(unsigned n) {
  if(n<10)return digits[n];unsigned t=n/10,u=n%10;
  std::string out=t==1?"mười":std::string(digits[t])+" mươi";
  if(u)out+=" "+std::string(u==1 && t>1?"mốt":u==4 && t>1?"tư":u==5?"lăm":digits[u]);return out;
}
static std::string three(unsigned n,bool inner) {
  if(n<100 && !inner)return two(n);
  std::string out=std::string(digits[n/100])+" trăm";unsigned r=n%100;
  if(r)out+=r<10?" linh "+std::string(digits[r]):" "+two(r);return out;
}
static std::string number(unsigned n) {
  if(!n)return digits[0];std::string out;bool inner=false;
  const unsigned sizes[]={1000000,1000,1};const char* scales[]={" triệu"," nghìn",""};
  for(int k=0;k<3;++k){unsigned group=n/sizes[k];n%=sizes[k];if(group){if(!out.empty())out+=' ';out+=three(group,inner)+scales[k];inner=true;}}
  return out;
}
static bool appendWord(const std::vector<unsigned>& word,Ids& ids,std::string& error);
static bool appendReading(const std::string& reading,Ids& ids,std::string& error) {
  std::vector<unsigned> cps,word;decode(reading,cps);
  for(unsigned cp:cps){if(cp==' '){if(!word.empty() && !appendWord(word,ids,error))return false;word.clear();}else word.push_back(cp);}
  return word.empty() || appendWord(word,ids,error);
}
static bool appendWord(const std::vector<unsigned>& word,Ids& ids,std::string& error) {
  int16_t cats[7];
  if(categories(word,cats)){ids.insert(ids.end(),cats,cats+7);return true;}
  std::string lower;for(unsigned cp:word){int tone=0;lower+=utf8(fold(cp,tone));}
  struct Reading {const char* word;const char* speech;};
  const Reading loans[]={{"ok","ô kê"},{"okay","ô kê"},{"email","i meo"},{"online","on lai"},{"offline","óp lai"},{"video","vi đê ô"},{"internet","in tơ nét"},{"wifi","oai phai"},{"app","áp"},{"website","oép sai"},{"web","oép"},{"facebook","phây búc"},{"youtube","diu túp"},{"zalo","da lô"},{"google","gu gồ"},{"iphone","ai phôn"},{"laptop","láp tóp"},{"file","phai"},{"covid","cô vít"}};
  for(const auto& v:loans)if(lower==v.word)return appendReading(v.speech,ids,error);
  const char* letters[]={"a","bê","xê","dê","e","ép","giê","hát","i","gi","ca","e lờ","em mờ","en nờ","o","pê","quy","e rờ","ét xì","tê","u","vê","vê kép","ích xì","i dài","dét"};
  bool added=false;
  for(unsigned raw:word){int tone=0;unsigned cp=fold(raw,tone);const char* reading=cp>='a'&&cp<='z'?letters[cp-'a']:cp==0x111?"đê":cp==0x103?"á":cp==0xe2?"ớ":cp==0xea?"ê":cp==0xf4?"ô":cp==0x1a1?"ơ":cp==0x1b0?"ư":nullptr;
    if(!reading){error="Ky tu khong ho tro; hay nhap tieng Viet co dau.";return false;}
    // All letter names are valid Vietnamese syllables; avoid recursive fallback.
    std::vector<unsigned> cps,piece;decode(reading,cps);
    for(size_t i=0;i<=cps.size();++i){if(i==cps.size()||cps[i]==' '){if(!piece.empty() && categories(piece,cats)){ids.insert(ids.end(),cats,cats+7);added=true;}piece.clear();}else piece.push_back(cps[i]);}
  }
  return added;
}

bool tokenize(const std::string& text,Ids& ids,std::string& error) {
  ids.clear();error.clear();std::vector<unsigned> cps,word;
  if(!decode(text,cps)){error="Van ban UTF-8 khong hop le.";return false;}
  auto flush=[&]()->bool{if(word.empty())return true;bool result=appendWord(word,ids,error);word.clear();return result;};
  int pending=0;
  for(size_t i=0;i<cps.size();++i) {
    unsigned cp=cps[i];
    if(cp>='0' && cp<='9') {
      if(!flush())return false;
      std::string raw;uint64_t n=0;
      while(i<cps.size() && cps[i]>='0' && cps[i]<='9'){raw+=char(cps[i]);n=n*10+cps[i]-'0';++i;if(n>999999999){error="So qua lon; hay viet so bang chu.";return false;}}
      if(i+1<cps.size() && (cps[i]=='.' || cps[i]==',' || cps[i]==':') && cps[i+1]>='0' && cps[i+1]<='9'){
        error="So thap phan/ngay gio: hay viet bang chu trong ban test nay.";return false;
      }
      --i;std::string reading;
      if(raw.size()>1 && raw[0]=='0'){for(char digit:raw){if(!reading.empty())reading+=' ';reading+=digits[digit-'0'];}}
      else reading=number(unsigned(n));
      if(!appendReading(reading,ids,error))return false;continue;
    }
    bool asciiLetter=(cp>='a'&&cp<='z')||(cp>='A'&&cp<='Z');
    bool viet=cp==0x110||cp==0x111||cp==0x302||cp==0x306||cp==0x31b;
    int tone=0;unsigned base=fold(cp,tone);viet|=vowel(base)||toneMark(cp,tone);
    if(asciiLetter || viet){
      word.push_back(cp);continue;
    }
    if(!flush())return false;
    if(pending && !ids.empty()){ids[6]=pending;pending=0;}
    if(cp==' '||cp=='\r'||cp=='\n'||cp=='\t')continue;
    if((cp=='-' || cp==0x2212) && i+1<cps.size() && cps[i+1]>='0' && cps[i+1]<='9'){
      error="So am: hay viet bang chu trong ban test nay.";return false;
    }
    if(cp=='@'||cp=='$'||cp=='%'||cp=='/'||cp=='=' || cp>0xffff){error="Ngay/gio/tien/ky hieu: hay viet bang chu trong ban test nay.";return false;}
    int punctuation=cp=='?'?3:cp=='!'?4:cp==','?1:cp=='.'?2:5;
    if(ids.empty())pending=punctuation;
    else {
      size_t pos=ids.size()-7;
      if(cp=='.'||cp=='!'||cp=='?')ids[pos+5]=3;
      else if(cp==','||cp==';'||cp==':')ids[pos+5]=2;
      int old=ids[pos+6];
      if(punctuation==3 || (old!=3 && punctuation==4) || (old!=3&&old!=4&&punctuation==1) || !old || old==5)ids[pos+6]=punctuation;
    }
  }
  if(!flush())return false;
  if(pending && !ids.empty())ids[6]=pending;
  if(ids.empty()){error="Chua co van ban de doc.";return false;}
  if(ids.size()/7>MAX_SYLLABLES){error="Toi da 32 am tiet. Hay chia cau ngan hon.";ids.clear();return false;}
  return true;
}
}
