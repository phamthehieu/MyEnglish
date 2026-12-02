/**
 * Pronunciation lessons (src/data/pronunciation.ts): progress per lesson, kept in localStorage. A lesson
 * counts as done once its listening quiz was passed (PASS_RATIO); quizzes are logged as learning events.
 * Pronunciation never touches the FSRS schedule: it is about hearing and saying, not recalling meaning.
 * It does count for the day: every quiz question or word said aloud is one answer toward the daily goal and
 * the streak, and the day of the last practice is kept so Today can tick "1 bài phát âm" off.
 */
import type { PronunciationLesson } from "@/types/pronunciation";
import type { PhonemeChartGroup } from "@/data/phonemes";
import { logLearningEvent } from "./learningEvents";
import { persistKeyNow } from "./storageBackup";
import { checkAndUnlockAchievements } from "./achievements";
import { getLocalDateString, recordDailyActivity } from "./streak";
import { recordMasteryAnswers, recordMasteryWords } from "./pronunciationMastery";

const PROGRESS_KEY = "myenglish_pronunciation_v1";
/** Local day (YYYY-MM-DD) the learner last practised pronunciation */
const LAST_PRACTICE_DAY_KEY = "myenglish_pronunciation_last_day_v1";
/** Lessons whose quiz already counted toward today's goal: `{ day, lessons }` (a retake of one adds nothing) */
const COUNTED_KEY = "myenglish_pronunciation_counted_v1";
/** Pinned 1-sound-per-day recommendation for A0-A2 beginners (#37): `{ day, lessonId }` */
export const DAILY_SOUND_KEY = "myenglish_daily_sound_v1";
export const PRONUNCIATION_PASS_RATIO = 0.8;

/** Phonemes most frequently mispronounced by Vietnamese learners, ordered by pedagogical priority */
export const VIETNAMESE_SOUND_PRIORITY: readonly string[] = [
  "pron-ph-31", // /θ/
  "pron-ph-32", // /ð/
  "pron-ph-35", // /ʃ/
  "pron-ph-36", // /ʒ/
  "pron-ph-25", // /tʃ/
  "pron-ph-26", // /dʒ/
  "pron-ph-9",  // /æ/
  "pron-ph-1",  // /iː/
  "pron-ph-2",  // /ɪ/
  "pron-ph-4",  // /uː/
  "pron-ph-3",  // /ʊ/
  "pron-ph-7",  // /ɜː/
  "pron-ph-8",  // /ɔː/
  "pron-ph-40", // /ŋ/
  "pron-ph-42", // /r/
  "pron-ph-34", // /z/
  "pron-ph-30", // /v/
  "pron-ph-21", // /p/
  "pron-ph-23", // /t/
  "pron-ph-24", // /d/
  "pron-ph-27", // /k/
  "pron-ph-33", // /s/
];

export interface PronunciationLessonProgress {
  best: number;
  total: number;
  attempts: number;
  /** First time the quiz was passed */
  passedAt?: string;
}

export type PronunciationProgress = Record<string, PronunciationLessonProgress>;

export async function loadPronunciationLessons(): Promise<PronunciationLesson[]> {
  const { PRONUNCIATION_LESSONS } = await import("@/data/pronunciation");
  return [...PRONUNCIATION_LESSONS].sort((a, b) => a.order - b.order);
}

/** The 44 sound lessons of the IPA chart (src/data/phonemes.ts), in chart order, with the chart itself */
export async function loadPhonemeLessons(): Promise<{ lessons: PronunciationLesson[]; chart: PhonemeChartGroup[] }> {
  const { PHONEME_LESSONS, PHONEME_CHART } = await import("@/data/phonemes");
  return { lessons: [...PHONEME_LESSONS].sort((a, b) => a.order - b.order), chart: PHONEME_CHART };
}

export function getPronunciationProgress(): PronunciationProgress {
  try {
    const parsed = JSON.parse(localStorage.getItem(PROGRESS_KEY) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Whether this lesson's quiz still counts toward today's goal: only its first pass of the day does, so
 * retaking it does not inflate the daily count or the streak. Marks it as counted.
 */
function claimQuizCredit(lessonId: string, now: Date): boolean {
  const day = getLocalDateString(now);
  let lessons: string[] = [];
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(COUNTED_KEY) || "null");
    const rec = raw && typeof raw === "object" ? (raw as { day?: unknown; lessons?: unknown }) : null;
    if (rec && rec.day === day && Array.isArray(rec.lessons)) lessons = rec.lessons.filter((x): x is string => typeof x === "string");
  } catch {}
  if (lessons.includes(lessonId)) return false;
  try {
    localStorage.setItem(COUNTED_KEY, JSON.stringify({ day, lessons: [...lessons, lessonId] }));
    persistKeyNow(COUNTED_KEY);
  } catch {}
  return true;
}

/** Remember today as a practice day and count `count` answers toward the daily goal and the streak */
function notePractice(count: number, now: Date): void {
  try {
    localStorage.setItem(LAST_PRACTICE_DAY_KEY, getLocalDateString(now));
    persistKeyNow(LAST_PRACTICE_DAY_KEY);
  } catch {}
  if (count > 0) recordDailyActivity(count);
}

/** The learner practised pronunciation today (a quiz finished or a word said aloud) */
export function pronunciationPracticedToday(now: Date = new Date()): boolean {
  try {
    return localStorage.getItem(LAST_PRACTICE_DAY_KEY) === getLocalDateString(now);
  } catch {
    return false;
  }
}

/** A word said aloud and self-rated ("Đọc to theo"): logged, never graded, counts as one answer today */
export function recordSayAloud(lessonId: string, text: string, ok: boolean, now: Date = new Date()): void {
  logLearningEvent("say_aloud", { meta: { lessonId, text, ok } });
  recordMasteryWords(lessonId, [text]);
  notePractice(1, now);
  try {
    window.dispatchEvent(new CustomEvent("myenglish-pronunciation-updated"));
  } catch {}
}

export function isLessonPassed(p: PronunciationLessonProgress | undefined): boolean {
  return !!p && p.total > 0 && p.best / p.total >= PRONUNCIATION_PASS_RATIO;
}

/** Save a finished quiz (the best score is kept) and return whether the lesson is now passed */
export function recordPronunciationQuiz(
  lessonId: string,
  correct: number,
  total: number,
  now: Date = new Date(),
  /** The words the quiz played, for the words-met part of the mastery */
  words: string[] = []
): boolean {
  recordMasteryAnswers([lessonId], correct, total, words, now);
  const all = getPronunciationProgress();
  const prev = all[lessonId];
  // The number of questions differs between a classic quiz and a session: compare on the same scale
  const prevBest = prev && prev.total > 0 ? Math.round((prev.best / prev.total) * total) : 0;
  const next: PronunciationLessonProgress = {
    best: Math.max(prevBest, correct),
    total,
    attempts: (prev?.attempts ?? 0) + 1,
    passedAt: prev?.passedAt,
  };
  if (!next.passedAt && isLessonPassed(next)) next.passedAt = now.toISOString();
  all[lessonId] = next;
  // Each question answered is one sentence practised, the first time this lesson is taken today
  notePractice(claimQuizCredit(lessonId, now) ? total : 0, now);
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(all));
    persistKeyNow(PROGRESS_KEY);
    window.dispatchEvent(new CustomEvent("myenglish-pronunciation-updated"));
  } catch {}
  logLearningEvent("pronunciation_quiz", { meta: { lessonId, correct, total } });
  const passed = isLessonPassed(next);
  if (passed) checkAndUnlockAchievements({ pronunciationPassed: true });
  return passed;
}

/** The first lesson (in order) not passed yet; null when all are passed */
export function nextPronunciationLesson(
  lessons: PronunciationLesson[],
  progress: PronunciationProgress = getPronunciationProgress()
): PronunciationLesson | null {
  return lessons.find((l) => !isLessonPassed(progress[l.id])) ?? null;
}

/**
 * Lessons passed. `among`: only those lessons (the same store also holds the sound chart's lessons and the pairs, so a
 * count against a fixed set of lessons must name them, or it reads "15/8").
 */
export function passedLessonCount(progress: PronunciationProgress = getPronunciationProgress(), among?: readonly string[]): number {
  const entries = among ? among.map((id) => progress[id]).filter(Boolean) : Object.values(progress);
  return entries.filter(isLessonPassed).length;
}

const PRIORITY_RANK = new Map<string, number>(VIETNAMESE_SOUND_PRIORITY.map((id, i) => [id, i]));

/**
 * Picks and pins 1 daily phoneme lesson for A0-A2 beginners (#37):
 * - Keeps the same unpassed sound throughout the local day so Today doesn't churn on re-renders.
 * - Strongly prefers unpassed sounds that already appeared in words the learner has met.
 * - Breaks ties by common Vietnamese pronunciation pitfalls, then chart order.
 */
export function pickDailyBeginnerSound(
  phonemes: PronunciationLesson[],
  progress: PronunciationProgress = getPronunciationProgress(),
  metWordsByLesson: Record<string, string[]> = {},
  now: Date = new Date()
): PronunciationLesson | null {
  if (phonemes.length === 0) return null;
  const day = getLocalDateString(now);

  try {
    const raw = JSON.parse(localStorage.getItem(DAILY_SOUND_KEY) || "null") as { day?: unknown; lessonId?: unknown } | null;
    if (raw && raw.day === day && typeof raw.lessonId === "string") {
      const pinned = phonemes.find((l) => l.id === raw.lessonId);
      if (pinned && !isLessonPassed(progress[pinned.id])) return pinned;
    }
  } catch {}

  const candidates = phonemes.filter((l) => !isLessonPassed(progress[l.id]));
  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    const metA = metWordsByLesson[a.id]?.length ?? 0;
    const metB = metWordsByLesson[b.id]?.length ?? 0;
    const hasMetA = metA > 0 ? 0 : 1;
    const hasMetB = metB > 0 ? 0 : 1;
    if (hasMetA !== hasMetB) return hasMetA - hasMetB;

    const rankA = PRIORITY_RANK.get(a.id) ?? VIETNAMESE_SOUND_PRIORITY.length + a.order;
    const rankB = PRIORITY_RANK.get(b.id) ?? VIETNAMESE_SOUND_PRIORITY.length + b.order;
    if (rankA !== rankB) return rankA - rankB;

    if (metA !== metB) return metB - metA;
    return a.order - b.order;
  });

  const picked = candidates[0];
  try {
    localStorage.setItem(DAILY_SOUND_KEY, JSON.stringify({ day, lessonId: picked.id }));
    persistKeyNow(DAILY_SOUND_KEY);
  } catch {}
  return picked;
}
