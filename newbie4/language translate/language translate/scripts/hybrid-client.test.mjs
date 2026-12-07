import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requestHybridApi, requestHybridGloss } from '../src/nlp/hybridClient.js';

test('proxy HTML preserves HTTP status without claiming the server is not running', async () => {
  await assert.rejects(requestHybridApi('gloss', {
    fetchImpl: async () => new Response('<html>proxy failure</html>', { status: 502 })
  }), e => e.code === 'INVALID_RESPONSE' && e.status === 502 && !e.message.includes('npm'));
});
test('provider errors retain actionable code and message', async () => {
  await assert.rejects(requestHybridApi('gloss', {
    fetchImpl: async () => Response.json({ code: 'QUOTA', error: 'Hết hạn mức' }, { status: 429 })
  }), e => e.code === 'QUOTA' && e.message === 'Hết hạn mức');
});
test('offline, timeout and user cancellation remain distinct', async () => {
  await assert.rejects(requestHybridApi('status', { fetchImpl: async () => { throw new TypeError('fetch failed'); } }), { code: 'NETWORK' });
  const stall = (_, { signal }) => new Promise((resolve, reject) => {
    if (signal.aborted) reject(new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
  });
  await assert.rejects(requestHybridApi('gloss', { fetchImpl: stall, timeoutMs: 10 }), { code: 'TIMEOUT' });
  const controller = new AbortController();
  const request = requestHybridApi('gloss', { fetchImpl: stall, signal: controller.signal });
  controller.abort();
  await assert.rejects(request, { name: 'AbortError' });
});
test('invalid successful responses cannot start playback', async () => {
  for (const value of [null, [], {}, { tokens: [] }]) {
    await assert.rejects(requestHybridGloss('Hello', 'en-US', 'asl', { fetchImpl: async () => Response.json(value) }), { code: 'INVALID_RESPONSE' });
  }
});
