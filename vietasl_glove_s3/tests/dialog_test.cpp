#include "../dialog.h"
#include <cassert>
#include <iostream>

using namespace Dialog;

void independentRecognitionAndAudio() {
  Session session;
  session.glove(Phase::Ready);
  assert(session.start(Phase::Board, 100));
  const auto id = session.boardMic();
  assert(session.beginRecording(id, 150));
  assert(session.claimGesture());
  assert(session.enqueueSpeech("Cau 1", true));
  session.glove(Phase::Ready);
  Utterance item;
  assert(!session.takeSpeech(item, 200));
  assert(!session.holdSpeaker(11, 200));
  assert(session.view(200).mic == Mic::Recording);
  assert(session.advance(id, Phase::Board, Phase::Processing, 300));
  assert(session.takeSpeech(item, 301));
  assert(item.text == "Cau 1");
  assert(session.transcribing(id, 350));
  assert(!session.acceptTranscript(id + 1, 350));
  assert(session.acceptTranscript(id, 350));
  assert(!session.acceptTranscript(id, 351));
  assert(session.advance(id, Phase::Processing, Phase::Avatar, 370));
  assert(session.claimGesture());
  assert(session.streamsAvatar());
  assert(session.enqueueSpeech("Cau 2", true));
  session.finishSpeech(item.id + 1, true, 401);
  assert(session.view(401).speaker == Speaker::Speaking);
  session.finishSpeech(item.id, true, 401);
  assert(session.view(800).speaker == Speaker::Cooldown);
  assert(session.takeSpeech(item, 801));
  assert(item.text == "Cau 2");
  assert(session.end(id, false, true));
  assert(!session.streamsAvatar()); // A glove result arrived while the avatar owned the display.
  assert(session.view(802).glove == Phase::Signing);
}

void boundedQueueAndHolds() {
  Session session;
  session.glove(Phase::Ready);
  assert(session.holdSpeaker(1, 100));
  assert(session.holdSpeaker(1, 200));
  assert(!session.holdSpeaker(2, 300));
  assert(!session.start(Phase::Board, 300));
  assert(session.start(Phase::Browser, 300, false));
  for (size_t i = 0; i < SpeechQueueSize; ++i) assert(session.enqueueSpeech(std::to_string(i), true));
  assert(!session.enqueueSpeech("overflow", true));
  assert(session.view(301).dropped == 1);
  assert(session.view(301).last == "overflow");
  Utterance item;
  session.releaseSpeaker(2);
  assert(!session.takeSpeech(item, 301));
  auto now = 200 + SpeakerHoldMs;
  uint32_t previousId = 0;
  for (size_t i = 0; i < SpeechQueueSize; ++i) {
    assert(session.takeSpeech(item, now));
    assert(item.id > previousId && item.text == std::to_string(i));
    previousId = item.id;
    session.finishSpeech(item.id, true, now);
    assert(!session.takeSpeech(item, now + SpeakerCooldownMs - 1));
    now += SpeakerCooldownMs;
  }
  assert(!session.takeSpeech(item, now));
}

void distinctTimeoutsAndDisconnect() {
  Session session;
  session.glove(Phase::Ready);
  assert(session.start(Phase::Board, 1));
  const auto idle = session.boardMic();
  assert(session.expire(VoiceStartMs) == Expiry::None);
  assert(session.expire(VoiceStartMs + 1) == Expiry::VoiceStart);
  assert(!session.beginRecording(idle, VoiceStartMs + 2));

  assert(session.start(Phase::Board, 20));
  auto id = session.boardMic();
  assert(session.beginRecording(id, 21));
  assert(session.expire(21 + RecordingBudgetMs) == Expiry::Recording);

  assert(session.start(Phase::Board, 40));
  id = session.boardMic();
  assert(session.beginRecording(id, 41));
  assert(session.advance(id, Phase::Board, Phase::Processing, 42));
  assert(session.expire(42 + SttBudgetMs) == Expiry::Stt);
  assert(!session.acceptTranscript(id, 43 + SttBudgetMs));

  assert(session.start(Phase::Processing, 100));
  assert(session.expire(100 + TranslationBudgetMs) == Expiry::Translation);
  assert(session.start(Phase::Browser, 100));
  assert(session.expire(100 + BrowserBudgetMs) == Expiry::Browser);
  assert(session.start(Phase::Processing, 100));
  id = session.view(100).turn;
  assert(session.advance(id, Phase::Processing, Phase::Avatar, 101));
  for (uint32_t now = 1000; now <= 90000; now += 1000) {
    assert(session.expire(now) == Expiry::None);
    session.frameDrawn(now);
  }
  assert(session.expire(90000 + DisplayIdleMs) == Expiry::Display);

  assert(session.start(Phase::Board, 200000));
  id = session.boardMic();
  assert(session.beginRecording(id, 200001));
  assert(session.advance(id, Phase::Board, Phase::Processing, 200002));
  assert(session.claimGesture());
  assert(session.enqueueSpeech("Offline", true));
  session.disconnect();  // Shared by Wi-Fi failure and WebSocket disconnect.
  assert(session.view(200003).glove == Phase::Signing);
  assert(!session.acceptTranscript(id, 200003));
  assert(session.view(200003).mic == Mic::Idle);
  Utterance item;
  assert(session.takeSpeech(item, 200003) && item.text == "Offline");
}

void legacyBrowserReservesAudioOnlyUntilProcessing() {
  Session session;
  session.glove(Phase::Ready);
  assert(session.start(Phase::Browser, 1));
  assert(session.claimGesture());
  assert(session.enqueueSpeech("Legacy", true));
  Utterance item;
  assert(!session.takeSpeech(item, 2));
  assert(session.advance(session.view(2).turn, Phase::Browser, Phase::Processing, 3));
  assert(session.takeSpeech(item, 4));
}

void displayMatchesTheUtteranceCurrentlyPlaying() {
  Session session;
  session.glove(Phase::Ready);
  assert(session.enqueueSpeech("First", true));
  Utterance item;
  assert(session.takeSpeech(item, 1));
  assert(session.enqueueSpeech("Second", true));
  assert(session.view(2).last == "First");
  session.finishSpeech(item.id, true, 3);
  assert(session.view(4).last == "First");
  assert(session.view(3 + GloveResultMs).last == "Second");
}

int main() {
  independentRecognitionAndAudio();
  boundedQueueAndHolds();
  distinctTimeoutsAndDisconnect();
  legacyBrowserReservesAudioOnlyUntilProcessing();
  displayMatchesTheUtteranceCurrentlyPlaying();
  std::cout << "5 firmware coordination scenarios passed\n";
}
