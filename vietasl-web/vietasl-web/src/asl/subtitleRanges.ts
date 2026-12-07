import { VIETNAMESE_ASL_PHRASES } from './vietnameseMapping';

interface CaptionToken {
  text: string;
  signLang?: string;
}

export interface SubtitleRange {
  start: number;
  end: number;
}

export function subtitleRanges(sentence: string, tokens: CaptionToken[]): (SubtitleRange | null)[] {
  const wordPattern = /[\p{L}\p{M}\p{N}]+/gu;
  const words = Array.from(sentence.matchAll(wordPattern), match => ({
    text: match[0].normalize('NFC').toLowerCase(),
    start: match.index!,
    end: match.index! + match[0].length,
    used: false
  }));
  return tokens.map(token => {
    const text = token.text.normalize('NFC').toLowerCase();
    const candidates = [text];
    if (token.signLang === 'asl') {
      for (const mapping of VIETNAMESE_ASL_PHRASES) {
        if (mapping.aslGloss.toLowerCase() === text) candidates.push(mapping.phraseVi);
      }
    }
    for (const candidate of candidates) {
      const parts = candidate.match(wordPattern);
      if (!parts?.length) continue;
      const start = words.findIndex((_, i) => parts.every((part, j) =>
        words[i + j]?.text === part && !words[i + j].used));
      if (start < 0) continue;
      const matched = words.slice(start, start + parts.length);
      matched.forEach(word => { word.used = true; });
      return { start: matched[0].start, end: matched[matched.length - 1].end };
    }
    return tokens.length === 1 ? { start: 0, end: sentence.length } : null;
  });
}
