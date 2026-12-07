import assert from 'node:assert/strict';
import { chromium, webkit, devices } from 'playwright';
import { readFileSync } from 'node:fs';

const baseURL = process.env.QA_URL || 'http://127.0.0.1:3001';
// Live provider calls are opt-in and use a synthesized fixture, never a real mic.
const live = process.env.QA_LIVE_AUDIO === 'true';
const sample = live ? readFileSync(process.env.QA_AUDIO_FIXTURE).toString('base64') : null;
for (const [name, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  if (!(process.env.QA_ENGINES || 'chromium,webkit').split(',').includes(name)) continue;
  const browser = await engine.launch({ headless:true, ...(name === 'chromium' ? {channel:'chrome'} : {}) });
  try {
    const context = await browser.newContext({...devices['iPhone 13']});
    const page = await context.newPage();
    await page.goto(baseURL);
    if (!await page.evaluate(() => !!navigator.mediaDevices && typeof MediaRecorder !== 'undefined')) {
      console.log(`SKIP ${name}: this installed engine lacks MediaRecorder/getUserMedia; no real recording verified.`);
      continue;
    }
    const errors = [], uploads = [], replies = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', async response => {
      if (response.url().endsWith('/api/hybrid/transcribe')) replies.push({status:response.status(), body:await response.json()});
    });
    await page.addInitScript(({sample, mime}) => {
      window.qaStreams = [];
      if (mime) {
        if (!MediaRecorder.isTypeSupported(mime)) throw Error(`Unsupported test MIME: ${mime}`);
        MediaRecorder.isTypeSupported = type => type === mime;
      }
      navigator.mediaDevices.getUserMedia = async () => {
        const audio = new (window.AudioContext || window.webkitAudioContext)();
        await audio.resume();
        const destination = audio.createMediaStreamDestination();
        let source;
        if (sample) {
          const buffer = await audio.decodeAudioData(Uint8Array.from(atob(sample), char=>char.charCodeAt(0)).buffer);
          source = audio.createBufferSource(); source.buffer = buffer;
          window.qaAudioDuration = buffer.duration;
        } else {
          source = audio.createOscillator(); source.frequency.value = 440;
          window.qaAudioDuration = .6;
        }
        source.connect(destination); source.start(audio.currentTime + .15);
        const stream = destination.stream;
        window.qaStreams.push(stream);
        for (const track of stream.getTracks()) {
          const stop = track.stop.bind(track);
          track.stop = () => { stop(); source.stop(); void audio.close(); };
        }
        return stream;
      };
    }, {sample, mime:process.env.QA_AUDIO_MIME || null});
    await page.route('**/api/hybrid/transcribe', async route => {
      uploads.push(route.request().postDataJSON());
      if (live) await route.continue();
      else await route.fulfill({json:{text:'Xin chào'}});
    });
    await page.goto(baseURL + '/?phoneMic=' + (live ? 'en-US' : 'vi-VN'));
    await page.waitForFunction(() => window.signStudio?.characterAvatar, null, {timeout:60000});
    await page.locator('#stop-btn').click();
    // Test the optional recording module explicitly; production UI no longer
    // enables it on iOS or from the legacy micMode=record URL.
    await page.evaluate(() => {
      signStudio.speechHandler.preferRecording = true;
    });
    for (let i = 0; i < 3; i++) {
      await page.locator('#mic-btn').click();
      await page.waitForFunction(() => document.querySelector('#status-text').textContent.includes('ĐANG GHI ÂM'));
      assert.equal(await page.locator('#mic-btn').getAttribute('aria-pressed'), 'true');
      const seconds = await page.evaluate(() => qaAudioDuration);
      await page.waitForTimeout((seconds + .4) * 1000);
      await page.locator('#mic-btn').click();
      await page.waitForFunction(() => !signStudio.speechHandler.isListening && !signStudio.speechHandler.uploadController, null, {timeout:40000});
      assert.equal(await page.locator('#notice').textContent(), '');
      assert.equal(await page.locator('#mic-btn').getAttribute('aria-pressed'), 'false');
      assert.match(await page.locator('#speech-subtitle-box').textContent(), live ? /hello.*how are you today/i : /Xin chào/);
      assert(await page.evaluate(() => qaStreams.every(stream => stream.getTracks().every(track=>track.readyState === 'ended'))));
      assert(uploads[i].audio.length > 100);
      assert.equal(uploads[i].sourceLanguage, live ? 'en-US' : 'vi-VN');
      if (process.env.QA_AUDIO_MIME) assert(uploads[i].mimeType.startsWith(process.env.QA_AUDIO_MIME));
      console.log(`PASS ${name} recording ${i+1}: ${uploads[i].mimeType}, ${Buffer.from(uploads[i].audio,'base64').length} bytes, tracks released`);
    }
    assert.deepEqual(errors, []);
    if (live) console.log(`${name} live transcription: ${JSON.stringify(replies)}`);
  } finally { await browser.close(); }
}
