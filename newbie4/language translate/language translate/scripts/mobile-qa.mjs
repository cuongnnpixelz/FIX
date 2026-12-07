import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
const baseURL = process.env.QA_URL || 'http://127.0.0.1:3001';
mkdirSync('artifacts/mobile', { recursive: true });
const results = [];
for (const engine of (process.env.QA_ENGINES || 'chromium,webkit').split(',')) {
  const browser = await (engine === 'chromium' ? chromium.launch({ channel: 'chrome', headless: true }) : webkit.launch({ headless: true }));
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && /WebGL|shader|THREE/.test(m.text())) errors.push(m.text()); });
  let wsCount = 0;
  page.on('websocket', socket => { if (new URL(socket.url()).port === '81') wsCount++; });
  // These tests never use a real API key or generate paid provider requests.
  await page.route('**/api/hybrid/status', r => r.fulfill({ json: { configured: true, model: 'test-model' } }));
  await page.route('**/api/hybrid/check', r => r.fulfill({ json: { configured: true, reachable: true, model: 'test-model' } }));
  try {
    await page.goto(baseURL);
    await page.waitForFunction(() => window.signStudio?.characterAvatar, null, { timeout: 60000 });
    await page.locator('#stop-btn').click();
    assert.equal(await page.locator('#translation-mode').inputValue(), 'local');
    assert.equal(await page.locator('#hybrid-status').isVisible(), false);
    assert.equal(wsCount, 0, 'no unsolicited ESP32 connection');
    const rendering = await page.evaluate(() => ({
      fallback: signStudio.avatar.root.visible, vest: signStudio.characterAvatar.root.visible,
      mobile: signStudio.mobileRendering, shadows: signStudio.renderer.shadowMap.enabled,
      textures: performance.getEntriesByType('resource').filter(x => /vest.*glb/.test(x.name)).map(x => x.name)
    }));
    assert(rendering.vest && !rendering.fallback && rendering.mobile && !rendering.shadows);
    assert(rendering.textures.some(x => x.endsWith('/vest-mobile.glb')));
    for (const viewport of [{ width: 320, height: 568 }, { width: 375, height: 667 }, { width: 390, height: 844 }, { width: 414, height: 896 }, { width: 768, height: 1024 }, { width: 844, height: 390 }, { width: 1440, height: 900 }]) {
      await page.setViewportSize(viewport);
      await page.evaluate(() => scrollTo(0, 0));
      await page.waitForTimeout(150);
      const layout = await page.evaluate(() => {
        const rect = selector => { const r = document.querySelector(selector).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; };
        return { width: innerWidth, docWidth: document.documentElement.scrollWidth, canvas: rect('#canvas-container'), quote: rect('.video-quote-overlay'), camera: rect('.camera-floating-dock'), poses: rect('.poses-floating-dock'), subtitle: rect('.video-lower-sub-container'), inputFont: getComputedStyle(document.querySelector('#manual-input')).fontSize };
      });
      assert(layout.docWidth <= viewport.width, `${engine} ${viewport.width}: page overflows`);
      if (viewport.width <= 1100) {
        assert(layout.canvas.top >= layout.quote.bottom - 1, 'quote is above avatar');
        assert(layout.camera.top >= layout.canvas.bottom - 1, 'camera buttons do not cover avatar');
        assert(layout.subtitle.top >= layout.poses.bottom - 1, 'subtitle does not overlap pose buttons');
        assert.equal(layout.inputFont, '16px');
      }
      results.push({ engine, viewport, layout });
      await page.screenshot({ path: `artifacts/mobile/${engine}-${viewport.width}.png`, fullPage: true });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.locator('#canvas-container canvas').evaluate(e => getComputedStyle(e).touchAction), 'pan-y', 'swiping the avatar can scroll the page');
    for (const camera of ['closeup', 'cinematic', 'halfbody']) {
      await page.locator(`[data-cam="${camera}"]`).click();
      assert.equal(await page.evaluate(() => signStudio.cameraView), camera);
    }
    await page.locator('[data-speed="0.75"]').click();
    assert(await page.locator('[data-speed="0.75"]').evaluate(e => e.classList.contains('active')));
    await page.locator('[data-speed="1.0"]').click();
    await page.locator('#btn-pose-img1').click();
    assert(await page.evaluate(() => signStudio.signEngine.isPlaying));
    await page.locator('#stop-btn').click();
    await page.locator('#hardware-panel summary').click();
    await page.locator('#tft-preview-toggle-btn').click();
    assert(await page.locator('#tft-monitor-dock').isVisible());
    const ipWidth = await page.locator('#esp32-ip').evaluate(e => e.clientWidth);
    assert(ipWidth >= 120, 'IP address is readable');
    if (baseURL.startsWith('https:')) {
      await page.locator('#esp32-connect-btn').click();
      assert((await page.locator('#notice').textContent()).includes('HTTPS'));
      assert.equal(wsCount, 0, 'HTTPS cannot open an insecure ESP32 socket');
    }
    await page.locator('#tft-monitor-close-btn').click();
    await page.locator('#hardware-panel summary').click();
    await page.locator('#source-lang-select').selectOption('vi-VN');
    assert.equal(await page.locator('#target-sign-select').inputValue(), 'vsl');
    await page.locator('#manual-input').fill('Xin chào bạn');
    await page.locator('#send-input-btn').click();
    await page.waitForFunction(() => signStudio.signEngine.isPlaying);
    await page.locator('#pause-btn').click();
    assert.equal(await page.locator('#pause-btn').getAttribute('aria-pressed'), 'true');
    await page.locator('#pause-btn').click();
    await page.locator('#stop-btn').click();
    await page.locator('#replay-btn').click();
    await page.waitForFunction(() => signStudio.signEngine.isPlaying);
    await page.locator('#stop-btn').click();
    await page.locator('#translation-mode').selectOption('hybrid');
    assert.equal(await page.locator('#target-sign-select').inputValue(), 'asl');
    await page.locator('#check-hybrid-btn').click();
    await page.waitForFunction(() => document.querySelector('#hybrid-status').textContent.includes('thành công'));
    await page.route('**/api/hybrid/gloss', r => r.fulfill({ status: 502, contentType: 'text/html', body: '<html>Bad gateway</html>' }));
    await page.locator('#manual-input').fill('A new sentence');
    await page.locator('#send-input-btn').click();
    await page.waitForFunction(() => document.querySelector('#translation-result').textContent.includes('HTTP 502'));
    assert((await page.locator('#hybrid-status').textContent()).includes('chưa thành công'));
    assert.equal(await page.locator('#center-loading-spinner').evaluate(e => e.classList.contains('visible')), false);
    await page.unroute('**/api/hybrid/gloss');
    await page.route('**/api/hybrid/gloss', async r => { await new Promise(resolve => setTimeout(resolve, 1500)); await r.fulfill({ json: { model: 'test-model', translation: 'Hello', tokens: [{ type: 'SIGN', gloss: 'HELLO', clipKey: 'HELLO', duration: 1500 }] } }).catch(() => {}); });
    await page.locator('#send-input-btn').click();
    await page.waitForFunction(() => !!signStudio.translationController);
    await page.locator('#translation-mode').selectOption('local');
    assert.equal(await page.locator('#target-sign-select').inputValue(), 'vsl');
    await page.waitForTimeout(1600);
    assert.equal(await page.evaluate(() => signStudio.signEngine.isPlaying), false, 'cancelled response must not play');
    await page.locator('#translation-mode').selectOption('hybrid');
    await page.locator('#send-input-btn').click();
    await page.waitForFunction(() => document.querySelector('#hybrid-status').textContent.startsWith('Dịch thành công'));
    assert(await page.evaluate(() => signStudio.lastProcessedTokens[0].gloss === 'HELLO'));
    await page.locator('#stop-btn').click();
    await page.locator('#translation-mode').selectOption('local');
    // Exercise a retry and a late callback without recording the tester's voice.
    await page.locator('#translation-mode').selectOption('local');
    await page.locator('#source-lang-select').selectOption('vi-VN');
    await page.evaluate(() => {
      signStudio.speechHandler.Recognition = class {
        start() { window.qaMic = this; this.onstart(); }
        stop() { this.onend(); }
        abort() { this.onerror({ error: 'aborted' }); this.onend(); }
      };
    });
    await page.locator('#mic-btn').click();
    await page.evaluate(() => {
      window.qaPreviousMic = window.qaMic;
      window.qaMic.onerror({ error: 'network' });
    });
    assert.match(await page.locator('#notice').textContent(), /Kiểm tra mạng/);
    await page.locator('#mic-btn').click();
    await page.evaluate(() => window.qaPreviousMic.onend());
    assert.equal(await page.locator('#mic-btn').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(() => window.qaMic.lang), 'vi-VN');
    await page.evaluate(() => {
      const result = [{ transcript: 'Hôm nay bạn thế nào?' }];
      result.isFinal = true;
      window.qaMic.onresult({ resultIndex: 0, results: [result] });
      window.qaMic.onend();
    });
    assert.equal(await page.locator('#mic-btn').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('#notice').textContent(), '');
    assert.match(await page.locator('#speech-subtitle-box').textContent(), /Hôm nay bạn thế nào/);
    assert(await page.evaluate(() => signStudio.signEngine.isPlaying));
    await page.locator('#mic-btn').click();
    await page.locator('#mic-btn').click();
    assert.equal(await page.locator('#notice').textContent(), '');
    // Mobile services may disconnect after the result, or omit end entirely.
    await page.evaluate(() => {
      signStudio.speechHandler.Recognition = class {
        start() { window.qaMic = this; this.onstart(); }
        stop() { this.stopped = true; }
        abort() { this.aborted = true; this.onerror({error:'aborted'}); this.onend(); }
      };
    });
    for (const phrase of ['Xin chào', 'Cảm ơn', 'Xin chào']) {
      await page.locator('#mic-btn').click();
      assert.equal(await page.locator('#mic-btn').getAttribute('aria-pressed'), 'true');
      await page.evaluate(text => {
        const result = [{transcript:text}]; result.isFinal = true;
        window.qaMic.onresult({resultIndex:0, results:[result]});
      }, phrase);
      assert.match(await page.locator('#status-text').textContent(), /KẾT THÚC THU ÂM/);
      assert(await page.evaluate(() => qaMic.stopped && !qaMic.aborted));
      await page.evaluate(() => { qaMic.onend(); qaMic.onend(); });
      assert.equal(await page.locator('#mic-btn').getAttribute('aria-pressed'), 'false');
      assert.match(await page.locator('#speech-subtitle-box').textContent(), new RegExp(phrase));
      assert(await page.evaluate(() => signStudio.signEngine.isPlaying));
    }
    await page.locator('#mic-btn').click();
    await page.evaluate(() => {
      const result = [{transcript:'Tôi cần giúp đỡ'}]; result.isFinal = false;
      qaMic.onresult({resultIndex:0, results:[result]});
      qaMic.onspeechend(); qaMic.onaudioend();
    });
    await page.waitForFunction(() => document.querySelector('#mic-btn').getAttribute('aria-pressed') === 'false');
    assert.match(await page.locator('#speech-subtitle-box').textContent(), /Tôi cần giúp đỡ/);
    assert.equal(await page.locator('#notice').textContent(), '');
    // Simulate unavailable microphone without prompting for actual recording permissions.
    await page.evaluate(() => {
      signStudio.speechHandler.Recognition = null;
      Object.defineProperty(signStudio.speechHandler, 'canRecordAudio', { value: false });
    });
    await page.locator('#mic-btn').click();
    assert.match(await page.locator('#notice').textContent(), /chưa hỗ trợ/);
    assert.equal(await page.locator('#manual-input').evaluate(e => e === document.activeElement), false);
    await page.locator('#manual-input').fill('Xin chào');
    await page.locator('#send-input-btn').tap();
    await page.waitForFunction(() => document.querySelector('#speech-subtitle-box').textContent.includes('Xin chào'));
    assert.equal(await page.locator('#manual-input').inputValue(), '');
    assert.equal(await page.locator('#mic-btn').isEnabled(), true);
    for (const [open, close, modal] of [['#info-modal-btn', '#modal-close-btn', '#info-modal'], ['#learner-modal-btn', '#learner-close-btn', '#learner-modal']]) {
      await page.locator(open).click();
      assert(await page.locator(modal).evaluate(e => e.classList.contains('open')));
      await page.locator(close).click();
    }
    await page.locator('#theme-toggle-btn').click();
    await page.locator('#focus-btn').click();
    assert(await page.locator('body').evaluate(e => e.classList.contains('presentation-mode')));
    await page.locator('#focus-btn').click();
    assert.deepEqual(errors, [], `${engine}: no runtime/shader errors`);
    if (engine === 'chromium') {
      await page.evaluate(() => {
        window.qaLoseContext = signStudio.renderer.getContext().getExtension('WEBGL_lose_context');
        window.qaLoseContext.loseContext();
      });
      await page.waitForFunction(() => document.querySelector('#notice').textContent.includes('Bộ nhớ đồ họa'));
      await page.evaluate(() => window.qaLoseContext.restoreContext());
      await page.waitForFunction(() => document.querySelector('#notice').textContent.includes('Đã khôi phục'));
      assert.equal(await page.evaluate(() => signStudio.renderer.getContext().isContextLost()), false);
      assert.deepEqual(errors, [], 'context recovery produces no shader/runtime exceptions');
    }
    // Hold the download across the first paint, then fail and retry.
    let rejectLoad;
    const held = new Promise(resolve => { rejectLoad = resolve; });
    await page.route('**/vest-mobile.glb', async r => { await held; await r.abort('failed'); });
    await page.reload();
    await page.waitForFunction(() => window.signStudio?.characterLoading);
    assert(await page.evaluate(() => !signStudio.avatar.root.parent && !signStudio.characterAvatar));
    rejectLoad();
    await page.waitForFunction(() => window.signStudio && !signStudio.characterLoading);
    assert(await page.locator('#retry-vest').isVisible());
    await page.locator('#manual-input').fill('Hello');
    await page.locator('#send-input-btn').click();
    assert(await page.evaluate(() => !signStudio.signEngine.isPlaying && !signStudio.avatar.root.parent));
    await page.unroute('**/vest-mobile.glb');
    await page.locator('#retry-vest').click();
    await page.waitForFunction(() => window.signStudio?.characterAvatar?.root.visible);
    await page.locator('#send-input-btn').click();
    assert(await page.evaluate(() => signStudio.signEngine.isPlaying && !signStudio.avatar.root.parent));
    console.log(`PASS ${engine}: mobile layout, playback, speech, manual text entry, Vest loading and retry.`);
  } finally { await browser.close(); }
}
writeFileSync('artifacts/mobile/results.json', JSON.stringify(results, null, 2));
