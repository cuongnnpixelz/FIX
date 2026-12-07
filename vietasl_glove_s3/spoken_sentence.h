#pragma once
#include "model.h"
#include <string>
inline std::string spokenSentence(const int* words,int n) {
  // Indexed in the exported manifest's class order.
  static const char* const vi[]={u8"ăn",
    u8"bạn",
    u8"buồn bã",
    u8"cảm ơn",
    u8"chào",
    u8"đang làm",
    u8"đi đâu",
    u8"gì",
    u8"khỏe",
    u8"",
    u8"ở đâu",
    u8"tên",
    u8"thích",
    u8"tôi",
    u8"tôi cần giúp đỡ",
    u8"tôi có thể giúp gì cho bạn",
    u8"tuyệt vời"};
  static_assert(sizeof(vi)/sizeof(*vi)==GloveModel::CLASS_COUNT,"Label count");
  if(n==2 && words[0]==13 && words[1]==11) return u8"tôi tên là";
  if(n==3 && words[0]==13 && words[1]==3 && words[2]==1) return u8"tôi cảm ơn bạn";
  if(n==2 && words[0]==1 && words[1]==8) return u8"bạn khỏe không";
  if(n==2 && words[0]==13 && words[1]==8) return u8"tôi khỏe";
  if(n==2 && words[0]==13 && words[1]==0) return u8"tôi đang ăn";
  if(n==1 && words[0]==4) return u8"xin chào";
  if(n==2 && words[0]==1 && words[1]==6) return u8"bạn đi đâu vậy";
  if(n==2 && words[0]==1 && words[1]==16) return u8"bạn thật tuyệt vời";
  std::string text;
  for(int i=0;i<n;++i){ if(i) text+=' '; text+=vi[words[i]]; }
  return text;
}
