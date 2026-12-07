import { VSL_ALPHABET_DATA } from '../vsl/vslDictionary';

export type LessonRegion = 'Toàn quốc' | 'Hà Nội' | 'Miền Trung' | 'TP. Hồ Chí Minh';

export interface AlphabetLesson {
  label: string;
  symbol: string;
  regions: readonly LessonRegion[];
  url: string;
}

const NATIONAL: readonly LessonRegion[] = ['Toàn quốc'];
const THREE_REGIONS: readonly LessonRegion[] = ['Hà Nội', 'Miền Trung', 'TP. Hồ Chí Minh'];

// Regions shown for each exact entry on the source pages. Some pages also list related letters.
const REGIONS_BY_LETTER: Record<string, readonly LessonRegion[]> = {
  A: NATIONAL,
  Ă: THREE_REGIONS,
  Â: THREE_REGIONS,
  B: NATIONAL,
  C: NATIONAL,
  D: NATIONAL,
  Đ: NATIONAL,
  E: NATIONAL,
  Ê: THREE_REGIONS,
  G: ['Hà Nội', 'TP. Hồ Chí Minh', 'Toàn quốc'],
  H: THREE_REGIONS,
  I: NATIONAL,
  K: NATIONAL,
  L: NATIONAL,
  M: NATIONAL,
  N: NATIONAL,
  O: NATIONAL,
  Ô: ['Hà Nội', 'Miền Trung', 'TP. Hồ Chí Minh', 'Toàn quốc'],
  Ơ: ['TP. Hồ Chí Minh', 'Toàn quốc'],
  P: THREE_REGIONS,
  Q: NATIONAL,
  R: NATIONAL,
  S: NATIONAL,
  T: ['Hà Nội', 'Miền Trung', 'TP. Hồ Chí Minh', 'Toàn quốc'],
  U: NATIONAL,
  Ư: ['TP. Hồ Chí Minh'],
  V: NATIONAL,
  X: THREE_REGIONS,
  Y: ['TP. Hồ Chí Minh', 'Toàn quốc']
};

export const alphabetSourceUrl = (entry: string): string =>
  `https://www.tudienngonngukyhieu.com/bang-chu-cai-ngon-ngu-ky-hieu?chu-cai=${encodeURIComponent(entry.toLowerCase())}`;

export const LETTER_LESSONS: AlphabetLesson[] = Object.values(VSL_ALPHABET_DATA).map(({ letter }) => ({
  label: `Chữ ${letter}`,
  symbol: letter,
  regions: REGIONS_BY_LETTER[letter],
  url: alphabetSourceUrl(letter)
}));

const TONES: { label: string; symbol: string; regions: readonly LessonRegion[] }[] = [
  { label: 'Dấu sắc', symbol: '◌́', regions: THREE_REGIONS },
  { label: 'Dấu huyền', symbol: '◌̀', regions: THREE_REGIONS },
  { label: 'Dấu hỏi', symbol: '◌̉', regions: THREE_REGIONS },
  { label: 'Dấu ngã', symbol: '◌̃', regions: ['Hà Nội', 'Miền Trung'] },
  { label: 'Dấu nặng', symbol: '◌̣', regions: NATIONAL }
];

export const TONE_LESSONS: AlphabetLesson[] = TONES.map(({ label, symbol, regions }) => ({
  label,
  symbol,
  regions,
  url: alphabetSourceUrl(label)
}));
