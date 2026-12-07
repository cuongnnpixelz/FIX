import type { GlossToken } from './SignAnimationEngine';
import { SIGN_CLIPS } from './signClips';
import { signLearnerInstance } from './signLearner';
import { WLASL_FRAMES } from './wlaslSigns';
import { lookupSign } from './signDictionary';
import { FINGERSPELL_POSES, spellingDuration, spellingLetters } from './fingerspelling';
import { getVslFrames, VSL_ALPHABET_DATA, VSL_NUMBERS_DATA } from '../vsl/vslDictionary';

export function spellingPose(letter: string, language: 'asl' | 'vsl') {
  if (language === 'vsl') {
    const pose = VSL_ALPHABET_DATA[letter] || VSL_NUMBERS_DATA[letter];
    return pose && { wrist: pose.wrist, ...pose.fingers };
  }
  return FINGERSPELL_POSES[letter as keyof typeof FINGERSPELL_POSES];
}

function signFrames(token: GlossToken, lang: 'asl' | 'vsl') {
  const key = token.clipKey;
  if (lang === 'vsl') return getVslFrames(key) || signLearnerInstance.resolveFrames(key, lang);
  const frames = WLASL_FRAMES[key] || WLASL_FRAMES[token.gloss] ||
    SIGN_CLIPS[key as keyof typeof SIGN_CLIPS] || signLearnerInstance.resolveFrames(key, lang);
  if (frames?.length) return frames;
  const signDef = lookupSign(key) || lookupSign(token.text || token.gloss);
  if (signDef?.phases.length) {
    return signDef.phases.map((p: any) => ({
      time: p.t,
      rHand: p.right,
      lHand: p.left,
      rWrist: p.right?.rotation ? { x: p.right.rotation[0], y: p.right.rotation[1], z: p.right.rotation[2] } : undefined,
      lWrist: p.left?.rotation ? { x: p.left.rotation[0], y: p.left.rotation[1], z: p.left.rotation[2] } : undefined,
      ik: {
        right: p.right?.position,
        left: p.left?.position
      },
      nmm: p.nmm
    }));
  }
  return null;
}

export function resolveGesture(token: GlossToken) {
  const lang = token.signLang ?? 'asl';
  const word = token.text || token.gloss;
  const key = token.type === 'SIGN' ? token.clipKey : signLearnerInstance.findLearnedKey(word, lang);
  if (key) {
    const sign = { ...token, clipKey: key, type: 'SIGN' as const };
    const frames = signFrames(sign, lang);
    if (frames?.length) return { token: sign, frames };
  }
  const letters = token.type === 'FINGERSPELL' && token.letters?.length ? token.letters : spellingLetters(word, lang);
  if (letters.length && letters.every((letter: string) => spellingPose(letter, lang))) {
    const duration = token.type === 'FINGERSPELL' && token.duration ? token.duration : spellingDuration(letters);
    return { token: { ...token, type: 'FINGERSPELL' as const, letters, duration, desc: undefined }, frames: [] };
  }
  return { token: { ...token, type: 'UNSUPPORTED' as const, gloss: 'Chưa có ký hiệu', duration: 1200 }, frames: [] };
}
