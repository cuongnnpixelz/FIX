/**
 * Hybrid ASL Translation Client (Gemini AI + Local fallback)
 * Inspired by cuongnnpixelz/sign-studio
 */

import { Capacitor } from '@capacitor/core';
import { verifiedSignSet } from '../asl/compiler';
import { DEFAULT_MODEL, geminiRequestBody, mapHybridGloss, type GeminiInput } from './geminiRequest';

export const usesDeviceGemini = () => Capacitor.isNativePlatform();

async function requestDeviceGemini(input: GeminiInput, key?: string, signal?: AbortSignal): Promise<string> {
  if (!key?.trim()) throw new Error('Nhập Gemini API key trong Cài đặt.');
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key.trim() },
    body: JSON.stringify(geminiRequestBody(input)),
    signal
  });
  if (!response.ok) {
    if ([400, 401, 403].includes(response.status)) throw new Error(`Gemini từ chối yêu cầu (${response.status}). Kiểm tra API key và quyền sử dụng.`);
    if (response.status === 429) throw new Error('Đã đạt giới hạn yêu cầu của Gemini. Kiểm tra hạn mức rồi thử lại.');
    throw new Error(`Gemini trả về lỗi ${response.status}.`);
  }
  const payload = await response.json();
  const parts = payload.candidates?.[0]?.content?.parts ?? [];
  const text = parts.filter((p: { thought?: boolean }) => !p.thought)
    .map((p: { text?: string }) => p.text ?? '').join('').trim();
  if (!text) throw new Error('Gemini chưa trả về bản dịch.');
  return text;
}

export async function requestSubtitle(text: string, targetLanguage: 'en' | 'vi', key: string | undefined, signal: AbortSignal): Promise<string> {
  if (usesDeviceGemini()) return requestDeviceGemini({ kind: 'subtitle', text, targetLanguage }, key, signal);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (key) headers['x-gemini-api-key'] = key;
  const response = await fetch('/api/hybrid/subtitle', {
    method: 'POST', headers, signal, body: JSON.stringify({ text, targetLanguage })
  });
  if (!response.ok) throw new Error(`Máy chủ dịch trả về lỗi ${response.status}.`);
  const { translation } = await response.json();
  if (typeof translation !== 'string' || !translation.trim()) throw new Error('Chưa có bản dịch cho câu này.');
  return translation.trim();
}

export interface HybridToken {
  id: string;
  type: 'SIGN' | 'FINGERSPELL';
  clipKey: string;
  text: string;
  gloss: string;
  letters?: string[];
  status: 'verified' | 'fingerspelled';
  nmm?: {
    eyebrows: 'neutral' | 'raised' | 'furrowed';
    smile: number;
    headTilt: number;
    headNod: number;
    headShake: number;
    mouthOpen: number;
  };
}

export interface HybridGlossResponse {
  translation: string;
  sentenceType: string;
  tokens: HybridToken[];
  provider: 'gemini' | 'local';
  model?: string;
  cached?: boolean;
}

export interface HybridHealthResponse {
  configured: boolean;
  provider: string;
  model: string;
  target: string;
  availableSigns: number;
}

/**
 * Checks server Gemini health & configuration
 */
export async function checkHybridHealth(clientApiKey?: string): Promise<HybridHealthResponse> {
  if (usesDeviceGemini()) {
    await requestDeviceGemini({ kind: 'subtitle', text: 'Xin chào', targetLanguage: 'en' }, clientApiKey);
    return { configured: true, provider: 'gemini', model: DEFAULT_MODEL, target: 'asl', availableSigns: verifiedSignSet.size };
  }
  const headers: Record<string, string> = {};
  if (clientApiKey) {
    headers['x-gemini-api-key'] = clientApiKey;
  }

  const res = await fetch('/api/hybrid/health', { headers });
  if (!res.ok) {
    throw new Error('Không thể kết nối máy chủ dịch.');
  }
  return await res.json();
}

/**
 * Sends translation request to Gemini AI hybrid endpoint
 */
export async function requestHybridGloss(
  text: string,
  sourceLanguage: 'vi' | 'en' = 'vi',
  clientApiKey?: string,
  signal?: AbortSignal
): Promise<HybridGlossResponse> {
  if (usesDeviceGemini()) {
    const content = await requestDeviceGemini({ kind: 'gloss', text, sourceLanguage }, clientApiKey, signal);
    return { ...mapHybridGloss(JSON.parse(content), verifiedSignSet), provider: 'gemini', model: DEFAULT_MODEL };
  }
  const headers: Record<string, string> = {
    'Content-Type': 'application/json'
  };
  if (clientApiKey) {
    headers['x-gemini-api-key'] = clientApiKey;
  }

  const res = await fetch('/api/hybrid/gloss', {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      text: text.trim(),
      sourceLanguage,
      targetSign: 'asl'
    })
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `Lỗi máy chủ (${res.status})`);
  }

  return await res.json();
}
