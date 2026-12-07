#pragma once
#include <array>
#include <cstdint>
#include <mutex>
#include <string>
#include <utility>

namespace Dialog {
// Phase is the legacy WebSocket/TFT projection, not the recognition state.
enum class Phase { Warmup, Ready, Signing, Speaking, Browser, Board, Processing, Avatar };
enum class Mic { Idle, Waiting, Recording, Transcribing, Final };
enum class Speaker { Idle, Speaking, Cooldown };
enum class Completion { None, Glove };
enum class Expiry { None, VoiceStart, Recording, Stt, Browser, Translation, Display };
inline bool reply(Phase p) { return p >= Phase::Browser; }

constexpr uint32_t SpeakerCooldownMs = 400;
constexpr uint32_t VoiceStartMs = 8000;
constexpr uint32_t RecordMs = 12000;
constexpr uint32_t RecordingBudgetMs = RecordMs + 2000;
constexpr uint32_t SttBudgetMs = 30000;
constexpr uint32_t TranslationBudgetMs = 90000;
constexpr uint32_t BrowserBudgetMs = 120000;
constexpr uint32_t DisplayIdleMs = 15000;
constexpr uint32_t SpeakerHoldMs = 30000;
constexpr uint32_t GloveResultMs = 2500;
constexpr size_t SpeechQueueSize = 3;

struct Utterance { uint32_t id = 0; std::string text; bool show = false; };
struct View {
  Phase phase = Phase::Warmup;
  Phase glove = Phase::Warmup;
  unsigned rest = 0;
  uint32_t turn = 0, gloveId = 0, speakerId = 0, micId = 0, displayId = 0, holdId = 0;
  const char* prompt = "Giữ tay yên";
  std::string last;
  Mic mic = Mic::Idle;
  Speaker speaker = Speaker::Idle;
  bool retry = false;
  bool liveAvatar = false;
  unsigned queued = 0;
  uint32_t dropped = 0;
  Completion completed = Completion::None;
  uint32_t completedAt = 0;
};

class Session {
  mutable std::mutex mutex;
  View state;
  Phase remote = Phase::Ready;
  bool legacyBrowser = false;
  uint32_t phaseAt = 0, frameAt = 0, speakerAt = 0, holdAt = 0, displayGloveId = 0, nextSpeech = 0;
  std::array<Utterance, SpeechQueueSize> queue;
  size_t head = 0;
  bool speakerVisible = false;
  std::string speakingText;

  static uint32_t next(uint32_t& id) { if (++id == 0) ++id; return id; }
  Speaker speaker(uint32_t now) const {
    if (state.speaker == Speaker::Cooldown && now - speakerAt >= SpeakerCooldownMs) return Speaker::Idle;
    return state.speaker;
  }
  bool held(uint32_t now) const { return state.holdId && now - holdAt < SpeakerHoldMs; }
  bool captureReserved() const { return remote == Phase::Board || (remote == Phase::Browser && legacyBrowser); }
  void endRemote(bool retry, bool keepAvatar) {
    next(state.turn);
    state.liveAvatar = keepAvatar && remote == Phase::Avatar && state.glove == Phase::Ready &&
                       state.speaker != Speaker::Speaking && displayGloveId == state.gloveId;
    if (!state.liveAvatar) state.displayId = 0;
    remote = Phase::Ready;
    legacyBrowser = false;
    state.mic = Mic::Idle;
    state.micId = 0;
    state.retry = retry;
  }

 public:
  View view(uint32_t now) const {
    std::lock_guard<std::mutex> lock(mutex);
    View value = state;
    value.speaker = speaker(now);
    if (value.speaker == Speaker::Idle) value.speakerId = 0;
    if (!held(now)) value.holdId = 0;
    value.phase = reply(remote) ? remote
      : value.speaker == Speaker::Speaking && state.speakerId && speakerVisible ? Phase::Speaking : state.glove;
    if (value.phase == Phase::Speaking ||
        (value.phase == Phase::Ready && value.completed == Completion::Glove && now - value.completedAt < GloveResultMs)) {
      value.last = speakingText;
    }
    return value;
  }

  bool streamsAvatar() const { std::lock_guard<std::mutex> lock(mutex); return state.liveAvatar; }
  bool avatarOwnsDisplay() const { std::lock_guard<std::mutex> lock(mutex); return remote == Phase::Avatar; }
  bool speakerActive(uint32_t now) const {
    std::lock_guard<std::mutex> lock(mutex);
    return speaker(now) != Speaker::Idle;
  }
  uint32_t boardMic() const {
    std::lock_guard<std::mutex> lock(mutex);
    return remote == Phase::Board ? state.micId : 0;
  }

  void glove(Phase phase, unsigned rest = 0, const char* prompt = "") {
    std::lock_guard<std::mutex> lock(mutex);
    state.glove = phase;
    state.rest = rest;
    state.prompt = prompt;
    if (phase != Phase::Ready && remote != Phase::Avatar) {
      state.liveAvatar = false;
      state.displayId = 0;
    }
  }
  bool claimGesture() {
    std::lock_guard<std::mutex> lock(mutex);
    if (state.glove == Phase::Warmup) return false;
    if (state.glove == Phase::Ready) next(state.gloveId);
    state.glove = Phase::Signing;
    state.completed = Completion::None;
    if (remote != Phase::Avatar) { state.liveAvatar = false; state.displayId = 0; }
    return true;
  }

  bool enqueueSpeech(const std::string& text, bool show) {
    std::lock_guard<std::mutex> lock(mutex);
    if (state.queued == SpeechQueueSize) {
      ++state.dropped;
      if (show) { state.last = text; state.prompt = "Hàng đợi loa đầy"; state.completed = Completion::None; }
      return false;
    }
    auto& item = queue[(head + state.queued++) % SpeechQueueSize];
    item.id = next(nextSpeech);
    item.text = text;
    item.show = show;
    if (show) { state.last = text; state.completed = Completion::None; }
    return true;
  }
  bool takeSpeech(Utterance& item, uint32_t now) {
    std::lock_guard<std::mutex> lock(mutex);
    if (!state.queued || speaker(now) != Speaker::Idle || held(now) || captureReserved()) return false;
    item = std::move(queue[head]);
    head = (head + 1) % SpeechQueueSize;
    --state.queued;
    state.speaker = Speaker::Speaking;
    state.speakerId = item.id;
    speakerVisible = item.show;
    if (item.show) speakingText = item.text;
    return true;
  }
  void finishSpeech(uint32_t id, bool played, uint32_t now) {
    std::lock_guard<std::mutex> lock(mutex);
    if (state.speaker != Speaker::Speaking || state.speakerId != id) return;
    speakerAt = now;
    state.speaker = Speaker::Cooldown;
    if (!speakerVisible) return;
    state.completed = played ? Completion::Glove : Completion::None;
    state.completedAt = now;
    state.prompt = played ? "" : "Kiểm tra loa";
  }

  bool holdSpeaker(uint32_t id, uint32_t now) {
    std::lock_guard<std::mutex> lock(mutex);
    if (!id || (held(now) && state.holdId != id) || captureReserved() || speaker(now) != Speaker::Idle) return false;
    state.holdId = id;
    holdAt = now;
    return true;
  }
  void releaseSpeaker(uint32_t id) {
    std::lock_guard<std::mutex> lock(mutex);
    if (state.holdId == id) state.holdId = 0;
  }

  bool start(Phase initial, uint32_t now, bool legacy = true) {
    std::lock_guard<std::mutex> lock(mutex);
    if (reply(remote) || (initial != Phase::Board && initial != Phase::Browser && initial != Phase::Processing)) return false;
    if ((initial == Phase::Board || (initial == Phase::Browser && legacy)) &&
        (speaker(now) != Speaker::Idle || held(now))) return false;
    if (legacy && state.glove != Phase::Ready) return false;
    next(state.turn);
    state.retry = false;
    state.liveAvatar = false;
    state.displayId = 0;
    remote = initial;
    phaseAt = now;
    legacyBrowser = legacy && initial == Phase::Browser;
    if (initial == Phase::Board) { state.mic = Mic::Waiting; state.micId = state.turn; }
    return true;
  }
  bool beginRecording(uint32_t id, uint32_t now) {
    std::lock_guard<std::mutex> lock(mutex);
    if (remote != Phase::Board || state.micId != id || state.mic != Mic::Waiting || now - phaseAt >= VoiceStartMs) return false;
    state.mic = Mic::Recording;
    phaseAt = now;
    return true;
  }
  bool advance(uint32_t id, Phase from, Phase to, uint32_t now) {
    std::lock_guard<std::mutex> lock(mutex);
    if (state.turn != id || remote != from) return false;
    if (from == Phase::Board && to == Phase::Processing) {
      if (state.mic != Mic::Recording || now - phaseAt >= RecordingBudgetMs) return false;
      state.mic = Mic::Transcribing;
    } else if (from == Phase::Processing && to == Phase::Avatar) {
      if (state.mic == Mic::Transcribing) return false;
      state.liveAvatar = true;
      state.displayId = id;
      displayGloveId = state.gloveId;
      frameAt = now;
    } else if (from != Phase::Browser || to != Phase::Processing) return false;
    remote = to;
    phaseAt = now;
    return true;
  }
  bool acceptTranscript(uint32_t id, uint32_t now) {
    std::lock_guard<std::mutex> lock(mutex);
    if (remote != Phase::Processing || state.micId != id || state.mic != Mic::Transcribing || now - phaseAt >= SttBudgetMs) return false;
    state.mic = Mic::Final;
    phaseAt = now;
    return true;
  }
  void frameDrawn(uint32_t now) {
    std::lock_guard<std::mutex> lock(mutex);
    if (remote == Phase::Avatar) frameAt = now;
  }
  bool transcribing(uint32_t id, uint32_t now) const {
    std::lock_guard<std::mutex> lock(mutex);
    return remote == Phase::Processing && state.mic == Mic::Transcribing &&
           state.micId == id && now - phaseAt < SttBudgetMs;
  }
  bool end(uint32_t id, bool retry = false, bool keepAvatar = false) {
    std::lock_guard<std::mutex> lock(mutex);
    if (state.turn != id || !reply(remote)) return false;
    endRemote(retry, keepAvatar);
    return true;
  }
  Expiry expire(uint32_t now) {
    std::lock_guard<std::mutex> lock(mutex);
    if (!held(now)) state.holdId = 0;
    if (state.speaker == Speaker::Cooldown && speaker(now) == Speaker::Idle) {
      state.speaker = Speaker::Idle;
      state.speakerId = 0;
    }
    Expiry expired = Expiry::None;
    const auto elapsed = now - phaseAt;
    if (remote == Phase::Board) {
      if (state.mic == Mic::Waiting && elapsed >= VoiceStartMs) expired = Expiry::VoiceStart;
      if (state.mic == Mic::Recording && elapsed >= RecordingBudgetMs) expired = Expiry::Recording;
    } else if (remote == Phase::Browser && elapsed >= BrowserBudgetMs) expired = Expiry::Browser;
    else if (remote == Phase::Processing) {
      if (state.mic == Mic::Transcribing && elapsed >= SttBudgetMs) expired = Expiry::Stt;
      else if (elapsed >= TranslationBudgetMs) expired = Expiry::Translation;
    } else if (remote == Phase::Avatar && now - frameAt >= DisplayIdleMs) expired = Expiry::Display;
    if (expired != Expiry::None) endRemote(expired != Expiry::Display, false);
    return expired;
  }
  void disconnect() {
    std::lock_guard<std::mutex> lock(mutex);
    state.holdId = 0;
    if (reply(remote)) endRemote(false, false);
    state.liveAvatar = false;
    state.displayId = 0;
  }

};
extern Session session;
} // namespace Dialog
