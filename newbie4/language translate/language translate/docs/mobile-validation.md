# Mobile web fixes and validation

Validated on 2026-11-18 using Chromium (installed Chrome) and Playwright WebKit on Windows.
This exercises the browser engine and touch viewport, not a physical iPhone, its GPU,
Safari chrome, microphone permissions, or the ESP32/TFT hardware.

## Microphone session regression (2026-11-19)

### Current iPhone/iPad mode: direct, continuous microphone

Tap the page microphone once and speak directly; the page no longer focuses the
text input or opens keyboard dictation. iPhone/iPad use continuous browser speech
recognition. Each final utterance starts translation immediately, while preserving
the same recognition session during translation and signing. A pause between
utterances does not call `stop()`. Tap the microphone again to stop. Language
changes, other input sources, the stop button, and hiding/leaving the page cancel
recognition. Playback completion does not clear the active mic indicator.

Final result indexes are tracked so duplicate callbacks do not replay an utterance,
while repeating the same phrase at a new index still works. When recognition ends,
only pending interim text can be delivered; previous final results are not repeated.
There is no automatic restart loop. A silent iOS start times out after 15 seconds;
results refresh a 60-second idle limit. These changes avoid closing/reopening the
native session after every sentence, but cannot guarantee a fix for the underlying
[WebKit audio-session bug](https://bugs.webkit.org/show_bug.cgi?id=321436) on every
iOS version. Browser recognition is not a claim of fully offline processing.

The `micMode=record` query parameter is ignored, including in old bookmarked
links. The hidden audio-file capture input and automatic upload handler were
removed. Missing browser recognition no longer silently selects MediaRecorder.
The standalone recorder module remains explicit opt-in for module tests; the
application does not enable it. Desktop browser recognition remains available.
Local sign translation is still the default and uses the resulting text without
Gemini requests. Selecting Hybrid explicitly still sends text for gloss planning.

`npm run test:direct-mic` checks the iPhone viewport in Chromium and WebKit:
direct microphone activation without input focus, a legacy recording URL, three
utterances in one native session, duplicate/stale events, local playback, manual
stop/restart, language changes, permission failures, page exit and zero recorder
capture/transcription or Gemini gloss requests. Recognition events are mocked;
physical iPhone permission and audio capture are not verified by this test.

### Native recognition lifecycle

- In desktop single-utterance mode, recognition stops gracefully and waits for `end`
  event before delivering the transcript. Normal recognition no longer calls
  `abort()` from the result callback. See the [Web Speech API lifecycle](https://webaudio.github.io/web-speech-api/).
- The UI distinguishes listening from finishing capture. Missing start events
  time out after 12 seconds. Desktop listening is bounded to 60 seconds.
  Audio end and a second tap request a stop, with a 2-second fallback
  that retains the latest transcript if the final/end event never arrives.
- Timers are cleared on completion, cancellation and language changes; callbacks
  from an old recognizer cannot finish or stop a new session.
- Unit regressions cover repeated utterances (including the same phrase), delayed
  results, missing events, permission errors and language changes. The mobile
  browser suite repeats microphone input and checks the button, subtitles and
  playback using mocked recognition events. Physical iPhone audio still requires
  a manual check: reload the HTTPS page, tap mic and say a phrase, wait for its
  animation, then repeat with three different phrases and the first phrase again.
  Do not tap again between phrases on iPhone: the mic stays on until stopped.
  Also test tapping mic a second time to stop the session manually.

## Changes

- Mobile and touch landscape layouts reserve separate rows for the avatar, gloss,
  camera controls, reference poses and subtitles. The page has no horizontal overflow.
- Text inputs use 16px type; main buttons have 44px touch targets. Safe-area padding,
  scrollable dialogs, and vertical swiping over the 3D canvas support mobile use.
- ESP32/TFT settings are collapsible and readable, including the entire IP address.
  Opening the page no longer attempts to connect automatically. HTTPS shows an
  explanation instead of repeatedly trying an insecure ESP32 WebSocket.
- A mobile copy of Vest is 7,961,600 bytes instead of 49,224,680 bytes. Textures are
  capped at 1024px, preserving the original geometry, skeleton, and animation data.
  Mobile rendering uses at most 1.5 DPR and no shadow maps. This reduces texture/GPU
  memory pressure; it is not proof of the original iPhone's exact black-avatar cause.
- The viewport displays Vest once its asset loads. A failed download offers a retry.
  The animation rig stays outside the scene while driving Vest's joints.
- On a phone using a plain HTTP Wi-Fi address, the microphone button focuses the
  text field for keyboard dictation. Tap the keyboard microphone, speak, then send.
  Direct browser recognition remains available on supported HTTPS pages.
- Default translation stays local until Hybrid is selected. Returning to local
  restores VSL for Vietnamese and ASL for English. Hidden Gemini controls no longer
  make local mode look like an active remote connection.
- Hybrid distinguishes proxy HTML, HTTP failures, network failures, timeout and
  user cancellation. Requests have a bounded wait. Connection checks cannot overwrite
  a newer translation result. Cancelling a request prevents stale playback.

## Reproduce tests

### Direct phone microphone without installing a certificate

With `cloudflared` on PATH, build the app, serve `dist` on the Wi-Fi interface
with Vite preview, then run `npm run mobile:mic` in a separate terminal.
Open `/mobile-mic.html` on that **LAN preview address** in Safari, or tap the
microphone on the LAN homepage. Confirm to open the temporary HTTPS edition,
tap the microphone again, and grant the browser's microphone/speech permission.
The HTTPS edition serves the built UI and assets after pairing and uses local
translation. The tunnel does not proxy the development server or the Hybrid API.
Leave both processes running while using the phone. Stop the tunnel with Ctrl+C.
After rebuilding, restart the launcher to generate the pairing page for the new build.

```powershell
npm install
npx playwright install webkit
npm run dev
# In another terminal:
npm test
npm run test:mobile
npm run build
```

The browser suite requires installed Chrome and Playwright WebKit. It covers widths
320, 375, 390, 414, 768, 844 (landscape), and 1440; local translation, language changes,
pause/resume/replay/stop, camera angles, speed, reference poses, both dialogs, TFT
preview controls, theme/presentation modes, mocked Hybrid success/failure/cancellation,
unavailable speech recognition, and failed avatar loading. Browser tests mock Gemini
and do not generate provider charges. Screenshots and layout metrics go to
`artifacts/mobile/` (gitignored).

`QA_URL` can target a running tunnel; `QA_ENGINES=chromium` runs only Chrome.
Separately, the existing Cloudflare tunnel was checked against the live API: a short
greeting returned HTTP 200 with four tokens in approximately 2.5 seconds. Invalid
input correctly returned HTTP 400 JSON. External connectivity can change later.

## Rebuild the mobile asset

`scripts/optimize-mobile-avatar.mjs` repacks the existing local `public/vest.glb`
using browser canvas to downsample embedded textures; it downloads no assets and
does not change the source file. Start a headless Chrome debugging session on port
9225 with an isolated profile and a local page, then run the script. The checked-in
`public/vest-mobile.glb` is already generated, so normal builds do not require this step.
