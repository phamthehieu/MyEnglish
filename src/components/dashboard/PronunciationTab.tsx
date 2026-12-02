import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Ear,
  Lightbulb,
  MessageSquare,
  Mic,
  RotateCcw,
  Snail,
  Sparkles,
  Target,
  TriangleAlert,
  Type,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import type { PronunciationItem, PronunciationLesson, PronunciationQuizItem } from "@/types/pronunciation";
import type { PhonemeChartGroup } from "@/data/phonemes";
import {
  getMastery,
  MASTERY_ACCURACY,
  MASTERY_MIN_DAYS,
  summarizeMastery,
  type MasterySummary,
  type SoundMastery as MasteryEntry,
} from "@/services/pronunciationMastery";
import {
  getPronunciationProgress,
  isLessonPassed,
  loadFastTrackSoundLessons,
  loadPhonemeLessons,
  loadPronunciationLessons,
  nextPronunciationLesson,
  pickDailyBeginnerSound,
  recordPronunciationQuiz,
  recordSayAloud,
  PRONUNCIATION_PASS_RATIO,
  type PronunciationLessonProgress,
  type PronunciationProgress,
} from "@/services/pronunciation";
import { getAllMetPhonemeWords } from "@/services/ipaPhonemes";
import { FAST_TRACK_EXTRA_LESSONS } from "@/data/pronunciation";
import { chosenLevel, getLearningTrack, isBeginner } from "@/services/learnerProfile";
import { PATTERNS } from "@/data/patterns";
import { buildPathStages } from "@/services/roadmap/stages";
import { currentStage, getRoadmap } from "@/services/roadmap/state";
import { handleSpeak, SLOW_RATE, AUTO_SPEAK_DELAY_MS } from "../review/speech";
import { PAGE_CONTAINER } from "./shared";
import { PRONUNCIATION_AUTOSTART_KEY, takeAutostart, takePronunciationTarget } from "./runTask";
import { DayFlowNext, useDayFlow } from "./DayFlowContext";
import { buildPhonemeChallenge, type PhonemeChallengeSession } from "@/services/phonemeMatcher";
import { getWordsLite } from "@/services/db";
import { MicCheck } from "./PronunciationMicCheck";
import SoundSession, { lessonFromPair } from "./SoundSession";
import SoundIntro from "./SoundIntro";
import { asrAvailable, canCheckSpeech } from "@/services/pronunciationCheck";
import InfoTip from "../ui/InfoTip";
import { getTeacherGuide, getWordCollocation } from "@/services/pronunciationTips";
import { playSound } from "@/services/sound";
import { useBackHandler } from "@/lib/backNavigation";

const PRACTICE_OVERLAY =
  "fixed inset-0 z-40 flex flex-col bg-[#f7f8fa] dark:bg-zinc-950 overflow-hidden px-3 sm:px-4 md:px-6 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-[calc(env(safe-area-inset-bottom)+0.75rem)] select-none";

/** The three steps of a lesson, one on screen at a time so the exercise is never below the theory */
type Step = "learn" | "say" | "quiz";

/** Questions needed to pass a quiz of `total` questions */
function passMark(total: number): number {
  return Math.ceil(total * PRONUNCIATION_PASS_RATIO - 1e-9);
}

/**
 * Window keyboard shortcuts for the step on screen. `handler` returns true when it used the key. Typing
 * fields and open dialogs keep their keys; a focused button is blurred so Space/Enter do not click it too.
 */
function useShortcuts(handler: (e: KeyboardEvent) => boolean | void) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (e.key === "Enter" && active && (active.tagName === "BUTTON" || active.tagName === "A")) return;
      if (ref.current(e)) {
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex items-center justify-center min-w-[1.25rem] h-5 px-1 rounded border border-slate-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 text-[10px] font-mono font-semibold text-slate-600 dark:text-zinc-300">
      {children}
    </kbd>
  );
}

function ProgressBar({ value, tone = "violet" }: { value: number; tone?: "violet" | "emerald" }) {
  return (
    <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
      <div
        className={`h-full rounded-full transition-all ${tone === "emerald" ? "bg-green-600" : "bg-teal-700 dark:bg-teal-500"}`}
        style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }}
      />
    </div>
  );
}

const MASTERY_LABEL: Record<MasterySummary["level"], string> = { new: "Chưa học", learning: "Đang học", mastered: "Thành thạo" };
const MASTERY_BAR: Record<MasterySummary["level"], string> = { new: "bg-slate-300 dark:bg-zinc-600", learning: "bg-amber-500", mastered: "bg-green-500" };

/** Tooltip text of a mastery summary */
function masteryHint(m: MasterySummary): string {
  if (m.level === "new") return "Chưa luyện";
  return `${MASTERY_LABEL[m.level]} ${m.percent}% · ${m.answers} câu gần nhất${m.accuracy !== null ? ` đúng ${Math.round(m.accuracy * 100)}%` : ""} · ${m.goodDays}/${MASTERY_MIN_DAYS} ngày đạt · ${m.wordsMet}/${m.wordsTarget} từ`;
}

/** The thin bar under a sound on the chart */
function MasteryBar({ summary }: { summary: MasterySummary }) {
  return (
    <div className="mt-1.5 h-1 w-full rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden" aria-label={masteryHint(summary)}>
      <div className={`h-full rounded-full transition-all ${MASTERY_BAR[summary.level]}`} style={{ width: `${summary.percent}%` }} />
    </div>
  );
}

/** What the mastery of one lesson is made of, so the learner sees what to practise next */
function MasteryPanel({ summary }: { summary: MasterySummary }) {
  const rows: Array<{ label: string; value: string; done: boolean }> = [
    {
      label: `Đúng ≥ ${Math.round(MASTERY_ACCURACY * 100)}% ở các câu gần nhất`,
      value: summary.accuracy === null ? "chưa có câu nào" : `${Math.round(summary.accuracy * 100)}% (${summary.answers} câu)`,
      done: summary.accuracy !== null && summary.accuracy >= MASTERY_ACCURACY && summary.answers >= 10,
    },
    {
      label: `Đạt ở ${MASTERY_MIN_DAYS} ngày khác nhau`,
      value: `${Math.min(summary.goodDays, MASTERY_MIN_DAYS)}/${MASTERY_MIN_DAYS} ngày`,
      done: summary.goodDays >= MASTERY_MIN_DAYS,
    },
    {
      label: "Đã nghe hoặc đọc các từ mẫu",
      value: `${Math.min(summary.wordsMet, summary.wordsTarget)}/${summary.wordsTarget} từ`,
      done: summary.wordsMet >= summary.wordsTarget,
    },
  ];
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-3.5 md:p-4 space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">Độ thành thạo</span>
        <span className="font-bold text-slate-800 dark:text-zinc-200">
          {MASTERY_LABEL[summary.level]} · {summary.percent}%
        </span>
      </div>
      <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
        <div className={`h-full rounded-full transition-all ${MASTERY_BAR[summary.level]}`} style={{ width: `${summary.percent}%` }} />
      </div>
      <ul className="space-y-1 text-xs text-slate-600 dark:text-zinc-400">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5">
              <span className={r.done ? "text-green-700 dark:text-green-400" : "text-slate-500"}>{r.done ? "✓" : "○"}</span>
              {r.label}
            </span>
            <span className="font-medium text-slate-800 dark:text-zinc-200 shrink-0">{r.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Small round button that speaks `text` (slow with `slow`) */
function PlayButton({ text, slow, title, className = "" }: { text: string; slow?: boolean; title?: string; className?: string }) {
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        handleSpeak(text, slow ? SLOW_RATE : undefined);
      }}
      title={title ?? (slow ? "Nghe chậm" : "Nghe")}
      className={`flex h-10 w-10 items-center justify-center rounded-full shrink-0 ${
        slow
          ? "text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800"
          : "text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-400/10 hover:bg-teal-100 dark:hover:bg-teal-400/20"
      } ${className}`}
    >
      {slow ? <Snail className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
    </button>
  );
}

/** One word/phrase with its IPA and real-life sentence context: click to hear phrase or word, snail plays it slowly */
function SoundItem({ item }: { item: PronunciationItem }) {
  const collocation = getWordCollocation(item.text, item.note, item.phrase, item.phraseVn);
  const hasDistinctPhrase = collocation.phrase.toLowerCase() !== item.text.toLowerCase();
  return (
    <div className="flex flex-col rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden hover:border-teal-600/50 transition-colors">
      <div className="flex items-stretch">
        <button
          onClick={() => handleSpeak(hasDistinctPhrase ? collocation.phrase : item.text)}
          title="Nghe câu mẫu"
          className="flex-1 min-w-0 min-h-12 flex items-start gap-2.5 px-3 py-2.5 text-left hover:bg-teal-50/60 dark:hover:bg-teal-400/5"
        >
          <Volume2 className="w-4 h-4 mt-1 shrink-0 text-teal-700 dark:text-teal-400" />
          <span className="min-w-0 flex-1 space-y-0.5">
            <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-base font-bold text-slate-900 dark:text-zinc-100">{item.text}</span>
              <span className="text-xs font-mono text-teal-700 dark:text-teal-400">{item.ipa}</span>
            </span>
            {item.note && <span className="block text-xs text-slate-500 dark:text-zinc-400">{item.note}</span>}
            {hasDistinctPhrase && (
              <span className="block pt-1 mt-1 border-t border-slate-100 dark:border-zinc-800/80">
                <span className="block text-xs font-semibold text-teal-800 dark:text-teal-300">“{collocation.phrase}”</span>
                {collocation.translation && (
                  <span className="block text-[11px] text-slate-500 dark:text-zinc-400 italic">{collocation.translation}</span>
                )}
              </span>
            )}
          </span>
        </button>
        <div className="flex flex-col border-l border-slate-100 dark:border-zinc-800">
          {hasDistinctPhrase && (
            <button
              onClick={() => handleSpeak(item.text)}
              title={`Nghe riêng từ "${item.text}"`}
              className="flex-1 px-2.5 text-[11px] font-semibold text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-400/10 border-b border-slate-100 dark:border-zinc-800"
            >
              Từ
            </button>
          )}
          <button
            onClick={() => handleSpeak(hasDistinctPhrase ? collocation.phrase : item.text, SLOW_RATE)}
            title="Nghe chậm"
            className="flex-1 px-2.5 flex items-center justify-center text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800"
          >
            <Snail className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

/** Step 1: the theory folded to two lines, then the examples and minimal pairs to listen to */
function LearnStep({ lesson, onNext, onQuiz }: { lesson: PronunciationLesson; onNext: () => void; onQuiz: () => void }) {
  const [theoryOpen, setTheoryOpen] = useState(false);
  useShortcuts((e) => {
    if (e.key === "Enter") {
      onNext();
      return true;
    }
  });
  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
        <button
          onClick={() => setTheoryOpen((o) => !o)}
          aria-expanded={theoryOpen}
          className="w-full min-h-12 flex items-center gap-2 px-4 py-2.5 text-left text-sm font-semibold text-slate-900 dark:text-zinc-100"
        >
          <Lightbulb className="w-4 h-4 shrink-0 text-teal-700 dark:text-teal-300" />
          <span className="flex-1">Giải thích và cách phát âm</span>
          <span className="text-xs font-semibold text-teal-700 dark:text-teal-300">{theoryOpen ? "Thu gọn" : "Đọc đầy đủ"}</span>
          <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${theoryOpen ? "rotate-180" : ""}`} />
        </button>
        <div className="px-4 pb-3 space-y-2 text-sm leading-relaxed text-slate-700 dark:text-zinc-300">
          {theoryOpen ? (
            <>
              {lesson.intro.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
              <ul className="list-disc pl-5 space-y-1 pt-1">
                {lesson.tips.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </>
          ) : (
            <p className="line-clamp-2">{lesson.intro[0]}</p>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold text-slate-500 dark:text-zinc-400">Bấm vào câu mẫu để nghe ngữ cảnh thực tế (nút "Từ" bên phải để nghe lẻ)</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {lesson.examples.map((item) => (
            <SoundItem key={item.text} item={item} />
          ))}
        </div>
      </div>

      {lesson.pairs && lesson.pairs.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-slate-500 dark:text-zinc-400">Cặp dễ nhầm: đặt cạnh nhau trong câu để nghe sự khác biệt</p>
          <div className="grid gap-2.5">
            {lesson.pairs.map((pair) => (
              <div key={`${pair.a.text}-${pair.b.text}`} className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-stretch gap-2">
                <SoundItem item={pair.a} />
                <span className="text-xs font-bold text-slate-400 self-center text-center">vs</span>
                <SoundItem item={pair.b} />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        <button onClick={onQuiz} className="min-h-12 px-4 rounded-2xl text-base font-semibold text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-400/10">
          Làm bài nghe ngay
        </button>
        <button
          onClick={onNext}
          className="min-h-12 px-5 rounded-2xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-800 text-white text-base font-semibold shadow-sm justify-center inline-flex items-center gap-1.5"
        >
          Tiếp: Luyện đọc câu mẫu <ArrowRight className="w-4 h-4" /> <Kbd>Enter</Kbd>
        </button>
      </div>
    </div>
  );
}


/** Step 2: listen, say the sentence/phrase aloud, rate yourself: each item logged as a "say_aloud" event */
function SayAloud({
  lessonId,
  lesson,
  items,
  onQuiz,
}: {
  lessonId: string;
  lesson: PronunciationLesson;
  items: PronunciationItem[];
  onQuiz: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [round, setRound] = useState(0);
  const [okCount, setOkCount] = useState(0);
  // The round's items, and once at the end again each item not read right ("Chưa chắc", or a miss on the mic)
  const [list, setList] = useState<PronunciationItem[]>(items);
  const retried = useRef<Set<string>>(new Set());
  const total = list.length;
  const finished = index >= total;
  const item = finished ? undefined : list[index];
  const collocation = item ? getWordCollocation(item.text, item.note, item.phrase, item.phraseVn) : null;
  const targetSpeech = collocation ? collocation.phrase : item?.text ?? "";

  useEffect(() => {
    if (!item || !targetSpeech) return;
    const t = setTimeout(() => handleSpeak(targetSpeech), AUTO_SPEAK_DELAY_MS);
    return () => clearTimeout(t);
  }, [item, targetSpeech, round]);

  const rate = (ok: boolean) => {
    if (!item) return;
    recordSayAloud(lessonId, item.text, ok);
    if (ok) setOkCount((n) => n + 1);
    else if (!retried.current.has(item.text)) {
      retried.current.add(item.text);
      setList((l) => [...l, item]);
    }
    setIndex((i) => i + 1);
  };
  const again = () => {
    setIndex(0);
    setOkCount(0);
    setList(items);
    retried.current = new Set();
    setRound((r) => r + 1);
  };

  useShortcuts((e) => {
    if (finished) {
      if (e.key === "Enter") onQuiz();
      else if (e.key.toLowerCase() === "r") again();
      else return false;
      return true;
    }
    if (!item) return false;
    const k = e.key.toLowerCase();
    if (e.key === " ") handleSpeak(targetSpeech);
    else if (k === "s") handleSpeak(targetSpeech, SLOW_RATE);
    else if (e.key === "1" || e.key === "Enter") rate(true);
    else if (e.key === "2") rate(false);
    else return false;
    return true;
  });

  if (total === 0) return null;

  if (finished) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-5 space-y-3 text-center">
        <p className="text-lg font-semibold text-green-700 dark:text-green-300">
          Đã luyện đọc {items.length} câu mẫu, đạt {okCount}/{items.length} 👏
        </p>
        <p className="text-sm text-slate-600 dark:text-zinc-400">Giờ kiểm tra phản xạ tai nghe qua bài tập ngắn nhé.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <button onClick={again} className="min-h-12 px-5 rounded-2xl border border-teal-700/30 bg-white text-teal-800 hover:bg-teal-50 dark:border-teal-400/40 dark:bg-transparent dark:text-teal-300 dark:hover:bg-teal-400/10 text-base font-semibold justify-center inline-flex items-center gap-1.5">
            <RotateCcw className="w-4 h-4" /> Đọc lại vòng nữa <Kbd>R</Kbd>
          </button>
          <button onClick={onQuiz} className="min-h-12 px-5 rounded-2xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-800 text-white text-base font-semibold shadow-sm justify-center inline-flex items-center gap-1.5">
            Làm bài nghe <ArrowRight className="w-4 h-4" /> <Kbd>Enter</Kbd>
          </button>
        </div>
      </div>
    );
  }
  if (!item || !collocation) return null;

  const hasDistinctPhrase = collocation.phrase.toLowerCase() !== item.text.toLowerCase();

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-3.5 md:p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-zinc-400">
          <span className="inline-flex items-center gap-1.5 font-semibold text-teal-800 dark:text-teal-300">
            <Mic className="w-4 h-4" /> Đọc câu giao tiếp thực tế có chứa âm trọng tâm
          </span>
          <span>
            Câu {index + 1}/{total}
          </span>
        </div>
        <ProgressBar value={index / total} tone="emerald" />
        <div className="flex flex-col items-center gap-2.5 py-2">
          <div className="w-full rounded-2xl border border-teal-200/80 dark:border-teal-900/60 bg-teal-50/40 dark:bg-teal-950/20 p-4 text-center space-y-2">
            <div className="inline-flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">
              <MessageSquare className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Câu / Cụm từ thực tế</span>
            </div>
            <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-zinc-100 leading-snug">
              “{collocation.phrase}”
            </div>
            {collocation.translation && (
              <div className="text-sm text-slate-600 dark:text-zinc-400 italic">
                {collocation.translation}
              </div>
            )}
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              <button
                onClick={() => handleSpeak(collocation.phrase)}
                className="min-h-10 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shadow-2xs"
              >
                <Volume2 className="w-4 h-4" /> Nghe cả câu <Kbd>Space</Kbd>
              </button>
              <button
                onClick={() => handleSpeak(collocation.phrase, SLOW_RATE)}
                className="min-h-10 px-3.5 rounded-xl border border-teal-700/30 dark:border-teal-500/30 bg-white dark:bg-zinc-900 text-teal-800 dark:text-teal-300 text-xs sm:text-sm font-semibold hover:bg-teal-50 dark:hover:bg-teal-950/40 inline-flex items-center gap-1.5"
              >
                <Snail className="w-4 h-4" /> Nghe chậm <Kbd>S</Kbd>
              </button>
            </div>
          </div>

          {hasDistinctPhrase && (
            <div className="w-full rounded-xl border border-slate-200/80 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-800/40 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Từ / Cụm trọng tâm:</span>
                <span className="text-base font-bold text-slate-900 dark:text-zinc-100">{item.text}</span>
                <span className="text-sm font-mono text-teal-700 dark:text-teal-400">{item.ipa}</span>
                {item.note && <span className="text-xs text-slate-500 dark:text-zinc-400">({item.note})</span>}
              </div>
              <button
                onClick={() => handleSpeak(item.text)}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-teal-700 dark:text-teal-300 hover:bg-teal-50 inline-flex items-center gap-1"
              >
                <Volume2 className="w-3.5 h-3.5" /> Nghe riêng từ
              </button>
            </div>
          )}

          {getTeacherGuide(item.text, item.ipa, lesson.title) && (
            <div className="w-full rounded-2xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 p-3.5 space-y-2 text-left my-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900 dark:text-amber-200 uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>Mẹo giáo viên · {getTeacherGuide(item.text, item.ipa, lesson.title)!.soundTitle}</span>
              </div>
              <div className="space-y-1.5 text-xs text-slate-700 dark:text-zinc-300 leading-relaxed">
                <p>
                  <span className="inline-flex items-center gap-1 font-bold text-slate-900 dark:text-zinc-100">
                    <Mic className="w-3.5 h-3.5 shrink-0 text-teal-700 dark:text-teal-300" aria-hidden="true" />
                    <span>Khẩu hình: </span>
                  </span>
                  {getTeacherGuide(item.text, item.ipa, lesson.title)!.mouthAnchor}
                </p>
                {getTeacherGuide(item.text, item.ipa, lesson.title)!.phonicsRule && (
                  <p>
                    <span className="inline-flex items-center gap-1 font-bold text-slate-900 dark:text-zinc-100">
                      <Type className="w-3.5 h-3.5 shrink-0 text-teal-700 dark:text-teal-300" aria-hidden="true" />
                      <span>Mẹo mặt chữ: </span>
                    </span>
                    {getTeacherGuide(item.text, item.ipa, lesson.title)!.phonicsRule}
                  </p>
                )}
                {getTeacherGuide(item.text, item.ipa, lesson.title)!.pitfall && (
                  <p className="text-amber-800 dark:text-amber-300/90">
                    <span className="inline-flex items-center gap-1 font-bold">
                      <TriangleAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Tránh nhầm: </span>
                    </span>
                    {getTeacherGuide(item.text, item.ipa, lesson.title)!.pitfall}
                  </p>
                )}
              </div>
            </div>
          )}
          <div className="w-full border-t border-slate-100 dark:border-zinc-800/80 my-1" />
          <MicCheck lesson={lesson} item={item} phrase={collocation.phrase} onPassed={() => rate(true)} />
        </div>
        {asrAvailable() && canCheckSpeech(lesson, item.text, collocation.phrase) ? (
          <div className="pt-1 flex items-center justify-center gap-3 text-xs text-slate-500 dark:text-zinc-400">
            <span className="inline-flex items-center gap-1">
              <VolumeX className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Không tiện nói to?</span>
            </span>
            <button
              type="button"
              onClick={() => rate(true)}
              className="font-semibold text-teal-700 dark:text-teal-400 underline underline-offset-2 hover:text-teal-800 dark:hover:text-teal-300"
            >
              Tự nhẩm · Qua câu →
            </button>
            <span className="text-slate-300 dark:text-zinc-700">·</span>
            <button
              type="button"
              onClick={() => rate(false)}
              className="font-medium text-slate-500 dark:text-zinc-400 hover:text-slate-700 dark:hover:text-zinc-300"
            >
              Chưa chắc
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => rate(true)}
              className="min-h-14 px-3 rounded-2xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-800 text-white text-base font-semibold shadow-sm inline-flex items-center justify-center gap-2"
            >
              <Check className="w-4 h-4" /> Đã đọc chuẩn <Kbd>1</Kbd>
            </button>
            <button
              type="button"
              onClick={() => rate(false)}
              className="min-h-14 px-3 rounded-2xl border border-teal-700/30 bg-white text-teal-800 hover:bg-teal-50 dark:border-teal-400/40 dark:bg-transparent dark:text-teal-300 dark:hover:bg-teal-400/10 text-base font-semibold inline-flex items-center justify-center gap-2"
            >
              Chưa chắc, câu khác <Kbd>2</Kbd>
            </button>
          </div>
        )}
      </div>
      <p className="text-xs text-center text-slate-500 dark:text-zinc-400">
        Đọc cả câu mẫu (hoặc từ trọng tâm) thành tiếng để luyện nối âm và ngữ điệu tự nhiên.
      </p>
    </div>
  );
}

/** Plain lowercase words can be played back after answering, to hear the contrast (not "/t/" or "COM-pu-ter") */
const SPEAKABLE = /^[a-z]+$/;

/** Step 3: the graded listening quiz. Saved with recordPronunciationQuiz once the last question is answered */
function Quiz({
  lesson,
  nextLesson,
  onOpenNext,
  onReview,
  onBack,
}: {
  lesson: PronunciationLesson;
  nextLesson: () => PronunciationLesson | null;
  onOpenNext: (id: string) => void;
  onReview: () => void;
  onBack: () => void;
}) {
  const total = lesson.quiz.length;
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [correct, setCorrect] = useState(0);
  const [wrong, setWrong] = useState<PronunciationQuizItem[]>([]);
  const [result, setResult] = useState<{ correct: number; passed: boolean; next: PronunciationLesson | null } | null>(null);
  const q = result ? undefined : lesson.quiz[index];

  useEffect(() => {
    if (!q) return;
    const t = setTimeout(() => handleSpeak(q.say), AUTO_SPEAK_DELAY_MS);
    return () => clearTimeout(t);
  }, [q]);

  const advanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current);
    };
  }, []);

  const restart = () => {
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    setIndex(0);
    setPicked(null);
    setCorrect(0);
    setWrong([]);
    setResult(null);
  };

  const advance = (nextCorrect: number) => {
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    if (index + 1 >= total) {
      const passed = recordPronunciationQuiz(lesson.id, nextCorrect, total, new Date(), lesson.quiz.map((x) => x.say));
      playSound("complete");
      setResult({ correct: nextCorrect, passed, next: passed ? nextLesson() : null });
    } else {
      setIndex((i) => i + 1);
      setPicked(null);
    }
  };

  const choose = (opt: string) => {
    if (!q || picked) return;
    setPicked(opt);
    const ok = opt === q.answer;
    playSound(ok ? "correct" : "wrong");
    const nextCorrect = ok ? correct + 1 : correct;
    if (ok) setCorrect(nextCorrect);
    else setWrong((w) => [...w, q]);

    if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current);
    advanceTimerRef.current = setTimeout(() => {
      advanceTimerRef.current = null;
      advance(nextCorrect);
    }, ok ? 750 : 1600);
  };
  const next = () => {
    if (!picked || !q) return;
    advance(correct);
  };

  // In the day's flow a passed lesson leads to the next thing of the day, not to the next pronunciation lesson
  const flow = useDayFlow();
  const flowOn = flow.current === "pronunciation" && !!result?.passed;
  const mainButton = flowOn
    ? "min-h-12 px-5 rounded-2xl border border-teal-700/30 bg-white text-teal-800 hover:bg-teal-50 dark:border-teal-400/40 dark:bg-transparent dark:text-teal-300 dark:hover:bg-teal-400/10 text-base font-semibold justify-center inline-flex items-center gap-1.5"
    : "min-h-12 px-5 rounded-2xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-800 text-white text-base font-semibold shadow-sm justify-center inline-flex items-center gap-1.5";

  const primary = () => {
    if (!result) return;
    if (flowOn) flow.go();
    else if (result.next) onOpenNext(result.next.id);
    else if (result.passed) onBack();
    else restart();
  };

  useShortcuts((e) => {
    if (result) {
      if (e.key === "Enter") primary();
      else if (e.key.toLowerCase() === "r") restart();
      else return false;
      return true;
    }
    if (!q) return false;
    const k = e.key.toLowerCase();
    if (e.key === " ") handleSpeak(q.say);
    else if (k === "s") handleSpeak(q.say, SLOW_RATE);
    else if (e.key === "Enter" && picked) next();
    else if (!picked && /^[1-9]$/.test(e.key) && Number(e.key) <= q.options.length) choose(q.options[Number(e.key) - 1]);
    else return false;
    return true;
  });

  if (result) {
    const pct = Math.round((result.correct * 100) / total);
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-3.5 md:p-5 space-y-4">
        <div className="text-center space-y-1">
          <div className={`text-4xl font-bold ${result.passed ? "text-green-700 dark:text-green-400" : "text-slate-800 dark:text-zinc-100"}`}>
            {result.correct}/{total}
          </div>
          {result.passed ? (
            <p className="text-base font-semibold text-green-700 dark:text-green-400">Hoàn thành bài! 🎉 ({pct}%)</p>
          ) : (
            <p className="text-sm text-slate-700 dark:text-zinc-300">
              Cần đúng {passMark(total)}/{total} để xong bài. Nghe lại các câu sai vài lần rồi thử lại nhé, tai sẽ quen dần.
            </p>
          )}
        </div>
        <ProgressBar value={result.correct / total} tone={result.passed ? "emerald" : "violet"} />
        {wrong.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-sm font-semibold text-slate-500 dark:text-zinc-400">Câu sai: nghe lại</p>
            {wrong.map((w, i) => (
              <div key={`${w.say}-${i}`} className="flex items-center gap-2 rounded-xl bg-slate-50 dark:bg-zinc-800/60 px-3 py-1.5">
                <PlayButton text={w.say} />
                <PlayButton text={w.say} slow />
                <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100">{w.say}</span>
                {w.answer !== w.say && <span className="text-xs text-slate-500 dark:text-zinc-400 truncate">→ {w.answer}</span>}
              </div>
            ))}
          </div>
        )}
        <DayFlowNext task="pronunciation" />
        <div className="flex flex-wrap justify-center gap-2">
          {result.next ? (
            <button onClick={() => onOpenNext(result.next!.id)} className={mainButton}>
              Bài tiếp: {result.next.title} <ArrowRight className="w-4 h-4" /> {!flowOn && <Kbd>Enter</Kbd>}
            </button>
          ) : result.passed ? (
            <button onClick={onBack} className={mainButton}>
              Về danh sách bài {!flowOn && <Kbd>Enter</Kbd>}
            </button>
          ) : (
            <button onClick={restart} className="min-h-12 px-5 rounded-2xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-800 text-white text-base font-semibold shadow-sm justify-center inline-flex items-center gap-1.5">
              <RotateCcw className="w-4 h-4" /> Làm lại <Kbd>Enter</Kbd>
            </button>
          )}
          {(result.passed || result.next) && (
            <button onClick={restart} className="min-h-12 px-5 rounded-2xl border border-teal-700/30 bg-white text-teal-800 hover:bg-teal-50 dark:border-teal-400/40 dark:bg-transparent dark:text-teal-300 dark:hover:bg-teal-400/10 text-base font-semibold justify-center inline-flex items-center gap-1.5">
              <RotateCcw className="w-4 h-4" /> Làm lại <Kbd>R</Kbd>
            </button>
          )}
          {!result.passed && (
            <button onClick={onReview} className="min-h-12 px-5 rounded-2xl border border-teal-700/30 bg-white text-teal-800 hover:bg-teal-50 dark:border-teal-400/40 dark:bg-transparent dark:text-teal-300 dark:hover:bg-teal-400/10 text-base font-semibold justify-center inline-flex items-center gap-1.5">
              <BookOpen className="w-4 h-4" /> Nghe lại từ mẫu
            </button>
          )}
          {result.next && (
            <button onClick={onBack} className="min-h-12 px-4 rounded-2xl text-base font-semibold text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-400/10">
              Danh sách bài
            </button>
          )}
        </div>
      </div>
    );
  }
  if (!q) return null;

  const answeredRight = picked !== null && picked === q.answer;
  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-3.5 md:p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-zinc-400">
          <span className="inline-flex items-center gap-1.5 font-semibold text-teal-800 dark:text-teal-300">
            <Ear className="w-4 h-4" /> Nghe và chọn
          </span>
          <span>
            Câu {index + 1}/{total} · đúng {correct}
          </span>
        </div>
        <ProgressBar value={(index + (picked ? 1 : 0)) / total} />
        <div className="flex flex-col items-center gap-3 py-1">
          <div className="flex gap-2">
            <button
              onClick={() => handleSpeak(q.say)}
              className="px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center gap-1.5"
            >
              <Volume2 className="w-5 h-5" /> Nghe lại <Kbd>Space</Kbd>
            </button>
            <button
              onClick={() => handleSpeak(q.say, SLOW_RATE)}
              className="min-h-11 px-3 rounded-2xl border border-slate-200 dark:border-zinc-700 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 text-slate-700 dark:text-zinc-300"
            >
              <Snail className="w-4 h-4" /> Chậm <Kbd>S</Kbd>
            </button>
          </div>
          <p className="text-base font-medium text-center text-slate-800 dark:text-zinc-200">{q.question}</p>
        </div>
        <div className={`grid grid-cols-1 gap-2 ${q.options.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
          {q.options.map((opt, i) => {
            const isAnswer = opt === q.answer;
            const style = !picked
              ? "border-slate-200 dark:border-zinc-700 hover:border-teal-600/50 hover:bg-teal-50/50 dark:hover:bg-teal-400/5"
              : isAnswer
                ? "border-green-500 bg-green-50 dark:bg-green-950/40"
                : opt === picked
                  ? "border-red-400 bg-red-50 dark:bg-red-950/30"
                  : "border-slate-200 dark:border-zinc-800 opacity-50";
            return (
              <div key={opt} className="relative">
                <button
                  onClick={() => choose(opt)}
                  disabled={!!picked}
                  className={`w-full min-h-[3.5rem] px-3 py-3 rounded-xl border-2 flex items-center justify-center gap-2 text-lg font-semibold text-slate-900 dark:text-zinc-100 disabled:cursor-default ${style}`}
                >
                  <span className="absolute left-2.5 top-2.5">
                    {picked && isAnswer ? (
                      <Check className="w-4 h-4 text-green-700 dark:text-green-400" />
                    ) : picked && opt === picked ? (
                      <X className="w-4 h-4 text-red-600 dark:text-red-400" />
                    ) : (
                      <Kbd>{i + 1}</Kbd>
                    )}
                  </span>
                  {opt}
                </button>
                {picked && SPEAKABLE.test(opt) && <PlayButton text={opt} title={`Nghe "${opt}"`} className="absolute right-1.5 top-1/2 -translate-y-1/2" />}
              </div>
            );
          })}
        </div>
        {picked && (
          <div
            className={`rounded-xl px-4 py-3 space-y-1.5 animate-in fade-in duration-150 ${
              answeredRight ? "bg-green-50 dark:bg-green-950/30" : "bg-red-50 dark:bg-red-950/20"
            }`}
          >
            <p className={`text-sm ${answeredRight ? "text-green-800 dark:text-green-300" : "text-red-800 dark:text-red-300"}`}>
              <span className="font-bold">{answeredRight ? "✓ Đúng rồi! " : `✗ Chưa đúng. Đáp án: ${q.answer}. `}</span>
              {q.explanation}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-zinc-400">
                Từ vừa nghe: <span className="font-semibold text-slate-900 dark:text-zinc-100">{q.say}</span>
                <PlayButton text={q.say} className="!p-1" />
              </span>
              <button
                type="button"
                onClick={next}
                className="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1 shadow-2xs"
              >
                Câu tiếp theo <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
      <p className="desktop-only text-xs text-center text-slate-500 dark:text-zinc-400">
        Phím tắt:<Kbd>1</Kbd>–<Kbd>{q.options.length}</Kbd> chọn · <Kbd>Space</Kbd> nghe lại · <Kbd>S</Kbd> nghe chậm · <Kbd>Enter</Kbd> câu tiếp. Đúng{" "}
        {passMark(total)}/{total} câu là xong bài.
      </p>
    </div>
  );
}

const STEPS: { id: Step; label: string; icon: typeof Ear }[] = [
  { id: "learn", label: "Nghe mẫu", icon: Volume2 },
  { id: "say", label: "Đọc câu mẫu", icon: Mic },
  { id: "quiz", label: "Bài nghe", icon: Ear },
];

function LessonView({
  lesson,
  number,
  count,
  progress,
  masteryEntry,
  initialStep,
  nextLesson,
  onOpen,
  onBack,
  backLabel,
  unit,
}: {
  lesson: PronunciationLesson;
  number: number;
  count: number;
  progress: PronunciationLessonProgress | undefined;
  masteryEntry: MasteryEntry | undefined;
  initialStep: Step;
  nextLesson: () => PronunciationLesson | null;
  onOpen: (id: string, step: Step) => void;
  onBack: () => void;
  /** Where "back" goes: "Danh sách bài" or "Bảng 44 âm" */
  backLabel: string;
  /** "Bài" or "Âm" */
  unit: string;
}) {
  const [step, setStep] = useState<Step>(initialStep);
  const bodyScrollRef = useRef<HTMLDivElement>(null);
  const passed = isLessonPassed(progress);
  const mastery = summarizeMastery(masteryEntry, lesson.examples.length);
  const sayItems = dedupeByText(lesson.examples).slice(0, 6);
  useEffect(() => {
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0;
    }
  }, [step, lesson.id]);
  useShortcuts((e) => {
    if (e.key === "Escape") {
      onBack();
      return true;
    }
  });
  return (
    <div className="w-full max-w-3xl mx-auto flex-1 flex flex-col h-full min-h-0 gap-4 overflow-hidden">
      <div className="shrink-0 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <button onClick={onBack} className="min-h-11 pr-3 rounded-full text-sm font-semibold text-slate-700 hover:text-slate-900 dark:text-zinc-300 dark:hover:text-zinc-100 inline-flex items-center gap-2">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 dark:bg-zinc-800">
              <ArrowLeft className="w-5 h-5" />
            </span>
            {backLabel}
          </button>
          <span className="text-xs font-semibold text-teal-800 dark:text-teal-300">
            {unit} {number}/{count}
            {passed ? " · đã xong ✓" : progress ? ` · tốt nhất ${progress.best}/${progress.total}` : ""}
          </span>
        </div>
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-zinc-100">{lesson.title}</h2>
          <p className="text-sm text-slate-500 dark:text-zinc-400">{lesson.tagline}</p>
        </div>
        <div role="tablist" className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-zinc-800/70">
          {STEPS.map((s, i) => {
            const Icon = s.icon;
            const active = s.id === step;
            return (
              <button
                key={s.id}
                role="tab"
                aria-selected={active}
                onClick={() => setStep(s.id)}
                className={`min-w-0 min-h-11 flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-sm font-semibold transition-colors ${
                  active
                    ? "bg-white dark:bg-zinc-900 text-teal-800 dark:text-teal-300 shadow-sm"
                    : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200"
                }`}
              >
                <span
                  className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-[11px] ${
                    active ? "bg-teal-700 text-white dark:bg-teal-700" : "bg-slate-200 dark:bg-zinc-700 text-slate-600 dark:text-zinc-300"
                  }`}
                >
                  {s.id === "quiz" && passed ? <Check className="w-3 h-3" /> : i + 1}
                </span>
                <Icon className="w-4 h-4 hidden sm:block" />
                <span className="truncate">
                  {s.label}
                  {s.id === "quiz" && <span className="hidden min-[1000px]:inline font-normal text-xs opacity-70"> · {lesson.quiz.length} câu</span>}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div ref={bodyScrollRef} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden space-y-4 pb-4">
        {step === "learn" && mastery.level !== "new" && <MasteryPanel summary={mastery} />}
        {step === "learn" && <LearnStep lesson={lesson} onNext={() => setStep("say")} onQuiz={() => setStep("quiz")} />}
        {step === "say" && <SayAloud lessonId={lesson.id} lesson={lesson} items={sayItems} onQuiz={() => setStep("quiz")} />}
        {step === "quiz" && (
          <Quiz lesson={lesson} nextLesson={nextLesson} onOpenNext={(id) => onOpen(id, "learn")} onReview={() => setStep("learn")} onBack={onBack} />
        )}
      </div>
    </div>
  );
}

function dedupeByText(items: PronunciationItem[]): PronunciationItem[] {
  const seen = new Set<string>();
  return items.filter((it) => !seen.has(it.text) && (seen.add(it.text), true));
}

/** Status of one lesson in the list */
function lessonStatus(p: PronunciationLessonProgress | undefined, isNext: boolean): { label: string; tone: "done" | "next" | "tried" | "new" } {
  if (isLessonPassed(p)) return { label: `Xong · ${p!.best}/${p!.total}`, tone: "done" };
  if (p) return { label: `Tốt nhất ${p.best}/${p.total} · cần ${passMark(p.total)}`, tone: isNext ? "next" : "tried" };
  return { label: isNext ? "Học tiếp bài này" : "Chưa học", tone: isNext ? "next" : "new" };
}

/** The IPA chart: the 44 sounds in three groups; a sound opens its practice lesson */
function IpaChart({
  chart,
  progress,
  mastery,
  wordCounts,
  nextSound,
  onOpen,
}: {
  chart: PhonemeChartGroup[];
  progress: PronunciationProgress;
  mastery: Record<string, MasteryEntry>;
  /** Words each sound lesson teaches, by lesson id */
  wordCounts: Record<string, number>;
  nextSound: PronunciationLesson | null;
  onOpen: (id: string) => void;
}) {
  return (
    <div className="space-y-5">
      {nextSound && (
        <button
          onClick={() => onOpen(nextSound.id)}
          className="w-full text-left rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-3.5 md:p-4 flex items-center gap-3 hover:border-teal-600/50"
        >
          <span className="w-11 h-11 rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-400/10 dark:text-teal-300 flex items-center justify-center text-lg font-bold font-mono shrink-0">
            {nextSound.title.match(/\/(.+?)\//)?.[1]}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold uppercase tracking-wide text-teal-800 dark:text-teal-300">Âm tiếp theo</span>
            <span className="block text-base font-bold text-slate-900 dark:text-zinc-100 truncate">{nextSound.title}</span>
          </span>
          <ArrowRight className="w-5 h-5 text-teal-700 dark:text-teal-300 shrink-0" />
        </button>
      )}
      <p className="text-sm text-slate-500 dark:text-zinc-400">IPA = ký hiệu cách đọc. Mỗi ô dưới đây là một âm; chạm để xem cách phát âm.</p>
      {chart.map((group) => (
        <div key={group.kind} className="space-y-2">
          <p className="text-sm font-semibold text-slate-500 dark:text-zinc-400">
            {group.label} · {group.entries.length}
          </p>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-2">
            {group.entries.map((e) => {
              const p = progress[e.lessonId];
              const done = isLessonPassed(p);
              const m = summarizeMastery(mastery[e.lessonId], wordCounts[e.lessonId] ?? 6);
              return (
                <button
                  key={e.lessonId}
                  onClick={() => onOpen(e.lessonId)}
                  title={`Luyện âm /${e.sym}/ như trong "${e.key}"${done ? " (đã xong)" : p ? ` (tốt nhất ${p.best}/${p.total})` : ""} · ${masteryHint(m)}`}
                  className={`relative min-w-0 rounded-xl border px-2 py-2.5 text-center transition-colors ${
                    done
                      ? "border-green-300 dark:border-green-800 bg-green-50 dark:bg-green-950/30 hover:border-green-500"
                      : p
                        ? "border-teal-600/40 dark:border-teal-500/40 bg-teal-50/60 dark:bg-teal-400/5 hover:border-teal-600"
                        : "border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-teal-600/50"
                  }`}
                >
                  {done && <Check className="absolute top-1 right-1 w-3.5 h-3.5 text-green-700 dark:text-green-400" />}
                  <span className="block text-2xl font-mono font-bold text-slate-900 dark:text-zinc-100 leading-tight">{e.sym}</span>
                  <span className="block text-xs text-slate-600 dark:text-zinc-400 truncate">{e.key}</span>
                  <MasteryBar summary={m} />
                  <span className={`block mt-1 text-xs truncate ${done ? "text-green-700 dark:text-green-400" : p ? "text-teal-800 dark:text-teal-300" : "text-slate-500 dark:text-zinc-400"}`}>
                    {done ? "Đã xong" : m.level === "mastered" ? MASTERY_LABEL.mastered : p || m.level === "learning" ? `Đang học ${m.percent}%` : "Chưa học"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <p className="text-xs text-slate-600 dark:text-zinc-400">
        Bảng theo chuẩn 44 âm. Chạm vào một âm để nghe mẫu, đọc to, đọc thử cho máy nghe và làm bài nghe. Giọng đọc của app là giọng Mỹ nên một vài âm (/ɒ/, /əʊ/, /ɪə/, /eə/, /ʊə/) nghe hơi khác ký hiệu; bài học có ghi chú.
      </p>
    </div>
  );
}

/** Pronunciation: the 44-sound IPA chart and the topic lessons (sounds Vietnamese speakers miss, endings, stress, IT words) */
export default function PronunciationTab({ resetKey }: { resetKey?: number }) {
  const [lessons, setLessons] = useState<PronunciationLesson[]>([]);
  const [phonemes, setPhonemes] = useState<PronunciationLesson[]>([]);
  const [chart, setChart] = useState<PhonemeChartGroup[]>([]);
  const [view, setView] = useState<"chart" | "topics">("topics");
  const [progress, setProgress] = useState<PronunciationProgress>(getPronunciationProgress);
  const [open, setOpen] = useState<{ id: string; step: Step; n: number; session: boolean; intro?: boolean } | null>(null);

  // Confusable Phoneme discrimination challenge state
  const [phonemeSession, setPhonemeSession] = useState<PhonemeChallengeSession | null>(null);
  const [showPhonemeModal, setShowPhonemeModal] = useState(false);

  useEffect(() => {
    getWordsLite()
      .then((words) => {
        // Only offered when a recently learned word has one of the two sounds: with none, the pair would be arbitrary
        const session = buildPhonemeChallenge(words);
        setPhonemeSession(session.userWordsA.length + session.userWordsB.length > 0 ? session : null);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setOpen(null);
  }, [resetKey]);

  useBackHandler(() => {
    if (showPhonemeModal) {
      setShowPhonemeModal(false);
      return true;
    }
    if (open) {
      setOpen(null);
      return true;
    }
    return false;
  }, showPhonemeModal || !!open);

  // The lessons could not be read (as opposed to: still loading)
  const [loadFailed, setLoadFailed] = useState(false);
  const [lessonsLoaded, setLessonsLoaded] = useState(false);
  const [phonemesLoaded, setPhonemesLoaded] = useState(false);
  const loadLessons = useCallback(() => {
    setLoadFailed(false);
    setLessonsLoaded(false);
    setPhonemesLoaded(false);
    loadPronunciationLessons()
      .then(setLessons)
      .catch(() => setLessons([]))
      .finally(() => setLessonsLoaded(true));
    loadPhonemeLessons()
      .then((p) => {
        setPhonemes(p.lessons);
        setChart(p.chart);
      })
      .catch(() => {
        setPhonemes([]);
        setChart([]);
        setLoadFailed(true);
      })
      .finally(() => setPhonemesLoaded(true));
  }, []);
  useEffect(loadLessons, [loadLessons]);
  const [mastery, setMastery] = useState(getMastery);
  const wordCounts = useMemo(() => Object.fromEntries(phonemes.map((l) => [l.id, l.examples.length])), [phonemes]);
  const refresh = useCallback(() => {
    setProgress(getPronunciationProgress());
    setMastery(getMastery());
  }, []);
  useEffect(() => {
    window.addEventListener("myenglish-pronunciation-updated", refresh);
    return () => window.removeEventListener("myenglish-pronunciation-updated", refresh);
  }, [refresh]);

  const openLesson = useCallback(
    (id: string, step: Step, session = false, intro = false) => setOpen((o) => ({ id, step, session, intro, n: (o?.n ?? 0) + 1 })),
    []
  );
  // Opened from Today ("Phát âm nền tảng" / "1 bài phát âm ngắn") or IPA click (#36/#37)
  useEffect(() => {
    if (!lessonsLoaded || !phonemesLoaded || !takeAutostart(PRONUNCIATION_AUTOSTART_KEY)) return;
    const allFastPool = [...lessons, ...FAST_TRACK_EXTRA_LESSONS, ...phonemes];
    const target = takePronunciationTarget();
    if (target) {
      const sound = phonemes.find((p) => p.id === target.lessonId) ?? allFastPool.find((l) => l.id === target.lessonId);
      if (sound) {
        if (target.mode === "intro") openLesson(sound.id, "learn", false, true);
        else if (target.mode === "practice") openLesson(sound.id, "learn", true, false);
        else openLesson(sound.id, "learn", false, false);
        return;
      }
    }
    const saved = getPronunciationProgress();
    const track = getLearningTrack();
    if (track === "fast") {
      const road = getRoadmap();
      const lvl = chosenLevel();
      const stageWords =
        currentStage(buildPathStages(PATTERNS, road.goal ?? "all", lvl && lvl !== "A0" ? lvl : "A1"), road)?.words ?? [];
      void loadFastTrackSoundLessons().then((pool) => {
        const dailySound = pickDailyBeginnerSound(pool, saved, getAllMetPhonemeWords(), new Date(), {
          track: "fast",
          stageWords,
        });
        if (dailySound) openLesson(dailySound.id, "learn", false, true);
      });
      return;
    }
    if (isBeginner() && phonemes.length > 0) {
      const dailySound = pickDailyBeginnerSound(phonemes, saved, getAllMetPhonemeWords());
      if (dailySound) {
        openLesson(dailySound.id, "learn", false, true);
        return;
      }
    }
    const lesson = nextPronunciationLesson(lessons, saved);
    if (lesson) openLesson(lesson.id, saved[lesson.id] ? "quiz" : "learn");
  }, [lessonsLoaded, phonemesLoaded, lessons, phonemes, resetKey, openLesson]);
  // A lesson belongs to one of two series (the 44 sounds, the topics, or extra fast-track clusters)
  const extraTopics = useMemo(() => [...lessons, ...FAST_TRACK_EXTRA_LESSONS], [lessons]);
  const seriesOf = useCallback((id: string) => (phonemes.some((p) => p.id === id) ? phonemes : extraTopics), [phonemes, extraTopics]);
  const nextLesson = useCallback(
    () => nextPronunciationLesson(open ? seriesOf(open.id) : lessons, getPronunciationProgress()),
    [open, seriesOf, lessons]
  );
  const next = nextPronunciationLesson(lessons, progress);
  const nextSound = nextPronunciationLesson(phonemes, progress);
  const nextProgress = next ? progress[next.id] : undefined;
  // Enter on the topic list starts the lesson shown at the top
  useShortcuts((e) => {
    if (open || view !== "topics" || !next || e.key !== "Enter") return false;
    openLesson(next.id, nextProgress ? "quiz" : "learn");
    return true;
  });

  if (showPhonemeModal && phonemeSession) {
    return (
      <div className={PRACTICE_OVERLAY}>
        <SoundSession
          key={phonemeSession.pair.id}
          lesson={lessonFromPair(phonemeSession.pair)}
          pair={phonemeSession.pair}
          onBack={() => setShowPhonemeModal(false)}
        />
      </div>
    );
  }

  const openSeries = open ? seriesOf(open.id) : lessons;
  const openIndex = open ? openSeries.findIndex((l) => l.id === open.id) : -1;
  if (open && openIndex >= 0) {
    const lesson = openSeries[openIndex];
    const isSound = openSeries === phonemes;
    if (isSound && open.intro) {
      return (
        <div className={PRACTICE_OVERLAY}>
          <SoundIntro
            key={`${lesson.id}-${open.n}`}
            lesson={lesson}
            onPractice={() => openLesson(lesson.id, "learn", true)}
            onFree={() => openLesson(lesson.id, "learn")}
            onBack={() => setOpen(null)}
          />
        </div>
      );
    }
    if (isSound && open.session) {
      return (
        <div className={PRACTICE_OVERLAY}>
          <SoundSession
            key={`${lesson.id}-${open.n}`}
            lesson={lesson}
            nextLesson={nextLesson()}
            onNext={(id) => openLesson(id, "learn", true)}
            onBack={() => setOpen(null)}
            onFree={() => openLesson(lesson.id, "learn")}
          />
        </div>
      );
    }
    return (
      <div className={PRACTICE_OVERLAY}>
        <LessonView
          key={`${lesson.id}-${open.n}`}
          lesson={lesson}
          number={openIndex + 1}
          count={openSeries.length}
          progress={progress[lesson.id]}
          masteryEntry={mastery[lesson.id]}
          initialStep={open.step}
          nextLesson={nextLesson}
          onOpen={openLesson}
          onBack={() => setOpen(null)}
          backLabel={isSound ? "Bảng 44 âm" : "Danh sách bài"}
          unit={isSound ? "Âm" : "Bài"}
        />
      </div>
    );
  }

  const soundsPassed = phonemes.filter((l) => isLessonPassed(progress[l.id])).length;

  const nextIndex = next ? lessons.indexOf(next) : -1;
  const passedCount = lessons.filter((l) => isLessonPassed(progress[l.id])).length;

  return (
    <div className={PAGE_CONTAINER}>
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-zinc-100">Phát âm & Giao tiếp chuẩn</h2>
              <InfoTip title="Lộ trình phát âm" compact>
                <p>Luyện phát âm theo câu giao tiếp thực tế qua 3 chặng: Âm cuối → Cặp âm dễ nhầm → Nối âm & Nhịp câu.</p>
              </InfoTip>
            </div>
            <p className="text-sm text-slate-600 dark:text-zinc-400">
              Luyện phát âm tự nhiên theo câu và bảng 44 âm IPA.
            </p>
          </div>
          {(view === "chart" ? phonemes.length : lessons.length) > 0 && (
            <div className="w-40 space-y-1">
              <div className="text-xs min-[1000px]:text-right text-slate-500 dark:text-zinc-400">
                <span className="font-semibold text-slate-800 dark:text-zinc-200">{view === "chart" ? soundsPassed : passedCount}</span>/
                {view === "chart" ? phonemes.length : lessons.length} {view === "chart" ? "âm xong" : "bài xong"}
              </div>
              <ProgressBar
                value={view === "chart" ? soundsPassed / phonemes.length : passedCount / lessons.length}
                tone="emerald"
              />
            </div>
          )}
        </div>

        {/* Dynamic Confusable Phoneme Challenge Card */}
        {phonemeSession && (
          <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-3.5 md:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-skill-sound-soft text-skill-sound-fg flex items-center justify-center shrink-0">
                <Zap className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-teal-50 dark:bg-teal-400/10 text-teal-800 dark:text-teal-300">
                    Cặp âm dễ nhầm
                  </span>
                  <span className="text-xs font-mono font-bold text-slate-600 dark:text-zinc-400">
                    /{phonemeSession.pair.symA}/ vs /{phonemeSession.pair.symB}/
                  </span>
                </div>
                <div className="text-base font-semibold text-slate-900 dark:text-zinc-100 truncate mt-0.5">
                  {phonemeSession.pair.title}
                </div>
                <div className="text-sm text-slate-500 dark:text-zinc-400">Hai âm nghe gần giống nhau, người Việt hay lẫn. Luyện để tai phân biệt được.</div>
              </div>
            </div>
            <button
              onClick={() => setShowPhonemeModal(true)}
              className="shrink-0 min-h-12 px-5 rounded-2xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-800 text-white text-base font-semibold shadow-sm inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Ear className="w-4 h-4" />
              Luyện phân biệt ngay
            </button>
          </div>
        )}

        {/* Featured Practical Pronunciation Skills for Vietnamese Learners */}
        <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-base font-bold text-slate-900 dark:text-zinc-100 flex items-center gap-1.5">
                <Target className="w-4 h-4 text-skill-sound-fg shrink-0" aria-hidden="true" />
                <span>Kỹ năng thực chiến cho người Việt</span>
              </span>
            </div>
            <span className="text-xs text-slate-500 dark:text-zinc-400">3 trụ cột nói tự nhiên</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => openLesson("pron-final-sounds", "learn")}
              className="p-3 rounded-xl border border-teal-200/80 dark:border-teal-900/60 bg-teal-50/50 hover:bg-teal-100/60 dark:bg-teal-950/20 dark:hover:bg-teal-950/40 text-left transition-all group flex items-start gap-3 active:scale-98 cursor-pointer"
            >
              <div className="w-9 h-9 rounded-lg bg-teal-600 text-white flex items-center justify-center font-bold text-sm shrink-0 shadow-2xs font-mono">
                /k/
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-slate-900 dark:text-zinc-100 group-hover:text-teal-700 dark:group-hover:text-teal-300 transition-colors">
                  Bật âm cuối (Ending Sounds)
                </div>
                <div className="text-xs text-slate-500 dark:text-zinc-400 line-clamp-1 mt-0.5">
                  Khắc phục nuốt âm: /t/, /d/, /k/, /s/, /z/
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => openLesson("pron-word-stress", "learn")}
              className="p-3 rounded-xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/50 hover:bg-amber-100/60 dark:bg-amber-950/20 dark:hover:bg-amber-950/40 text-left transition-all group flex items-start gap-3 active:scale-98 cursor-pointer"
            >
              <div className="w-9 h-9 rounded-lg bg-amber-700 text-white flex items-center justify-center font-bold text-sm shrink-0 shadow-2xs font-mono">
                ˈ●
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-slate-900 dark:text-zinc-100 group-hover:text-amber-700 dark:group-hover:text-amber-300 transition-colors">
                  Trọng âm từ (Word Stress)
                </div>
                <div className="text-xs text-slate-500 dark:text-zinc-400 line-clamp-1 mt-0.5">
                  Nhấn đúng nhịp com-PU-ter, de-VE-lo-per
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => openLesson("pron-linking", "learn")}
              className="p-3 rounded-xl border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/50 hover:bg-indigo-100/60 dark:bg-indigo-950/20 dark:hover:bg-indigo-950/40 text-left transition-all group flex items-start gap-3 active:scale-98 cursor-pointer"
            >
              <div className="w-9 h-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold text-sm shrink-0 shadow-2xs font-mono">
                ‿
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-slate-900 dark:text-zinc-100 group-hover:text-indigo-700 dark:group-hover:text-indigo-300 transition-colors">
                  Nối âm & Nhịp câu (Linking)
                </div>
                <div className="text-xs text-slate-500 dark:text-zinc-400 line-clamp-1 mt-0.5">
                  Đọc liền mạch: check‿it‿out, pick‿it‿up
                </div>
              </div>
            </button>
          </div>
        </div>

        <div role="tablist" className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-zinc-800/70">
          {(
            [
              ["topics", "Giáo trình 3 chặng (Theo câu)"],
              ["chart", "Bảng 44 âm IPA"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={view === id}
              onClick={() => setView(id)}
              className={`min-h-11 px-2 rounded-xl text-sm font-semibold transition-colors ${
                view === id
                  ? "bg-white dark:bg-zinc-900 text-teal-800 dark:text-teal-300 shadow-sm"
                  : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {view === "chart" && loadFailed && chart.length === 0 ? (
          <div className="rounded-2xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/20 p-4 space-y-3 text-center">
            <p className="text-sm text-red-800 dark:text-red-300">Không tải được bảng âm. Hãy thử lại.</p>
            <button onClick={loadLessons} className="min-h-12 px-5 rounded-2xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-800 text-white text-base font-semibold shadow-sm justify-center">
              Thử lại
            </button>
          </div>
        ) : view === "chart" ? (
          chart.length > 0 && <IpaChart chart={chart} progress={progress} mastery={mastery} wordCounts={wordCounts} nextSound={nextSound} onOpen={(id) => openLesson(id, "learn", false, true)} />
        ) : next ? (
          <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-3.5 md:p-5 space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-400/10 dark:text-teal-300 flex items-center justify-center text-lg font-bold shrink-0">{nextIndex + 1}</div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-teal-800 dark:text-teal-300">
                  {nextProgress ? "Đang học dở" : passedCount === 0 ? "Bắt đầu từ đây" : "Bài tiếp theo"}
                  {next.stageTitle ? ` · ${next.stageTitle}` : ""}
                </div>
                <div className="text-lg font-semibold text-slate-900 dark:text-zinc-100">{next.title}</div>
                <div className="text-sm text-slate-600 dark:text-zinc-400">{next.tagline}</div>
                <div className="text-xs text-slate-500 dark:text-zinc-400 pt-1">
                  {next.examples.length} câu mẫu thực tế · {next.quiz.length} câu nghe phản xạ
                  {nextProgress ? ` · tốt nhất ${nextProgress.best}/${nextProgress.total}, cần ${passMark(nextProgress.total)}` : ""}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {nextProgress ? (
                <>
                  <button
                    onClick={() => openLesson(next.id, "quiz")}
                    className="min-h-12 px-5 rounded-2xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-800 text-white text-base font-semibold shadow-sm justify-center inline-flex items-center gap-1.5"
                  >
                    <Ear className="w-4 h-4" /> Làm lại bài nghe ({next.quiz.length} câu) <Kbd>Enter</Kbd>
                  </button>
                  <button
                    onClick={() => openLesson(next.id, "learn")}
                    className="min-h-12 px-5 rounded-2xl border border-teal-700/30 bg-white text-teal-800 hover:bg-teal-50 dark:border-teal-400/40 dark:bg-transparent dark:text-teal-300 dark:hover:bg-teal-400/10 text-base font-semibold justify-center inline-flex items-center gap-1.5"
                  >
                    Nghe lại câu mẫu
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={() => openLesson(next.id, "learn")}
                    className="min-h-12 px-5 rounded-2xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-800 text-white text-base font-semibold shadow-sm justify-center inline-flex items-center gap-1.5"
                  >
                    Bắt đầu luyện <ArrowRight className="w-4 h-4" /> <Kbd>Enter</Kbd>
                  </button>
                  <button
                    onClick={() => openLesson(next.id, "quiz")}
                    className="min-h-12 px-5 rounded-2xl border border-teal-700/30 bg-white text-teal-800 hover:bg-teal-50 dark:border-teal-400/40 dark:bg-transparent dark:text-teal-300 dark:hover:bg-teal-400/10 text-base font-semibold justify-center inline-flex items-center gap-1.5"
                  >
                    <Ear className="w-4 h-4" /> Làm bài nghe ngay
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          lessons.length > 0 && (
            <div className="rounded-2xl border border-green-200 dark:border-green-900/60 bg-green-50 dark:bg-green-950/20 p-4 flex items-center gap-3">
              <CheckCircle2 className="w-6 h-6 text-green-700 dark:text-green-400 shrink-0" />
              <p className="text-sm text-green-800 dark:text-green-300">
                Xong cả {lessons.length} bài! 🎉 Thỉnh thoảng làm lại một bài nghe để giữ tai quen.
              </p>
            </div>
          )
        )}

        {view === "topics" && (
          <div className="space-y-4">
            {([1, 2, 3] as const).map((stageNum) => {
              const stageLessons = lessons
                .map((l, i) => ({ lesson: l, index: i }))
                .filter(({ lesson }) => (lesson.stage ?? 1) === stageNum);
              if (stageLessons.length === 0) return null;
              const stageTitle =
                stageLessons[0].lesson.stageTitle ??
                (stageNum === 1
                  ? "Chặng 1 · Âm cuối & Đuôi từ sinh tử"
                  : stageNum === 2
                    ? "Chặng 2 · Phản xạ cặp âm dễ nhầm trong câu"
                    : "Chặng 3 · Trọng âm, Nối âm & Nhịp câu tự nhiên");
              const stageDone = stageLessons.filter(({ lesson }) => isLessonPassed(progress[lesson.id])).length;
              return (
                <div key={stageNum} className="space-y-2">
                  <div className="flex items-center justify-between gap-2 px-1">
                    <p className="text-sm font-bold text-slate-700 dark:text-zinc-200">{stageTitle}</p>
                    <span className="text-xs font-semibold text-slate-500 dark:text-zinc-400">
                      {stageDone}/{stageLessons.length} bài
                    </span>
                  </div>
                  <div className="grid gap-2 min-[1000px]:grid-cols-2">
                    {stageLessons.map(({ lesson: l, index: i }) => {
                      const status = lessonStatus(progress[l.id], l.id === next?.id);
                      const badge =
                        status.tone === "done"
                          ? "bg-green-100 dark:bg-green-950/60 text-green-700 dark:text-green-300"
                          : status.tone === "next"
                            ? "bg-teal-700 text-white dark:bg-teal-700"
                            : status.tone === "tried"
                              ? "bg-teal-50 dark:bg-teal-400/10 text-teal-800 dark:text-teal-300"
                              : "bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400";
                      const statusText =
                        status.tone === "done"
                          ? "text-green-700 dark:text-green-400"
                          : status.tone === "next"
                            ? "text-teal-800 dark:text-teal-300"
                            : status.tone === "tried"
                              ? "text-teal-800 dark:text-teal-300"
                              : "text-slate-500 dark:text-zinc-400";
                      return (
                        <button
                          key={l.id}
                          onClick={() => openLesson(l.id, "learn")}
                          title={l.tagline}
                          className={`group w-full min-h-14 text-left flex items-center gap-3 px-3 py-2.5 rounded-xl border bg-white dark:bg-zinc-900 hover:border-teal-600/50 ${
                            status.tone === "next" ? "border-teal-600/60 dark:border-teal-500/50" : "border-slate-200 dark:border-zinc-800"
                          }`}
                        >
                          <span className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${badge}`}>
                            {status.tone === "done" ? <Check className="w-4 h-4" /> : i + 1}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-semibold text-slate-900 dark:text-zinc-100 truncate">{l.title}</span>
                            <span className="block text-xs text-slate-500 dark:text-zinc-400 truncate">{l.tagline}</span>
                            <span className={`block text-[11px] font-medium mt-0.5 ${statusText}`}>{status.label}</span>
                          </span>
                          <ChevronRight className="w-4 h-4 shrink-0 text-slate-400 dark:text-zinc-400 group-hover:text-teal-700" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
