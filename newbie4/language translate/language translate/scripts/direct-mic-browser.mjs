import assert from 'node:assert/strict';
import { chromium, webkit, devices } from 'playwright';

const baseURL = process.env.QA_URL || 'http://127.0.0.1:3001';
for (const [name, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  const browser = await engine.launch({headless:true, ...(name === 'chromium' ? {channel:'chrome'} : {})});
  try {
    const page = await browser.newPage({...devices['iPhone 13']});
    const errors = [], providerRequests = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      window.qaAudioCalls = 0;
      const forbidden = () => { window.qaAudioCalls++; throw Error('Native speech must not record or upload audio'); };
      Object.defineProperty(navigator, 'mediaDevices', {configurable:true, value:{getUserMedia:forbidden}});
      window.MediaRecorder = class { constructor() { forbidden(); } };
      window.qaMics = [];
      window.SpeechRecognition = window.webkitSpeechRecognition = class {
        constructor() { this.results = []; this.stops = 0; this.aborts = 0; }
        start() { window.qaMics.push(this); this.onstart(); }
        stop() { this.stops++; this.onend(); }
        abort() { this.aborts++; this.onerror({error:'aborted'}); this.onend(); }
        emit(text) {
          const result = [{transcript:text}]; result.isFinal = true;
          this.results.push(result);
          this.onresult({resultIndex:this.results.length-1, results:this.results});
        }
      };
    });
    await page.route('**/api/hybrid/**', route => {
      if (/\/(transcribe|gloss)$/.test(route.request().url())) {
        providerRequests.push(route.request().url());
        return route.abort();
      }
      return route.fulfill({json:{configured:false}});
    });
    // An already-bookmarked recording link must no longer enable uploads.
    await page.goto(baseURL + '/?phoneMic=vi-VN&micMode=record');
    await page.waitForFunction(() => window.signStudio?.characterAvatar, null, {timeout:60000});
    assert.equal(await page.locator('#translation-mode').inputValue(), 'local');
    assert(await page.locator('#dictation-hint').isVisible());
    assert.equal(await page.evaluate(() => signStudio.speechHandler.usesRecordedAudio), false);
    assert.equal(await page.locator('#mobile-mic-file').count(), 0);
    await page.locator('#manual-input').focus();
    await page.locator('#mic-btn').tap();
    assert.equal(await page.locator('#manual-input').evaluate(element => element === document.activeElement), false);
    assert.equal(await page.locator('#mic-btn').getAttribute('aria-pressed'), 'true');
    assert(await page.evaluate(() => qaMics[0].continuous));
    for (const phrase of ['Xin chào', 'Cảm ơn', 'Xin chào']) {
      // Mock recognition results only; test the actual click, pipeline and UI.
      await page.evaluate(text => qaMics[0].emit(text), phrase);
      assert.equal(await page.evaluate(() => signStudio.lastOriginalText), phrase);
      assert(await page.evaluate(() => signStudio.signEngine.isPlaying));
      const requestId = await page.evaluate(() => signStudio.requestId);
      await page.evaluate(() => {
        qaMics[0].onresult({resultIndex:0, results:qaMics[0].results});
        qaMics[0].onspeechend();
      });
      assert.equal(await page.evaluate(() => signStudio.requestId), requestId, 'duplicate final must not replay');
      assert.equal(await page.locator('#mic-btn').getAttribute('aria-pressed'), 'true');
      assert(await page.locator('#mic-container').evaluate(element => element.classList.contains('mic-active')));
      assert(await page.evaluate(() => qaMics.length === 1 && qaMics[0].stops === 0 && qaMics[0].aborts === 0));
      assert.equal(await page.locator('#notice').textContent(), '');
    }
    await page.waitForFunction(() => !signStudio.signEngine.isPlaying);
    assert.match(await page.locator('#status-text').textContent(), /ĐANG NGHE/);
    assert.equal(await page.locator('#mic-btn').getAttribute('aria-pressed'), 'true');
    await page.locator('#mic-btn').tap();
    assert.equal(await page.locator('#mic-btn').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.evaluate(() => signStudio.speechHandler.session), null);
    await page.locator('#mic-btn').tap();
    await page.evaluate(() => { qaMics[0].emit('stale'); qaMics[0].onend(); qaMics[1].emit('Bạn tên là gì'); });
    assert.equal(await page.evaluate(() => signStudio.lastOriginalText), 'Bạn tên là gì');
    assert.equal(await page.locator('#mic-btn').getAttribute('aria-pressed'), 'true');
    await page.locator('#source-lang-select').selectOption('en-US');
    assert.equal(await page.locator('#mic-btn').getAttribute('aria-pressed'), 'false');
    await page.locator('#mic-btn').tap();
    await page.evaluate(() => qaMics.at(-1).onerror({error:'not-allowed'}));
    assert.match(await page.locator('#notice').textContent(), /Micro bị chặn/);
    assert.equal(await page.locator('#mic-btn').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('#manual-input').evaluate(element => element === document.activeElement), false);
    await page.locator('#mic-btn').tap();
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    assert.equal(await page.evaluate(() => signStudio.speechHandler.session), null);
    await page.evaluate(() => { signStudio.speechHandler.Recognition = null; });
    await page.locator('#mic-btn').tap();
    assert.match(await page.locator('#notice').textContent(), /chưa hỗ trợ/);
    assert.equal(await page.locator('#manual-input').evaluate(element => element === document.activeElement), false);
    assert.equal(await page.evaluate(() => qaAudioCalls), 0);
    assert.deepEqual(providerRequests, []);
    assert.deepEqual(errors, []);
    console.log(`PASS ${name}: direct iPhone mic, three utterances in one session, no keyboard/upload, duplicate/stale events, stop/restart, language change, permission errors and page exit`);
  } finally { await browser.close(); }
}
