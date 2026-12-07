#pragma once
#include <vector>
#include <string>
#include <stdint.h>
#include <stdlib.h>
#ifdef ARDUINO_ARCH_ESP32
#include <esp_heap_caps.h>
#endif

namespace TiHon {
template<class T> struct PsAllocator {
  using value_type=T;
  PsAllocator()=default;
  template<class U> PsAllocator(const PsAllocator<U>&) {}
  T* allocate(size_t n) {
#ifdef ARDUINO_ARCH_ESP32
    void* p=heap_caps_malloc(n*sizeof(T),MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);
#else
    void* p=malloc(n*sizeof(T));
#endif
    if (!p && n) abort();
    return (T*)p;
  }
  void deallocate(T* p,size_t) { free(p); }
  template<class U> bool operator==(const PsAllocator<U>&)const{return true;}
  template<class U> bool operator!=(const PsAllocator<U>&)const{return false;}
};
using Floats=std::vector<float,PsAllocator<float>>;
using Ids=std::vector<int16_t>;
using Progress=void(*)(const char* stage,int step);
constexpr int CHANNELS=56, SAMPLE_RATE=24000, HOP=256, MAX_SYLLABLES=32, MAX_FRAMES=750;
bool tokenize(const std::string& text, Ids& ids,std::string& error);
bool acoustic(const int16_t* syllables,int n,Floats& head,std::vector<int>& durations,std::string& error,Progress progress=nullptr);
// Returns peak-limited float audio. Noise is generated from a reproducible seed;
// this differs from PyTorch's RNG but preserves the synthesis algorithm.
bool synthesize(const Floats& head,Floats& audio,std::string& error,Progress progress=nullptr);
}
