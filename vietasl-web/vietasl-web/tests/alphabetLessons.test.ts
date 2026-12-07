import { describe, expect, it } from 'vitest';
import { VSL_ALPHABET_DATA } from '../src/vsl/vslDictionary';
import { LETTER_LESSONS, TONE_LESSONS } from '../src/lessons/alphabetLessons';

describe('VSL alphabet lessons', () => {
  it('provides a source link and region for every VSL letter and five tone marks', () => {
    expect(LETTER_LESSONS.map((lesson) => lesson.symbol)).toEqual(Object.keys(VSL_ALPHABET_DATA));
    expect(LETTER_LESSONS).toHaveLength(29);
    expect(TONE_LESSONS.map((lesson) => lesson.label)).toEqual([
      'Dấu sắc', 'Dấu huyền', 'Dấu hỏi', 'Dấu ngã', 'Dấu nặng'
    ]);

    for (const lesson of [...LETTER_LESSONS, ...TONE_LESSONS]) {
      const url = new URL(lesson.url);
      expect(url.hostname).toBe('www.tudienngonngukyhieu.com');
      expect(url.pathname).toBe('/bang-chu-cai-ngon-ngu-ky-hieu');
      expect(url.searchParams.get('chu-cai')).toBe(
        (lesson.label.startsWith('Chữ ') ? lesson.symbol : lesson.label).toLowerCase()
      );
      expect(lesson.regions.length).toBeGreaterThan(0);
    }
  });
});
