import { ASL_DICTIONARY } from './dictionary';

export type SubtitleLanguage = 'vi' | 'en';

const phrases = [
  ['Ăn cơm', 'Eat rice'], ['Tôi ăn cơm', 'I eat rice'],
  ['Uống nước', 'Drink water'], ['Xin chào bạn', 'Hello'],
  ['Cảm ơn bạn', 'Thank you'], ['Bạn tên là gì?', 'What is your name?'],
  ['Tên bạn là gì?', "What's your name?"], ['Bạn có khỏe không?', 'How are you?'],
  ['Tôi khỏe, cảm ơn bạn', 'I am fine, thank you'],
  ['Hôm nay bạn thế nào?', 'How are you today?'], ['Tôi yêu bạn', 'I love you'],
  ['Tôi xin lỗi', "I'm sorry"], ['Làm ơn giúp tôi', 'Please help me'],
  ['Bạn có hiểu không?', 'Do you understand?'], ['Hẹn gặp lại', 'See you later'],
  ['Chúc bạn ngày thứ sáu vui vẻ', 'Have a great Friday']
];

function lookupKey(text: string) {
  return text.normalize('NFC').toLowerCase().replace(/[.,!?]+/g, ' ').replace(/\s+/g, ' ').trim();
}

const entries = new Map<string, { vi: string; en: string }>();
function addPair(vi: string, en: string) {
  const pair = { vi, en };
  for (const text of [vi, en]) {
    const key = lookupKey(text);
    if (!entries.has(key)) entries.set(key, pair);
  }
}

for (const [vi, en] of phrases) addPair(vi, en);
for (const item of ASL_DICTIONARY) {
  for (const meaning of item.meaningVi.split('/')) addPair(meaning.trim(), item.word);
}

export function localSubtitleTranslation(sentence: string, target: SubtitleLanguage) {
  const letter = sentence.match(/^Chữ (\S)$/iu);
  if (letter) return target === 'en' ? `Letter ${letter[1]}` : sentence;
  const number = sentence.match(/^Số (\d+)$/iu);
  if (number) return target === 'en' ? `Number ${number[1]}` : sentence;
  const translated = entries.get(lookupKey(sentence))?.[target];
  if (!translated) return null;
  const punctuation = sentence.trim().match(/[?!.]+$/)?.[0];
  const result = punctuation ? translated.replace(/[?!.]+$/, '') + punctuation : translated;
  return result.charAt(0).toUpperCase() + result.slice(1);
}
