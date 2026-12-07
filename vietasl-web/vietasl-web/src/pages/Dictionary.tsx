import React, { useState, useMemo } from 'react';
import { Header } from '../components/common/Header';
import { ASL_DICTIONARY, CATEGORIES } from '../asl/dictionary';
import { ASL_ALPHABET } from '../asl/fingerspelling';
import {
  VSL_CORE_DICTIONARY,
  VSL_ALPHABET_DATA,
  VSL_NUMBERS_DATA,
  VslDictionaryEntry
} from '../vsl/vslDictionary';
import { CategoryBar } from '../components/dictionary/CategoryBar';
import { useAppStore } from '../stores/appStore';
import { useTranslationStore } from '../stores/translationStore';
import { usePlayerStore } from '../stores/playerStore';
import { useSettingsStore } from '../stores/settingsStore';
import { DictionaryItem } from '../types';
import {
  Search,
  BookOpen,
  CheckCircle2,
  Play,
  Hand,
  Sparkles,
  Type,
  Hash,
  ExternalLink,
  Globe2
} from 'lucide-react';

export const Dictionary: React.FC = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('all');
  const [activeTab, setActiveTab] = useState<'words' | 'alphabet' | 'numbers'>('words');

  const { openWordDetail, setRoute } = useAppStore();
  const { translateText } = useTranslationStore();
  const { settings, updateSetting } = useSettingsStore();

  const isVsl = settings.signLanguage === 'vsl';

  // --- VSL Data Arrays ---
  const vslList = useMemo(() => {
    return Object.values(VSL_CORE_DICTIONARY);
  }, []);

  const filteredVslWords = useMemo(() => {
    return vslList.filter((item) => {
      const q = searchQuery.toLowerCase().trim();
      if (!q) return true;
      return (
        item.meaningVi.toLowerCase().includes(q) ||
        item.gloss.toLowerCase().includes(q) ||
        item.matchPhrases.some((p) => p.toLowerCase().includes(q))
      );
    });
  }, [vslList, searchQuery]);

  // --- ASL Data Arrays ---
  const filteredAslWords = useMemo(() => {
    return ASL_DICTIONARY.filter((item) => {
      const matchesSearch =
        item.word.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.meaningVi.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.gloss.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesCat = activeCategory === 'all' || item.category === activeCategory;
      return matchesSearch && matchesCat;
    });
  }, [searchQuery, activeCategory]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: ASL_DICTIONARY.length };
    for (const item of ASL_DICTIONARY) {
      counts[item.category] = (counts[item.category] || 0) + 1;
    }
    return counts;
  }, []);

  const handlePlayVsl = async (e: React.MouseEvent, entry: VslDictionaryEntry) => {
    e.stopPropagation();
    try {
      const sentence = entry.meaningVi.split('/')[0].trim();
      const result = await translateText(sentence, false);
      if (result.clip || (result.tokens && result.tokens.length > 0)) {
        usePlayerStore.getState().playClipNow(result.clip, sentence, entry.gloss, result.tokens);
        setRoute('home');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handlePlayAslWord = async (e: React.MouseEvent, item: DictionaryItem) => {
    e.stopPropagation();
    try {
      const result = await translateText(item.word, false);
      if (result.clip || (result.tokens && result.tokens.length > 0)) {
        usePlayerStore.getState().playClipNow(result.clip, item.word, item.gloss, result.tokens);
        setRoute('home');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handlePlayLetter = async (char: string) => {
    try {
      const result = await translateText(char, false);
      if (result.clip || (result.tokens && result.tokens.length > 0)) {
        usePlayerStore.getState().playClipNow(result.clip, `Chữ ${char}`, `fs-${char}`, result.tokens);
        setRoute('home');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handlePlayNumber = async (num: string) => {
    try {
      const result = await translateText(num, false);
      if (result.clip || (result.tokens && result.tokens.length > 0)) {
        usePlayerStore.getState().playClipNow(result.clip, `Số ${num}`, `NUM_${num}`, result.tokens);
        setRoute('home');
      }
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="flex flex-col h-full w-full bg-[#F5F6F8] overflow-hidden select-none">
      <Header
        title={isVsl ? 'Từ điển Ký hiệu VSL (Việt Nam)' : 'Từ điển Ký hiệu ASL (Mỹ)'}
        showBack
      />

      <main className="flex-1 overflow-y-auto p-4 sm:p-6 max-w-2xl w-full mx-auto space-y-4">
        {/* Sign Language Standard Selector Pill */}
        <div className="bg-white p-2.5 rounded-xl border border-black/10 shadow-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Globe2 size={16} className="text-[#1447A6]" />
            <span className="text-xs font-bold text-[#373F41]">Hệ chuẩn ký hiệu:</span>
          </div>
          <div className="flex gap-1.5">
            <button
              onClick={() => updateSetting('signLanguage', 'vsl')}
              className={`px-3 py-1 text-xs font-bold rounded-lg transition-all ${
                isVsl
                  ? 'bg-[#1447A6] text-white shadow-xs'
                  : 'bg-black/5 text-[#4B4B4B] hover:text-[#1447A6]'
              }`}
            >
              VSL (Việt Nam - Chuẩn Hà Nội)
            </button>
            <button
              onClick={() => updateSetting('signLanguage', 'asl')}
              className={`px-3 py-1 text-xs font-bold rounded-lg transition-all ${
                !isVsl
                  ? 'bg-[#1447A6] text-white shadow-xs'
                  : 'bg-black/5 text-[#4B4B4B] hover:text-[#1447A6]'
              }`}
            >
              ASL (Mỹ)
            </button>
          </div>
        </div>

        {/* Search Bar */}
        <div className="relative">
          <div className="absolute inset-y-0 left-3.5 flex items-center pointer-events-none text-[#939293]">
            <Search size={18} />
          </div>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              isVsl
                ? 'Tìm ký hiệu VSL (Xin chào, Cảm ơn, Ăn cơm, Bạn tên là gì...)'
                : 'Tìm từ ASL, nghĩa tiếng Việt, Gloss...'
            }
            className="w-full pl-10 pr-4 py-3 bg-white rounded-xl border border-black/10 text-sm text-[#373F41] placeholder:text-[#939293]/70 focus:outline-none focus:border-[#1447A6] shadow-xs"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute inset-y-0 right-3 flex items-center text-xs text-[#939293] hover:text-[#373F41]"
            >
              Xóa
            </button>
          )}
        </div>

        {/* Tab Switcher */}
        <div className="flex bg-black/5 p-1 rounded-xl">
          <button
            onClick={() => setActiveTab('words')}
            className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
              activeTab === 'words'
                ? 'bg-white text-[#1447A6] shadow-xs'
                : 'text-[#4B4B4B] hover:text-[#1447A6]'
            }`}
          >
            <BookOpen size={15} />
            <span>
              {isVsl
                ? `Ký hiệu giao tiếp VSL (${vslList.length})`
                : `Từ vựng ASL (${ASL_DICTIONARY.length})`}
            </span>
          </button>
          <button
            onClick={() => setActiveTab('alphabet')}
            className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
              activeTab === 'alphabet'
                ? 'bg-white text-[#1447A6] shadow-xs'
                : 'text-[#4B4B4B] hover:text-[#1447A6]'
            }`}
          >
            <Type size={15} />
            <span>{isVsl ? 'Chữ cái VSL (29 chữ)' : 'Chữ cái ASL (A-Z)'}</span>
          </button>
          {isVsl && (
            <button
              onClick={() => setActiveTab('numbers')}
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                activeTab === 'numbers'
                  ? 'bg-white text-[#1447A6] shadow-xs'
                  : 'text-[#4B4B4B] hover:text-[#1447A6]'
              }`}
            >
              <Hash size={15} />
              <span>Chữ số (0 - 10)</span>
            </button>
          )}
        </div>

        {/* --- TAB 1: WORDS / SIGNS --- */}
        {activeTab === 'words' && isVsl && (
          <div className="space-y-3">
            <div className="bg-white p-3 rounded-xl border border-black/5 text-xs text-[#939293] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                <span>Ký hiệu đối chiếu trực tiếp từ Từ điển Điếc Hà Nội & Bộ GD&ĐT / UNICEF</span>
              </div>
              <a
                href="https://talkingdictionary.swarthmore.edu/vietnamese_sign/"
                target="_blank"
                rel="noreferrer"
                className="text-xs font-bold text-[#1447A6] hover:underline flex items-center gap-1"
              >
                <span>Hanoi Video</span>
                <ExternalLink size={12} />
              </a>
            </div>

            <div className="space-y-2.5">
              {filteredVslWords.length === 0 ? (
                <div className="text-center py-12 bg-white rounded-xl border border-black/5 text-[#939293]">
                  <BookOpen size={32} className="mx-auto mb-2 opacity-50" />
                  <p className="text-sm font-medium">Không tìm thấy ký hiệu VSL phù hợp</p>
                </div>
              ) : (
                filteredVslWords.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-4 bg-white rounded-xl border border-black/5 hover:border-[#1447A6]/30 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 group transition-all"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <h4 className="font-bold text-base text-[#373F41]">
                          {entry.meaningVi}
                        </h4>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#D6E5F9] text-[#1447A6] font-bold">
                          {entry.gloss}
                        </span>
                      </div>
                      <p className="text-xs text-[#4B4B4B] leading-relaxed">
                        <strong className="text-[#373F41]">Thế tay:</strong> {entry.vslPhonology.handshape}
                      </p>
                      <p className="text-xs text-[#939293]">
                        <strong className="text-[#4B4B4B]">Biểu cảm & Di chuyển:</strong> {entry.vslPhonology.nonManual}
                      </p>
                      <div className="flex items-center gap-2 pt-1">
                        <a
                          href={entry.referenceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] font-semibold text-[#1447A6] hover:underline flex items-center gap-1"
                        >
                          <ExternalLink size={11} />
                          <span>Video đối chiếu: {entry.referenceSource.split('&')[0]}</span>
                        </a>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      <button
                        onClick={(e) => handlePlayVsl(e, entry)}
                        className="px-3.5 py-2 rounded-xl bg-[#1447A6] text-white hover:bg-[#0D3480] flex items-center gap-1.5 font-bold text-xs shadow-xs transition-colors"
                        title="Xem 3D Avatar biểu diễn"
                      >
                        <Play size={13} fill="currentColor" />
                        <span>Xem 3D</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ASL Words List */}
        {activeTab === 'words' && !isVsl && (
          <>
            <CategoryBar
              categories={CATEGORIES}
              activeCategory={activeCategory}
              onSelectCategory={setActiveCategory}
              categoryCounts={categoryCounts}
            />

            <div className="space-y-2">
              {filteredAslWords.map((item) => (
                <div
                  key={item.id}
                  onClick={() => openWordDetail(item)}
                  className="p-3.5 bg-white rounded-xl border border-black/5 hover:border-[#1447A6]/30 shadow-xs flex items-center justify-between cursor-pointer active:scale-[0.99] transition-all group"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-[#D6E5F9]/60 text-[#1447A6] flex items-center justify-center font-bold text-sm shrink-0 group-hover:bg-[#1447A6] group-hover:text-white transition-colors">
                      {item.word[0].toUpperCase()}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-bold text-sm text-[#373F41] capitalize">
                          {item.word}
                        </h4>
                        <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-gray-100 text-[#4B4B4B] font-semibold">
                          {item.gloss}
                        </span>
                      </div>
                      <p className="text-xs text-[#1447A6] font-medium mt-0.5">
                        {item.meaningVi}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={(e) => handlePlayAslWord(e, item)}
                      className="w-8 h-8 rounded-full bg-[#D6E5F9] text-[#1447A6] hover:bg-[#1447A6] hover:text-white flex items-center justify-center transition-colors"
                      title="Phát ký hiệu này"
                    >
                      <Play size={14} fill="currentColor" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {/* --- TAB 2: ALPHABET --- */}
        {activeTab === 'alphabet' && isVsl && (
          <div className="space-y-3">
            <div className="bg-white p-3 rounded-xl border border-black/5 text-xs text-[#939293] flex items-center gap-2">
              <Sparkles size={16} className="text-[#1447A6] shrink-0" />
              <span>
                29 ký tự chữ cái ngón tay tiếng Việt VSL (bao gồm các chữ cái đặc thù Ă, Â, Đ, Ê, Ô, Ơ, Ư).
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {Object.values(VSL_ALPHABET_DATA).map((entry) => (
                <div
                  key={entry.letter}
                  onClick={() => handlePlayLetter(entry.letter)}
                  className="p-3 bg-white rounded-xl border border-black/5 hover:border-[#1447A6] hover:shadow-xs cursor-pointer transition-all flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="w-8 h-8 rounded-lg bg-[#D6E5F9] text-[#1447A6] font-black text-lg flex items-center justify-center">
                      {entry.letter}
                    </span>
                    <Play size={14} className="text-[#1447A6]" fill="currentColor" />
                  </div>
                  <p className="text-[11px] text-[#4B4B4B] font-medium mt-1 line-clamp-2">
                    {entry.handshapeVi}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ASL Alphabet */}
        {activeTab === 'alphabet' && !isVsl && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {ASL_ALPHABET.map((item) => (
              <div
                key={item.char}
                onClick={() => handlePlayLetter(item.char)}
                className="p-3 bg-white rounded-xl border border-black/5 hover:border-[#1447A6] hover:shadow-sm cursor-pointer transition-all flex flex-col justify-between"
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="w-8 h-8 rounded-lg bg-[#D6E5F9] text-[#1447A6] font-black text-lg flex items-center justify-center">
                    {item.char}
                  </span>
                  <Play size={14} className="text-[#1447A6]" fill="currentColor" />
                </div>
                <p className="text-[11px] text-[#4B4B4B] font-medium mt-1 line-clamp-2">
                  {item.handshapeVi}
                </p>
              </div>
            ))}
          </div>
        )}

        {/* --- TAB 3: NUMBERS (VSL) --- */}
        {activeTab === 'numbers' && isVsl && (
          <div className="space-y-3">
            <div className="bg-white p-3 rounded-xl border border-black/5 text-xs text-[#939293] flex items-center gap-2">
              <Sparkles size={16} className="text-[#1447A6] shrink-0" />
              <span>Chữ số VSL từ 0 đến 10 theo chuẩn cộng đồng Người Điếc Việt Nam.</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {Object.values(VSL_NUMBERS_DATA).map((entry) => (
                <div
                  key={entry.letter}
                  onClick={() => handlePlayNumber(entry.letter)}
                  className="p-3 bg-white rounded-xl border border-black/5 hover:border-[#1447A6] hover:shadow-xs cursor-pointer transition-all flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="w-8 h-8 rounded-lg bg-[#D6E5F9] text-[#1447A6] font-black text-lg flex items-center justify-center">
                      {entry.letter}
                    </span>
                    <Play size={14} className="text-[#1447A6]" fill="currentColor" />
                  </div>
                  <p className="text-[11px] text-[#4B4B4B] font-medium mt-1 line-clamp-2">
                    {entry.handshapeVi}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
