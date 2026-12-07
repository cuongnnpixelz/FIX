import { chromium } from 'playwright';
import { createServer } from 'vite';
import assert from 'node:assert/strict';

const server = await createServer({ server: { port: 3197, strictPort: true, host: '127.0.0.1' } });
await server.listen();
let browser;
try {
  browser = await chromium.launch({ headless: true, ...(process.env.QA_CHANNEL ? {channel:process.env.QA_CHANNEL} : {}) });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/api/hybrid/**', route => route.fulfill({json:{configured:false}}));
  await page.goto('http://127.0.0.1:3197');
  await page.waitForFunction(() => window.signStudio?.characterAvatar, null, {timeout:60000});
  await page.evaluate(async () => {
    signStudio.cancelPending();
    const {signLearnerInstance:l} = await import('/src/nlp/signLearner.js');
    l.teachSign({word:'zebrabrowser',signLang:'asl',desc:'<img src=x onerror="window.injected=1">'});
    signStudio.renderSignLibrary();
  });
  assert.equal(await page.locator('.sign-card-desc img').count(),0);
  assert.equal(await page.evaluate(() => window.injected),undefined);
  await page.reload();
  await page.waitForFunction(() => window.signStudio?.characterAvatar, null, {timeout:60000});
  const type = await page.evaluate(async () => {
    signStudio.cancelPending();
    const {convertTextToGloss} = await import('/src/nlp/textToGloss.js');
    signStudio.renderSignLibrary();
    return convertTextToGloss('zebrabrowser','asl').tokens[0].type;
  });
  assert.equal(type,'SIGN');
  assert.deepEqual(errors,[]);
  console.log('PASS browser: startup, safe library rendering, persisted sign lookup after reload');
} finally { await browser?.close(); await server.close(); }
