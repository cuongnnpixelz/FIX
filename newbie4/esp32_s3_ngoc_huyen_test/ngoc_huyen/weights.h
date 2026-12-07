#pragma once
namespace TiHonWeights {
struct Tensor { const char* name; const float* values; int count; };
const float* get(const char* name);
}
