// Pure Vietnamese Sign Language (VSL) Tokenizer
// Implements Greedy Multi-Word Matching, Grammatical Particle Filtering,
// Morphological Deduplication, and Native VSL Fingerspelling Fallback.

import { VSL_CORE_DICTIONARY, VslDictionaryEntry } from './vslDictionary';
import { spellingLetters, spellingDuration } from '../asl/fingerspelling';

export interface VslGlossToken {
  id: string;
  clipKey: string;
  signLang: 'vsl';
  text: string;
  gloss: string;
  type: 'SIGN' | 'FINGERSPELL';
  letters?: string[];
  duration: number;
  nmm: any;
  questionEyebrows?: 'raised' | 'furrowed';
  desc: string;
  refUrl?: string;
  category?: string;
}

export interface VslCompilationResult {
  tokens: VslGlossToken[];
  sentenceType: 'STATEMENT' | 'WH_QUESTION' | 'YES_NO_QUESTION' | 'GREETING' | 'REQUEST';
  summary: string;
}

// Vietnamese grammatical particles and auxiliaries with no sign representation
const VSL_STOPWORDS = new Set([
  'thì', 'là', 'mà', 'của', 'ở', 'được', 'bị', 'những', 'các', 'một',
  'rất', 'quá', 'lắm', 'nhiều', 'rất nhiều', 'nhé', 'nha', 'ạ', 'ơi',
  'vậy', 'đấy', 'nè', 'này', 'kia', 'đó'
]);

// Build pre-sorted match rules (Longest phrases first)
interface MatchRule {
  phrase: string;
  tokenCount: number;
  entry: VslDictionaryEntry;
}

const SORTED_MATCH_RULES: MatchRule[] = [];

for (const entry of Object.values(VSL_CORE_DICTIONARY)) {
  for (const phrase of entry.matchPhrases) {
    const cleanPhrase = phrase.toLowerCase().trim();
    const tokenCount = cleanPhrase.split(/\s+/).length;
    SORTED_MATCH_RULES.push({
      phrase: cleanPhrase,
      tokenCount,
      entry
    });
  }
}

// Sort descending by token count, then character length
SORTED_MATCH_RULES.sort((a, b) => {
  if (b.tokenCount !== a.tokenCount) return b.tokenCount - a.tokenCount;
  return b.phrase.length - a.phrase.length;
});

/**
 * Tokenizes Vietnamese text directly into pure VSL Gloss tokens.
 * Completely eliminates English/ASL intermediate layer.
 */
export function tokenizeVietnameseToVSL(text: string): VslCompilationResult {
  if (!text || typeof text !== 'string') {
    return { tokens: [], sentenceType: 'STATEMENT', summary: '' };
  }

  const rawLower = text.normalize('NFC').toLowerCase().trim();
  // Clean punctuation but keep spaces
  const cleanText = rawLower
    .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = cleanText.split(' ').filter(Boolean);
  const reassurance = VSL_CORE_DICTIONARY.VSL_KHONG_CO_GI.matchPhrases.includes(cleanText);
  const isWh = /(?:^| )(?:gì|đâu|sao|thế nào|bao nhiêu|ai|mấy|nào)(?: |$)/.test(cleanText);
  const isQuestion = rawLower.includes('?') || cleanText.endsWith(' không') || (isWh && !reassurance);
  const sentenceType = isQuestion
    ? (isWh ? 'WH_QUESTION' : 'YES_NO_QUESTION')
    : (rawLower.includes('chào') ? 'GREETING' : 'STATEMENT');
  const questionEyebrows = isQuestion ? (isWh ? 'furrowed' : 'raised') : undefined;
  const tokens: VslGlossToken[] = [];
  let i = 0;

  while (i < words.length) {
    let matched = false;

    // 1. Try greedy multi-word match (e.g. 4 words down to 1 word)
    for (const rule of SORTED_MATCH_RULES) {
      const windowLen = rule.tokenCount;
      if (i + windowLen <= words.length) {
        const candidate = words.slice(i, i + windowLen).join(' ');
        if (candidate === rule.phrase) {
          // Found match!
          const entry = rule.entry;

          // Merge Non-Manual Markers with sentence emotion context
          const nmm = {
            ...entry.nmm,
            eyebrows: sentenceType === 'WH_QUESTION' ? 'furrowed' : sentenceType === 'YES_NO_QUESTION' ? 'raised' : (entry.nmm?.eyebrows || 'neutral'),
            smile: sentenceType === 'WH_QUESTION' ? 0.2 : (entry.nmm?.smile ?? 0.6)
          };

          tokens.push({
            id: `${entry.id}_${tokens.length}`,
            clipKey: entry.id,
            signLang: 'vsl',
            text: candidate,
            gloss: entry.gloss,
            type: 'SIGN',
            duration: entry.duration || 1100,
            nmm,
            questionEyebrows,
            desc: entry.vslPhonology.handshape + '; ' + entry.vslPhonology.movement,
            refUrl: entry.referenceUrl,
            category: entry.category
          });

          i += windowLen;
          matched = true;
          break;
        }
      }
    }

    if (matched) continue;

    // 2. Single word processing
    const currentWord = words[i];

    // Skip grammatical stopwords
    if (VSL_STOPWORDS.has(currentWord)) {
      i++;
      continue;
    }

    // Check if word is a single digit (0-10)
    if (/^(10|[0-9])$/.test(currentWord)) {
      tokens.push({
        id: `VSL_NUM_${currentWord}_${tokens.length}`,
        clipKey: 'FINGERSPELL',
        signLang: 'vsl',
        text: currentWord,
        gloss: currentWord,
        type: 'FINGERSPELL',
        letters: [currentWord],
        duration: 750,
        nmm: { smile: 0.35, eyebrows: questionEyebrows ?? 'neutral' },
        desc: `Số ${currentWord} trong VSL`,
        category: 'CHU_SO'
      });
      i++;
      continue;
    }

    // Out-of-vocabulary or Proper name -> VSL Fingerspelling Fallback
    const letters = spellingLetters(currentWord, 'vsl');
    tokens.push({
      id: `FS_${currentWord}_${tokens.length}`,
      clipKey: 'FINGERSPELL',
      signLang: 'vsl',
      text: currentWord,
      gloss: letters.join('-'),
      type: 'FINGERSPELL',
      letters,
      duration: spellingDuration(letters),
      nmm: {
        eyebrows: questionEyebrows ?? 'neutral',
        smile: 0.3
      },
      desc: `Đánh vần chữ cái VSL: ${letters.join('-')}`,
      category: 'CHU_CAI'
    });

    i++;
  }

  // 3. Post-processing: Morphological Deduplication
  // If consecutive tokens share identical gloss (e.g. user typed "ăn ăn cơm" -> AN_COM, AN_COM), collapse them
  const deduplicatedTokens: VslGlossToken[] = [];
  for (const t of tokens) {
    const last = deduplicatedTokens[deduplicatedTokens.length - 1];
    if (last && last.gloss === t.gloss && last.type === 'SIGN') {
      // Skip redundant duplicate sign
      continue;
    }
    deduplicatedTokens.push(t);
  }

  const summary = deduplicatedTokens.map(t => `[${t.gloss}]`).join(' ');

  return {
    tokens: deduplicatedTokens,
    sentenceType,
    summary
  };
}
