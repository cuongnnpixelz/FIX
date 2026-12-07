#pragma once
#include <stdint.h>
#include <stddef.h>
#include <string.h>

namespace tftstream {
constexpr uint8_t VERSION = 2;
constexpr size_t HEADER_SIZE = 20;
constexpr size_t MAX_JPEG = 65536;
constexpr uint16_t MAX_CHUNK = 4096; // payload; WebSocket message includes HEADER_SIZE
inline uint16_t le16(const uint8_t* p) { return uint16_t(p[0]) | (uint16_t(p[1]) << 8); }
inline uint32_t le32(const uint8_t* p) { return uint32_t(le16(p)) | (uint32_t(le16(p + 2)) << 16); }
enum class Result { Ignored, Partial, Complete, Error };

// All methods run on the WebSocket/loop task. The render task only borrows data
// after Complete; only release() (after its completion event) returns ownership.
class Receiver {
 public:
  uint8_t* data = nullptr;
  bool active = false, busy = false;
  uint32_t session = 0, frame = 0, size = 0, bytes = 0, lastChunkAt = 0;
  uint16_t chunkSize = MAX_CHUNK, expected = 0, chunks = 0;
  const char* error = nullptr;
  uint32_t errorFrame = 0;

  bool start(uint32_t id, uint16_t payloadSize) {
    if (busy || !data || !id || payloadSize < 256 || payloadSize > MAX_CHUNK) return false;
    session = id; chunkSize = payloadSize; active = true; frame = 0;
    clearPartial();
    return true;
  }
  void clearPartial() { bytes = 0; expected = 0; size = 0; chunks = 0; }
  void stop() { active = false; clearPartial(); } // never releases the render buffer
  void release() { busy = false; clearPartial(); }
  Result reject(const char* reason, uint32_t id) {
    error = reason; errorFrame = id;
    if (!busy) clearPartial();
    return Result::Error;
  }
  bool expire(uint32_t now, uint32_t timeout = 1500) {
    if (!busy && expected && uint32_t(now - lastChunkAt) >= timeout) {
      reject("CHUNK_TIMEOUT", frame);
      return true;
    }
    return false;
  }
  Result accept(const uint8_t* p, size_t length, uint32_t now) {
    if (!active) return Result::Ignored;
    if (length < HEADER_SIZE) return reject("SHORT_HEADER", frame);
    const uint32_t id = le32(p + 4);
    if (p[0] != 0x54 || p[1] != 0x46 || p[2] != VERSION || p[3] != 1)
      return reject("BAD_HEADER", id);
    if (le32(p + 16) != session) return Result::Ignored;
    if (busy) return reject("RENDER_BUSY", id);
    if (!data) return reject("NO_BUFFER", id);
    const uint16_t index = le16(p + 8), total = le16(p + 10);
    const uint32_t totalSize = le32(p + 12);
    const size_t payloadSize = length - HEADER_SIZE;
    if (!id || !totalSize || totalSize > MAX_JPEG || !total || index >= total ||
        total != (totalSize + chunkSize - 1) / chunkSize)
      return reject("BAD_SIZE", id);
    const size_t required = index + 1 == total ? totalSize - size_t(index) * chunkSize : chunkSize;
    if (payloadSize != required || payloadSize > chunkSize) return reject("BAD_CHUNK_SIZE", id);
    if (!expected) {
      if (index != 0 || id <= frame) return reject("BAD_SEQUENCE", id);
      frame = id; size = totalSize; chunks = total;
    }
    if (id != frame || index != expected || totalSize != size || total != chunks || bytes + payloadSize > size)
      return reject("BAD_SEQUENCE", id);
    memcpy(data + bytes, p + HEADER_SIZE, payloadSize);
    bytes += payloadSize; expected++; lastChunkAt = now;
    if (expected == chunks) { busy = true; return Result::Complete; }
    return Result::Partial;
  }
};
}
