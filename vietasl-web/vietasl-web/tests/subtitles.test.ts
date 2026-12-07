import { expect, it } from 'vitest';
import { subtitleRanges } from '../src/asl/subtitleRanges';
import { compileASLUtterance } from '../src/asl/compiler';
import { localSubtitleTranslation } from '../src/asl/subtitleTranslation';
import { usePlayerStore } from '../src/stores/playerStore';

it('highlights VSL phrases and repeated names in the original sentence', () => {
  const sentence = 'Xin chào, tôi tên là Cường. Cường!';
  const { tokens } = compileASLUtterance(sentence, 'vsl');
  const ranges = subtitleRanges(sentence, tokens!);
  expect(ranges.map(range => range && sentence.slice(range.start, range.end)))
    .toEqual(['Xin chào', 'tôi', 'tên', 'Cường', 'Cường']);
  expect(ranges[4]!.start).toBeGreaterThan(ranges[3]!.end);
});

it('uses the replayed clip language for offline bilingual subtitles', () => {
  const player = usePlayerStore.getState();
  try {
    for (const [language, sentence, lang, expected] of [
      ['vsl', 'Ăn cơm', 'en', 'Eat rice'],
      ['asl', 'Eat rice', 'vi', 'Ăn cơm']
    ] as const) {
      const compiled = compileASLUtterance(sentence, language);
      player.playClipNow(compiled.clip, sentence);
      const state = usePlayerStore.getState();
      expect(state.subtitleSignLanguage).toBe(language);
      expect(localSubtitleTranslation(state.subtitleSentence, lang)).toBe(expected);
    }
  } finally {
    usePlayerStore.setState(player);
  }
});
