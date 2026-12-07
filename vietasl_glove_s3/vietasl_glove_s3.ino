#include <Arduino.h>
#include "combined.h"

void setup() {
  setCpuFrequencyMhz(240);
  Serial.begin(115200);
  Glove::start();
  VietAsl::begin();
}

void loop() {
  VietAsl::poll();
  delay(1);
}
