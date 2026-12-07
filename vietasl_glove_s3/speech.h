#pragma once
#include <string>
namespace Speech {
constexpr int DEFAULT_VOLUME_PERCENT = 20;
bool setVolume(int percent);
bool begin();
bool say(const std::string& text);
}
