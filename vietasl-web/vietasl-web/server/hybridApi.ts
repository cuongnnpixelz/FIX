import type { Connect } from 'vite';
import { verifiedSignSet } from '../src/asl/compiler';

import { DEFAULT_MODEL, geminiRequestBody, mapHybridGloss, spokenAudioRequest } from '../src/services/geminiRequest';
export { DEFAULT_MODEL, GLOSS_SCHEMA, MAX_INPUT_LENGTH, MAX_GLOSS_TOKENS, mapHybridGloss, normalizeNmm } from '../src/services/geminiRequest';

async function readJson(req: any, limit = 8192): Promise<any> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error('Dữ liệu gửi quá lớn.'), { status: 413 });
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('Dữ liệu JSON không hợp lệ.'), { status: 400 });
  }
}

function reply(res: any, status: number, body: any) {
  if (res.destroyed || res.writableEnded) return;
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(JSON.stringify(body));
}

export function createHybridApi(options: { env?: Record<string, string | undefined> } = {}): Connect.NextHandleFunction {
  const env = options.env || process.env;
  const cache = new Map<string, { time: number; value: any }>();

  return async (req: any, res: any, next: any) => {
    const url = req.url?.split('?')[0];

    // GET /api/hybrid/health
    if (url === '/api/hybrid/health' && req.method === 'GET') {
      const apiKey = (req.headers['x-gemini-api-key'] as string) || env.GEMINI_API_KEY || env.GOOGLE_API_KEY;
      const model = env.GEMINI_MODEL || DEFAULT_MODEL;
      const hasKey = Boolean(apiKey && apiKey.trim());

      return reply(res, 200, {
        configured: hasKey,
        provider: 'gemini',
        model,
        target: 'asl',
        availableSigns: verifiedSignSet.size
      });
    }

    const subtitle = url === '/api/hybrid/subtitle';
    if (url === '/api/hybrid/speech' && req.method === 'POST') {
      try {
        const key = req.headers['x-gemini-api-key'] || env.GEMINI_API_KEY || env.GOOGLE_API_KEY;
        if (!key && !env.GROQ_API_KEY) return reply(res, 503, { error: 'Cần khóa dịch vụ để nghe tự động. Bạn cũng có thể chọn Việt hoặc English ở nút micro.' });
        const { wav } = await readJson(req, 2_000_000);
        if (typeof wav !== 'string' || !wav.startsWith('UklGR') || wav.length < 64)
          return reply(res, 400, { error: 'Bản thu WAV không hợp lệ.' });
        if (env.GROQ_API_KEY) {
          const form = new FormData();
          form.set('model', 'whisper-large-v3-turbo');
          form.set('file', new Blob([new Uint8Array(Buffer.from(wav, 'base64'))], { type: 'audio/wav' }), 'speech.wav');
          const response = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
            method: 'POST', headers: { Authorization: `Bearer ${env.GROQ_API_KEY}` },
            body: form, signal: AbortSignal.timeout(15000),
          });
          if (response.ok) return reply(res, 200, { text: (await response.json()).text || '' });
          if (!key) return reply(res, 502, { error: `Whisper trả lỗi ${response.status}.` });
        }
        const model = env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
        const upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify(spokenAudioRequest(wav)), signal: AbortSignal.timeout(25000),
        });
        if (!upstream.ok) return reply(res, 502, { error: `Dịch vụ nhận giọng nói trả lỗi ${upstream.status}.` });
        const data = await upstream.json();
        const parts = data.candidates?.[0]?.content?.parts || [];
        return reply(res, 200, { text: parts.filter((p: any) => !p.thought).map((p: any) => p.text || '').join('').trim() });
      } catch (error: any) {
        return reply(res, error.status || 502, { error: error.status ? error.message : 'Máy chủ không kết nối được dịch vụ nhận giọng nói.' });
      }
    }
    if ((url === '/api/hybrid/gloss' || subtitle) && req.method === 'POST') {
      try {
        const clientKey = req.headers['x-gemini-api-key'] as string;
        const apiKey = clientKey?.trim() || env.GEMINI_API_KEY?.trim() || env.GOOGLE_API_KEY?.trim();
        const model = env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;

        if (!apiKey) {
          return reply(res, 503, {
            error: 'Chưa cấu hình GEMINI_API_KEY. Vui lòng thêm key vào file .env hoặc cài đặt trong ứng dụng.',
            code: 'NOT_CONFIGURED'
          });
        }

        const input = await readJson(req);
        if (!input || typeof input.text !== 'string' || !input.text.trim()) {
          return reply(res, 400, { error: 'Nhập câu cần dịch.', code: 'INVALID_INPUT' });
        }

        if (subtitle && !['en', 'vi'].includes(input.targetLanguage)) {
          return reply(res, 400, { error: 'Ngôn ngữ phụ đề không hợp lệ.' });
        }
        const cacheKey = JSON.stringify([url, input.text.trim(), subtitle ? input.targetLanguage : input.sourceLanguage || 'vi', model]);
        const cached = cache.get(cacheKey);
        if (cached && Date.now() - cached.time < 15 * 60_000) {
          return reply(res, 200, { ...cached.value, cached: true });
        }

        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey
          },
          body: JSON.stringify(geminiRequestBody(subtitle
            ? { kind: 'subtitle', text: input.text, targetLanguage: input.targetLanguage }
            : { kind: 'gloss', text: input.text, sourceLanguage: input.sourceLanguage || 'vi' }))
        });

        if (!response.ok) {
          const errText = await response.text();
          return reply(res, 502, {
            error: `Gemini API lỗi (${response.status}): ${errText}`,
            code: 'PROVIDER_ERROR'
          });
        }

        const payload: any = await response.json();
        const content = payload.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!content) {
          return reply(res, 502, { error: 'Gemini không trả về nội dung hợp lệ.', code: 'INVALID_RESPONSE' });
        }

        const mappedResult = subtitle ? { translation: content.trim() } : mapHybridGloss(JSON.parse(content), verifiedSignSet);
        const finalValue = { ...mappedResult, provider: 'gemini', model, cached: false };

        cache.set(cacheKey, { time: Date.now(), value: finalValue });
        if (cache.size > 100) cache.delete(cache.keys().next().value!);

        return reply(res, 200, finalValue);
      } catch (err: any) {
        return reply(res, err.status || 500, {
          error: err.message || 'Lỗi xử lý yêu cầu dịch.',
          code: 'SERVER_ERROR'
        });
      }
    }

    next();
  };
}
