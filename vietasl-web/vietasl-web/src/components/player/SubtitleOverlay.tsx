import React, { useLayoutEffect, useRef } from 'react';
import { usePlayerStore } from '../../stores/playerStore';
import { useTranslationStore } from '../../stores/translationStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { localSubtitleTranslation, type SubtitleLanguage } from '../../asl/subtitleTranslation';
import { canvasStreamer } from '../../three/CanvasStreamer';
import type { SubtitleRange } from '../../asl/subtitleRanges';
import { requestSubtitle } from '../../services/hybridClient';

function TranslatedLine({ sentence, target, range }: { sentence: string; target: SubtitleLanguage; range: SubtitleRange | null }) {
  const local = localSubtitleTranslation(sentence, target);
  const engine = useSettingsStore(s => s.settings.translationEngine);
  const apiKey = useSettingsStore(s => s.settings.geminiApiKey);
  const [remote, setRemote] = React.useState<string | null>(null);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    if (local || engine !== 'hybrid') return;
    const controller = new AbortController();
    setRemote(null);
    setError('');
    async function translate() {
      try {
        const translation = await requestSubtitle(sentence, target, apiKey, controller.signal);
        if (!controller.signal.aborted) setRemote(translation);
      } catch (err) {
        if (controller.signal.aborted) return;
        setRemote('');
        setError(err instanceof TypeError ? 'Kiểm tra kết nối Internet rồi thử lại.' : err instanceof Error ? err.message : 'Dịch phụ đề thất bại.');
      }
    }
    void translate();
    return () => controller.abort();
  }, [sentence, target, engine, apiKey, local]);

  const translation = local ?? (engine === 'hybrid' ? remote : '');
  useLayoutEffect(() => {
    canvasStreamer.setCaptions(sentence, translation ?? '', range);
    return () => canvasStreamer.setCaptions('', '');
  }, [sentence, translation, range]);
  return (
    <p lang={translation ? target : 'vi'} className="mt-1 max-h-[10vh] overflow-y-auto text-sm sm:text-base leading-snug text-neutral-200">
      {translation === null ? 'Đang dịch…' : translation || (engine === 'hybrid' && error) || 'Chưa có bản dịch cho câu này.'}
    </p>
  );
}

export const SubtitleOverlay: React.FC = () => {
  const sentence = usePlayerStore(s => s.subtitleSentence);
  const target = usePlayerStore(s => s.subtitleSignLanguage === 'asl' ? 'vi' : 'en');
  const ranges = usePlayerStore(s => s.subtitleRanges);
  const enabled = usePlayerStore(s => s.showSubtitle);
  const status = usePlayerStore(s => s.status);
  const index = useTranslationStore(s => s.activeSegmentIndex);
  const range = status === 'finished' ? null : ranges[index] ?? null;
  const active = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    const word = active.current;
    const panel = box.current;
    if (!panel || !word) return;
    if (word.offsetTop < panel.scrollTop || word.offsetTop + word.offsetHeight > panel.scrollTop + panel.clientHeight) {
      panel.scrollTop = word.offsetTop - panel.clientHeight / 2;
    }
  }, [range, enabled, sentence]);

  if (!enabled || !sentence || status === 'idle') return null;

  return (
    <div className="absolute inset-x-3 top-12 sm:inset-x-40 sm:top-3 z-10 flex justify-center pointer-events-none">
      <div className="min-w-0 max-w-full rounded-xl bg-neutral-900/90 px-4 py-2 text-center break-words pointer-events-auto">
        <p ref={box} aria-label="Phụ đề" className="relative max-h-[15vh] overflow-y-auto overscroll-contain text-base sm:text-xl leading-snug font-semibold text-white whitespace-pre-wrap">
          {range ? <>
            {sentence.slice(0, range.start)}
            <span ref={active} className="text-green-400 font-bold">{sentence.slice(range.start, range.end)}</span>
            {sentence.slice(range.end)}
          </> : sentence}
        </p>
        <TranslatedLine key={target + sentence} sentence={sentence} target={target} range={range} />
      </div>
    </div>
  );
};
