import React from 'react';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { BookOpen, ExternalLink, Globe2, Video } from 'lucide-react';
import { Header } from '../components/common/Header';
import { useAppStore } from '../stores/appStore';
import { AlphabetLesson, LETTER_LESSONS, TONE_LESSONS } from '../lessons/alphabetLessons';

const LessonCard: React.FC<{ lesson: AlphabetLesson }> = ({ lesson }) => {
  const showToast = useAppStore((state) => state.showToast);

  const openLesson = async (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!Capacitor.isNativePlatform()) return;

    event.preventDefault();
    try {
      await Browser.open({ url: lesson.url });
    } catch (error) {
      console.error('Failed to open lesson source', error);
      showToast('Không mở được video. Hãy kiểm tra kết nối mạng và thử lại.');
    }
  };

  return (
    <a
      href={lesson.url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={openLesson}
      aria-label={`${lesson.label}: mở trang nguồn để xem video`}
      className="group flex min-h-44 flex-col rounded-2xl border border-[#E1E6EF] bg-white p-4 shadow-sm transition-colors hover:border-[#1447A6] hover:bg-[#F8FBFF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1447A6]"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="flex h-12 min-w-12 items-center justify-center rounded-xl bg-[#D6E5F9] px-2 text-2xl font-extrabold text-[#1447A6]">
          {lesson.symbol}
        </span>
        <ExternalLink size={17} className="mt-1 shrink-0 text-[#70839D] group-hover:text-[#1447A6]" aria-hidden="true" />
      </div>
      <h3 className="mt-3 text-sm font-bold text-[#373F41]">{lesson.label}</h3>
      <p className="mt-1 text-xs leading-5 text-[#68778B]">{lesson.regions.join(' · ')}</p>
      <span className="mt-auto pt-3 text-xs font-bold text-[#1447A6]">Xem video nguồn →</span>
    </a>
  );
};

export const Lessons: React.FC = () => (
  <>
    <Header />
    <main className="flex-1 overflow-y-auto bg-[#F5F6F8]">
      <div className="mx-auto max-w-5xl px-4 py-6 pb-12 sm:px-6">
        <section className="rounded-2xl bg-[#1447A6] p-5 text-white sm:p-7">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
            <BookOpen size={22} aria-hidden="true" />
          </div>
          <h2 className="text-xl font-extrabold sm:text-2xl">Học bảng chữ cái VSL</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-white/85">
            Chọn một chữ cái hoặc dấu thanh để xem video hướng dẫn ký hiệu. Trang nguồn có thể hiển thị nhiều cách ký hiệu theo vùng.
          </p>
          <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold">
            <span className="rounded-full bg-white/15 px-3 py-1.5">29 chữ cái</span>
            <span className="rounded-full bg-white/15 px-3 py-1.5">5 dấu thanh</span>
          </div>
        </section>

        <section className="mt-7" aria-labelledby="letter-lessons-heading">
          <div className="mb-3 flex items-center gap-2">
            <Video size={19} className="text-[#1447A6]" aria-hidden="true" />
            <h2 id="letter-lessons-heading" className="text-lg font-extrabold text-[#373F41]">Chữ cái</h2>
            <span className="rounded-full bg-[#D6E5F9] px-2 py-0.5 text-xs font-bold text-[#1447A6]">29</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {LETTER_LESSONS.map((lesson) => <LessonCard key={lesson.symbol} lesson={lesson} />)}
          </div>
        </section>

        <section className="mt-8" aria-labelledby="tone-lessons-heading">
          <div className="mb-3 flex items-center gap-2">
            <Video size={19} className="text-[#1447A6]" aria-hidden="true" />
            <h2 id="tone-lessons-heading" className="text-lg font-extrabold text-[#373F41]">Dấu thanh</h2>
            <span className="rounded-full bg-[#D6E5F9] px-2 py-0.5 text-xs font-bold text-[#1447A6]">5</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {TONE_LESSONS.map((lesson) => <LessonCard key={lesson.label} lesson={lesson} />)}
          </div>
        </section>

        <p className="mt-8 flex items-start gap-2 text-xs leading-5 text-[#68778B]">
          <Globe2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          Video mở trên Từ điển Ngôn ngữ Ký hiệu và cần kết nối mạng. Một số trang nguồn gộp các chữ liên quan như A/Ă/Â, E/Ê, O/Ô/Ơ, U/Ư.
        </p>
      </div>
    </main>
  </>
);
