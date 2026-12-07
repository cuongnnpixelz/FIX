#pragma once
#include <string>
namespace WebTft {
bool begin();
void showStatus(const char* text);
void sendGesture(const std::string& text);
}
