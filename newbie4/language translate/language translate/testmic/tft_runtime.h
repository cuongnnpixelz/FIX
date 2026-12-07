#pragma once
#include <stdint.h>
#include <stddef.h>

struct TftJob { uint32_t session, frame; size_t size; uint8_t client; };
struct TftResult {
  TftJob job;
  bool success = false;
  uint32_t decodeUs = 0, spiUs = 0, copyUs = 0, renderUs = 0, completedAt = 0;
};
struct TftSettings { bool splash = true, invert = false; uint8_t rotation = 1; };
struct AudioLevel { float rms; bool recording; };
