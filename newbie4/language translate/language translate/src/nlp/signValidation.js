import { HANDSHAPES, LOCATIONS, MOTION_TYPES } from '../avatar/proceduralSignGenerator.js';

export function validateSign(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Ký hiệu phải là một đối tượng.');
  const word = typeof input.word === 'string' ? input.word.normalize('NFC').trim().toLowerCase() : '';
  const signLang = input.signLang || 'vsl';
  const baseKey = String(input.key || word.toUpperCase().replace(/[\s-]+/g, '_')).replace(/^(asl|vsl):/, '');
  if (!word || word.length > 100 || !['asl', 'vsl'].includes(signLang) || !/^[\p{L}\p{N}_-]{1,120}$/u.test(baseKey)) throw Error('Từ hoặc ngôn ngữ ký hiệu không hợp lệ.');
  const c = input.config || { handshape: input.handshape || 'flat', location: input.location || 'chest', motion: input.motion || 'push', twoHanded: !!input.twoHanded };
  if (!Object.hasOwn(HANDSHAPES, c.handshape) || !Object.hasOwn(LOCATIONS, c.location) || !MOTION_TYPES.some(x => x.id === c.motion)) throw Error('Cấu hình động tác không hợp lệ.');
  const duration = input.duration ?? 1000;
  if (!Number.isFinite(duration) || duration < 100 || duration > 10000) throw Error('Thời lượng phải từ 100 đến 10000 ms.');
  for (const k of ['gloss', 'desc']) if (input[k] !== undefined && (typeof input[k] !== 'string' || input[k].length > 1000)) throw Error('Mô tả ký hiệu không hợp lệ.');
  return { key: `${signLang}:${baseKey}`, word, signLang, gloss: (input.gloss || word).toUpperCase(), desc: input.desc || word,
    duration, config: { handshape: c.handshape, location: c.location, motion: c.motion, twoHanded: !!c.twoHanded, nmm: { smile: 0 } },
    status: 'illustrative', source: 'user-authored', region: 'unspecified', createdAt: input.createdAt || Date.now() };
}

export function validateDictionary(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length > 2000) throw Error('Thư viện JSON không hợp lệ (tối đa 2000 ký hiệu).');
  return Object.fromEntries(Object.values(value).map(item => { const entry = validateSign(item); return [entry.key, entry]; }));
}
