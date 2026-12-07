#include "../testmic/tft_protocol.h"
#include "../testmic/tft_runtime.h"
#include <algorithm>
#include <atomic>
#include <cassert>
#include <fstream>
#include <iostream>
#include <iterator>
#include <vector>
using std::min;
using std::max;
using tftstream::Result;

std::vector<uint8_t> packet(uint32_t session, uint32_t frame, uint16_t index = 0,
                            uint32_t size = 5000, uint16_t chunk = 4096) {
  const size_t count = (size + chunk - 1) / chunk;
  const size_t length = size_t(index) + 1 == count ? size - size_t(index) * chunk : chunk;
  std::vector<uint8_t> p(20 + length, 0x63);
  auto put = [&](int offset, uint32_t value, int bytes) {
    for (int i = 0; i < bytes; i++) p[offset + i] = uint8_t(value >> (i * 8));
  };
  p[0] = 0x54; p[1] = 0x46; p[2] = 2; p[3] = 1;
  put(4, frame, 4); put(8, index, 2); put(10, count, 2); put(12, size, 4); put(16, session, 4);
  return p;
}

void protocolTests(const char* browserFixture) {
  uint8_t data[65536 + 2]{}; data[65536] = 0xab; data[65537] = 0xcd;
  tftstream::Receiver rx; rx.data = data;
  auto feed = [&](const std::vector<uint8_t>& p, uint32_t now = 1) { return rx.accept(p.data(), p.size(), now); };
  assert(feed(packet(1, 1)) == Result::Ignored);
  assert(rx.start(1, 4096));
  assert(feed(packet(2, 1)) == Result::Ignored);
  assert(feed(packet(1, 1, 1)) == Result::Error);
  assert(feed(packet(1, 1)) == Result::Partial);
  assert(feed(packet(1, 2, 1)) == Result::Error);
  assert(rx.expected == 0);
  assert(feed(packet(1, 2)) == Result::Partial);
  assert(feed(packet(1, 2, 1)) == Result::Complete);
  assert(rx.busy);
  std::vector<uint8_t> snapshot(data, data + 5000);
  assert(feed(packet(1, 3)) == Result::Error);
  assert(std::equal(snapshot.begin(), snapshot.end(), data));
  rx.stop(); assert(rx.busy); assert(!rx.start(2, 4096));
  assert(feed(packet(1, 4)) == Result::Ignored);
  rx.release(); assert(rx.start(2, 4096));
  assert(feed(packet(2, 1)) == Result::Partial); // reset frame ID in a fresh session
  assert(!rx.expire(1000)); assert(rx.expire(1600));
  assert(rx.expected == 0 && !rx.busy);
  assert(feed(packet(2, 1, 1)) == Result::Error); // late tail cannot restart
  auto malformed = packet(2, 2); malformed[10] = 0;
  assert(feed(malformed) == Result::Error);
  malformed = packet(2, 2); malformed[14] = 2;
  assert(feed(malformed) == Result::Error);
  malformed = packet(2, 2); malformed.pop_back();
  assert(feed(malformed) == Result::Error);
  malformed = packet(2, 2); malformed[3] = 2;
  assert(feed(malformed) == Result::Error);
  malformed.resize(4); assert(feed(malformed) == Result::Error);
  assert(feed(packet(2, 3, 0, 65536)) == Result::Partial);
  for (int i = 1; i < 16; i++) assert(feed(packet(2, 3, i, 65536)) == (i == 15 ? Result::Complete : Result::Partial));
  assert(data[65536] == 0xab && data[65537] == 0xcd);
  rx.release(); rx.data = nullptr; assert(!rx.start(3, 4096));
  assert(feed(packet(2, 4)) == Result::Error);
  rx.stop(); rx.data = data;
  std::ifstream file(browserFixture, std::ios::binary);
  std::vector<uint8_t> bytes((std::istreambuf_iterator<char>(file)), {});
  assert(bytes.size() == 5040);
  assert(rx.start(tftstream::le32(bytes.data() + 16), 4096));
  assert(rx.accept(bytes.data(), 4116, 1) == Result::Partial);
  assert(rx.accept(bytes.data() + 4116, bytes.size() - 4116, 2) == Result::Complete);
  for (int i = 0; i < 5000; i++) assert(data[i] == i % 251);
  std::cout << "PASS native receiver: browser wire compatibility, ordering, bounds, timeout, ownership, restart, missing buffer\n";
}

// Compile the actual sketch renderer against deterministic decoder/SPI doubles.
#define TFT_WIDTH 320
#define TFT_HEIGHT 240
uint32_t micros() { static uint32_t ticks = 0; return ++ticks; }
uint32_t millis() { return micros() / 1000; }
void taskYIELD() {}
tftstream::Receiver tftReceiver;
std::atomic<uint32_t> tftRenderSession{1};
uint16_t stripe[320 * 16];
uint16_t* tftStripe = stripe;
struct FakeDecoder {
  int width = 320, height = 240, MCUWidth = 16, MCUHeight = 16, MCUSPerRow = 20, MCUSPerCol = 15;
  int MCUx = 0, MCUy = 0, next = 0, failAfter = 300;
  bool initOk = true;
  uint16_t pixels[256]{};
  uint16_t* pImage = pixels;
  bool decodeArray(const uint8_t*, size_t) { next = 0; return initOk; }
  int read() {
    if (next >= failAfter) return 0;
    MCUx = next % MCUSPerRow; MCUy = next / MCUSPerRow;
    for (int y = 0; y < 16; y++) for (int x = 0; x < 16; x++)
      pixels[y * 16 + x] = uint16_t((MCUy * 16 + y) * 320 + MCUx * 16 + x);
    next++; return 1;
  }
  void abort() {}
} JpegDec;
struct FakeTft {
  int w = 320, h = 240, windows = 0, writes = 0;
  bool writing = false;
  std::vector<uint16_t> displayed;
  int width() { return w; } int height() { return h; }
  void startWrite() { writing = true; }
  void endWrite() { writing = false; }
  void setAddrWindow(int, int, int, int) { windows++; }
  void writePixels(uint16_t* p, size_t n) { writes++; displayed.insert(displayed.end(), p, p + n); }
} tft;
#include "renderer-under-test.h"

void renderTests() {
  uint8_t jpeg[]{0xff, 0xd8, 0xff, 0xd9}; tftReceiver.data = jpeg;
  TftJob job{1, 1, sizeof(jpeg), 0};
  auto result = renderTftJpeg(job);
  assert(result.success && !tft.writing && tft.windows == 1 && tft.writes == 15);
  assert(tft.displayed.size() == 320 * 240);
  for (size_t i = 0; i < tft.displayed.size(); i++) assert(tft.displayed[i] == uint16_t(i));
  tft = {}; tft.w = 240; tft.h = 320;
  assert(renderTftJpeg(job).success);
  for (int y = 0; y < 240; y++) for (int x = 0; x < 240; x++)
    assert(tft.displayed[y * 240 + x] == uint16_t(y * 320 + x));
  JpegDec.initOk = false; assert(!renderTftJpeg(job).success);
  JpegDec.initOk = true; JpegDec.failAfter = 12;
  assert(!renderTftJpeg(job).success && !tft.writing);
  JpegDec.failAfter = 300; JpegDec.width = 640;
  assert(!renderTftJpeg(job).success); JpegDec.width = 320;
  jpeg[3] = 0; assert(!renderTftJpeg(job).success); jpeg[3] = 0xd9;
  tftRenderSession.store(2); assert(!renderTftJpeg(job).success);
  std::cout << "PASS actual renderer with mocks: complete/failed/truncated decode, pixel order, portrait clipping, one window, cancellation\n";
}
int main(int argc, char** argv) { assert(argc == 2); protocolTests(argv[1]); renderTests(); }
