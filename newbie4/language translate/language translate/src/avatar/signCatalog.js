import { SIGN_CLIPS } from './signClips.js';
import { signLearnerInstance } from '../nlp/signLearner.js';

// Separate namespaces allow independently authored ASL/VSL clips. Existing shared
// illustrations remain explicitly unverified; never silently substitute languages.
export const SIGN_ANIMATIONS = Object.fromEntries(['asl', 'vsl'].map(language => [language,
  Object.fromEntries(Object.entries(SIGN_CLIPS).map(([key, frames]) => [key, {
    language, frames, status: 'illustrative', source: 'shared-demo', region: 'unspecified', reviewer: null
  }]))
]));

export function resolveSignAnimation(key, language = 'asl') {
  if (!Object.hasOwn(SIGN_ANIMATIONS, language)) return null;
  if (/^(asl|vsl):/.test(key)) return signLearnerInstance.resolveFrames(key, language);
  return (Object.hasOwn(SIGN_ANIMATIONS[language], key) ? SIGN_ANIMATIONS[language][key].frames : null) || signLearnerInstance.resolveFrames(key, language);
}
