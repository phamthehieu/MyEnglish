/**
 * The Today screen's plan, as pure functions (tested in test/gd4-today.test.ts) plus the few marks it keeps
 * in localStorage:
 *  - ordered around the daily time budget (`minutes` chosen at onboarding): speaking path & missed conversation
 *    sentences (when chosen), words (reviews + new words), any weak grammar stage, then extra grammar/pronunciation/
 *    reflex suggestions that still fit inside the chosen minutes (overflow tasks are marked `optional`)
 *  - the main button is always the first non-optional undone task
 *  - small moments: a "Nhớ lâu" milestone (celebrated once), the coverage gain since the first measure,
 *    the weekly summary card shown on the first day the app is opened in a new week
 */
import type { WordDetail } from "@/types/database";
import type { DashboardTab } from "./shared";
import { DAILY_PLANS, type DailyMinutes } from "@/services/onboarding";
import { nextLocalDayStart } from "@/services/cards";
import { getLocalDateString } from "@/services/streak";
import { weekKey } from "@/services/progress";
import { persistKeyNow } from "@/services/storageBackup";
import type { LearningTrack } from "@/services/learnerProfile";

// ─── The minutes chosen at onboarding ────────────────────────────────────────

/** The plan (5 / 10 / 15 / 20 / 30 minutes) of the daily goal; a goal set by hand takes the plan with the nearest goal */
export function chosenDailyMinutes(dailyGoal: number): DailyMinutes {
  const plans = Object.values(DAILY_PLANS);
  const exact = plans.find((p) => p.dailyGoal === dailyGoal);
  if (exact) return exact.minutes;
  return plans.reduce((best, p) => (Math.abs(p.dailyGoal - dailyGoal) < Math.abs(best.dailyGoal - dailyGoal) ? p : best)).minutes;
}

// ─── Today's list ────────────────────────────────────────────────────────────

export type TodayTaskId =
  | "speaking"
  | "talkReview"
  | "vocab"
  | "vocabReview"
  | "vocabNew"
  | "weakGrammar"
  | "grammar"
  | "pronunciation"
  | "reflex";

export interface TodayTask {
  id: TodayTaskId;
  title: string;
  detail: string;
  /** Estimated minutes */
  minutes: number;
  done: boolean;
  /** Beyond the minutes a day the learner chose: offered as extra ("Thêm nếu muốn"), not counted in the day's progress */
  optional?: boolean;
}

export interface TodayTaskInput {
  minutes: DailyMinutes;
  /** Split vocab into separate "Ôn từ đến hạn" and "Học từ mới" tasks (#33). */
  splitVocab?: boolean;
  vocab: {
    reviews: number;
    newToday: number;
    minutes: number;
    /** Day of a comeback plan still running (null otherwise) */
    comebackDay?: number | null;
  };
  /** null: no grammar book imported */
  grammar: {
    due: number;
    studiedToday: boolean;
    /** Next new lesson of the path, when one is still for today */
    nextTitle: string | null;
    /** A lesson whose quick check failed, to redo */
    relearnTitle: string | null;
  } | null;
  /** null: nothing to offer (every lesson passed and none practised today) */
  pronunciation: { doneToday: boolean; lessonTitle: string | null } | null;
  /** Foundation beginners (A0) still in Stage 1 pronunciation: keep pronunciation as a core daily task */
  prioritizePronunciation?: boolean;
  /** null or undefined: reflex challenge not displayed as a task */
  reflex?: { doneToday: boolean } | null;
  /** True when the learner has fewer than MIN_REFLEX_STUDIED_WORDS studied words: never show Reflex invite on Today */
  reflexLocked?: boolean;
  /** Learning track ("fast" 12-week spoken communication vs "full" balanced track) */
  track?: LearningTrack;
  /** Optional learner CEFR level used to split daily minutes between speaking and vocab (#10) */
  level?: string | null;
  /** The day's work on the speaking path ("Lộ trình nói"): the spine of the list, first on it; null or undefined: no path */
  speaking?: {
    title: string;
    detail: string;
    minutes: number;
    done: boolean;
    /** A speaking goal is chosen and its stages are being learned (false: only the offer to choose one) */
    onPath?: boolean;
  } | null;
  /** Conversation sentences missed earlier and due today (talk/review.ts); null, undefined or 0: none */
  talkReview?: { due: number } | null;
  /** The grammar of a speaking stage whose patterns keep failing (weakPoints.ts); null or undefined: none */
  weakGrammar?: { title: string; misses: number; reviewedToday: boolean } | null;
}

/** Minutes for reviewing missed conversation sentences: about 20 seconds each, at least 2 */
export const talkReviewMinutes = (due: number) => Math.max(2, Math.round(due / 3));

export const GRAMMAR_TASK_MINUTES = 5;

/**
 * Splits a learner's chosen daily minutes between the speaking path and vocabulary (#10).
 * Fast communication track spends >=75% on speaking/listening; full track uses 50/50 (or 60/40 for B2+).
 */
export function allocateDailyBudget(
  totalMinutes: number,
  options: { hasSpeaking?: boolean; hasVocab?: boolean; level?: string | null; track?: LearningTrack } = {}
): { speakingMinutes: number; vocabMinutes: number } {
  const safeTotal = Math.max(1, Math.round(totalMinutes));
  const { hasSpeaking = true, hasVocab = true, level, track } = options;
  if (!hasSpeaking) return { speakingMinutes: 0, vocabMinutes: hasVocab ? safeTotal : 0 };
  if (!hasVocab) return { speakingMinutes: safeTotal, vocabMinutes: 0 };

  if (track === "fast") {
    const speakingMinutes = Math.max(1, Math.min(safeTotal - 1, Math.ceil(safeTotal * 0.75)));
    return { speakingMinutes, vocabMinutes: safeTotal - speakingMinutes };
  }

  const speakingShare = level === "B2" || level === "C1" ? 0.6 : 0.5;
  const speakingMinutes = Math.max(1, Math.min(safeTotal - 1, Math.round(safeTotal * speakingShare)));
  return { speakingMinutes, vocabMinutes: safeTotal - speakingMinutes };
}

export function vocabDetail(reviews: number, newToday: number): string {
  if (reviews + newToday === 0) return "Đã xong phần từ hôm nay";
  return [reviews > 0 ? `${reviews} thẻ ôn` : "", newToday > 0 ? `${newToday} từ mới` : ""].filter(Boolean).join(" · ");
}

/**
 * Today's checklist fitted around the chosen daily minutes (#10):
 * speaking path & due talk sentences first (when active), then words (optionally split into reviews
 * and a 5-word new batch), then weak grammar, followed by extras (grammar/pronunciation/reflex) while budget allows.
 */
export function buildTodayTasks(input: TodayTaskInput): TodayTask[] {
  const v = input.vocab;
  const isFast = input.track === "fast";
  const hasVocabWork = v.reviews + v.newToday > 0;
  const activeSpeaking = Boolean(input.speaking && !input.speaking.done && input.speaking.minutes > 0);
  let effectiveSpeakingMinutes = input.speaking?.minutes ?? 0;
  let effectiveVocabMinutes = v.minutes;

  if (activeSpeaking && hasVocabWork && effectiveSpeakingMinutes + effectiveVocabMinutes > input.minutes * 1.1) {
    const split = allocateDailyBudget(input.minutes, {
      hasSpeaking: true,
      hasVocab: true,
      level: input.level,
      track: input.track,
    });
    effectiveSpeakingMinutes = Math.min(effectiveSpeakingMinutes, split.speakingMinutes);
    effectiveVocabMinutes = Math.min(effectiveVocabMinutes, Math.max(1, input.minutes - effectiveSpeakingMinutes));
  }

  // Fast track Today checklist: Speaking -> Sentence Review ("Ôn câu") -> Pronunciation (all listening/speaking).
  // Oxford grammar, locked reflex, and month ETAs stay hidden from Today; vocab goes secondary under optional.
  if (isFast) {
    const fastCore: TodayTask[] = [];
    if (input.speaking) {
      fastCore.push({
        id: "speaking",
        title: input.speaking.title,
        detail: input.speaking.detail,
        minutes: effectiveSpeakingMinutes,
        done: input.speaking.done,
      });
    }
    const due = input.talkReview?.due ?? 0;
    if (due > 0) {
      fastCore.push({
        id: "talkReview",
        title: "Ôn câu",
        detail: `${due} câu đến hạn`,
        minutes: talkReviewMinutes(due),
        done: false,
      });
    }
    const p = input.pronunciation;
    if (p) {
      fastCore.push({
        id: "pronunciation",
        title: input.prioritizePronunciation ? "Phát âm nền tảng" : "1 điểm phát âm",
        detail: p.doneToday ? "Đã luyện hôm nay" : (p.lessonTitle ?? "Nghe mẫu và tập đọc theo"),
        minutes: 3,
        done: p.doneToday,
      });
    }
    const fastExtras: TodayTask[] = [];
    if (hasVocabWork) {
      fastExtras.push({
        id: "vocab",
        title: "Ôn & học từ của chặng",
        detail: vocabDetail(v.reviews, v.newToday),
        minutes: Math.max(1, effectiveVocabMinutes),
        done: false,
        optional: true,
      });
    }
    return [...fastCore, ...fastExtras];
  }

  const tasks: TodayTask[] = [];
  if (input.splitVocab && !v.comebackDay && hasVocabWork) {
    const minNew = v.newToday > 0 ? 1 : 0;
    const minRev = v.reviews > 0 ? 1 : 0;
    const rawNew =
      v.newToday > 0
        ? Math.max(
            minNew,
            Math.min(
              effectiveVocabMinutes - minRev,
              Math.round((effectiveVocabMinutes * (v.newToday * 2)) / (v.reviews + v.newToday * 2))
            )
          )
        : 0;
    const newMin = v.newToday > 0 ? Math.max(1, rawNew) : 0;
    const revMin = v.reviews > 0 ? Math.max(1, effectiveVocabMinutes - newMin) : 0;
    if (v.reviews > 0) {
      tasks.push({
        id: "vocabReview",
        title: "Ôn từ đến hạn",
        detail: `${v.reviews} thẻ ôn`,
        minutes: revMin,
        done: false,
      });
    }
    if (v.newToday > 0) {
      tasks.push({
        id: "vocabNew",
        title: "Học từ mới",
        detail: `${v.newToday} từ mới (nhóm 5 từ)`,
        minutes: newMin,
        done: false,
      });
    }
  } else {
    tasks.push({
      id: "vocab",
      title: v.comebackDay ? `Ôn từ · kế hoạch quay lại, ngày ${v.comebackDay}` : "Ôn từ & học từ mới",
      detail: vocabDetail(v.reviews, v.newToday),
      minutes: effectiveVocabMinutes,
      done: !hasVocabWork,
    });
  }
  const extras: TodayTask[] = [];
  // The grammar behind the sentences the learner keeps missing: part of the day (a few minutes), not an extra
  const w = input.weakGrammar;
  if (w) {
    tasks.push({
      id: "weakGrammar",
      title: `Ngữ pháp hay sai: ${w.title}`,
      detail: w.reviewedToday ? "Đã xem lại hôm nay" : `Sai ${w.misses} câu mẫu gần đây, xem lại vài phút`,
      minutes: 3,
      done: w.reviewedToday,
    });
  }
  const g = input.grammar;
  // A learner on the speaking path gets the grammar of each stage inside it, so a new lesson of the book (in the book's
  // order, often far from what they are saying) is not pushed on them: only reviews, a lesson to redo, or one done today.
  // Only the offer to choose a goal on the list: no path yet, the book's next lesson is still offered.
  const newLesson = input.speaking?.onPath ? null : g?.nextTitle;
  if (g && (g.studiedToday || g.due > 0 || g.relearnTitle || newLesson)) {
    extras.push({
      id: "grammar",
      title: g.studiedToday
        ? "1 bài ngữ pháp"
        : g.due > 0
          ? "Ôn 1 bài ngữ pháp"
          : g.relearnTitle
            ? "Học lại 1 bài ngữ pháp"
            : "1 bài ngữ pháp mới",
      detail: g.studiedToday
        ? "Đã học hôm nay"
        : g.due > 1
          ? `${g.due} bài đến hạn ôn, hôm nay làm 1 bài là đủ`
          : g.due === 1
            ? "1 bài đến hạn ôn, vài phút là xong"
            : (g.relearnTitle ?? newLesson ?? ""),
      minutes: GRAMMAR_TASK_MINUTES,
      done: g.studiedToday,
    });
  }
  const p = input.pronunciation;
  if (p) {
    if (input.prioritizePronunciation) {
      tasks.push({
        id: "pronunciation",
        title: "Phát âm nền tảng",
        detail: p.doneToday ? "Đã luyện hôm nay" : (p.lessonTitle ?? "Nghe mẫu và tập đọc theo"),
        minutes: 3,
        done: p.doneToday,
      });
    } else {
      extras.push({
        id: "pronunciation",
        title: "1 bài phát âm ngắn",
        detail: p.doneToday ? "Đã luyện hôm nay" : (p.lessonTitle ?? "Nghe và đọc to theo"),
        minutes: input.minutes === 5 ? 3 : 5,
        done: p.doneToday,
      });
    }
  }
  const r = input.reflexLocked ? null : input.reflex;
  if (r) {
    extras.push({
      id: "reflex",
      title: "Luyện phản xạ",
      detail: r.doneToday ? "Đã luyện hôm nay" : "Thử thách tính giờ · bứt phá XP",
      minutes: 3,
      done: r.doneToday,
    });
  }
  const maxExtras = input.minutes >= 10 ? (r ? 3 : 2) : (r ? 2 : 1);
  // The speaking path comes first, then the sentences missed in conversations: saying them again while they are fresh
  const spine: TodayTask[] = input.speaking
    ? [
        {
          id: "speaking",
          title: input.speaking.title,
          detail: input.speaking.detail,
          minutes: effectiveSpeakingMinutes,
          done: input.speaking.done,
        },
      ]
    : [];
  const due = input.talkReview?.due ?? 0;
  if (due > 0) {
    spine.push({
      id: "talkReview",
      title: "Ôn câu hội thoại đã nói sai",
      detail: `${due} câu đến hạn`,
      minutes: talkReviewMinutes(due),
      done: false,
    });
  }
  // The day fits in the minutes chosen: the path and the words always, then each extra while there is time left
  let used = [...spine, ...tasks].reduce((sum, t) => sum + t.minutes, 0);
  const sized = extras.slice(0, maxExtras).map((t) => {
    const fits = used + t.minutes <= input.minutes;
    if (fits) used += t.minutes;
    return fits ? t : { ...t, optional: true };
  });
  return [...spine, ...tasks, ...sized.filter((t) => !t.optional), ...sized.filter((t) => t.optional)];
}

/** The things that make the day (the extras beyond the chosen minutes left out) */
export function coreTasks(tasks: readonly TodayTask[]): TodayTask[] {
  return tasks.filter((t) => !t.optional);
}

/** The main button: the first thing not done yet, the day's own things before the extras (null = everything done) */
export function primaryTask(tasks: readonly TodayTask[]): TodayTask | null {
  return tasks.find((t) => !t.done && !t.optional) ?? tasks.find((t) => !t.done) ?? null;
}

/** The tab each thing opens (words start a session instead) */
export const TASK_TAB: Record<Exclude<TodayTaskId, "vocab" | "vocabReview" | "vocabNew">, DashboardTab> = {
  speaking: "patterns",
  talkReview: "talk",
  weakGrammar: "grammar",
  grammar: "grammar",
  pronunciation: "pronunciation",
  reflex: "leaderboard",
};

// ─── "Chỉ 1 phút" and the day close ──────────────────────────────────────────

/**
 * The 3-card mini session that keeps the streak: offered while the daily goal is not reached, stressed after
 * 18:00 when nothing was studied today.
 */
export function quickStartMode(s: { goalReached: boolean; todayCount: number; hour: number; canStudy: boolean }): "hidden" | "normal" | "urgent" {
  if (s.goalReached || !s.canStudy) return "hidden";
  return s.hour >= 18 && s.todayCount === 0 ? "urgent" : "normal";
}

/** Learning / relearning cards (minute steps) that come due later today: "Tối nay còn ~N thẻ" */
export function cardsLaterToday(words: readonly WordDetail[], now: Date = new Date()): number {
  const end = nextLocalDayStart(now);
  let n = 0;
  for (const w of words) {
    if (w.suspended) continue;
    for (const srs of [w.srs, w.srsProduction]) {
      if (!srs?.next_review_date || (srs.state !== 1 && srs.state !== 3)) continue;
      const due = new Date(srs.next_review_date).getTime();
      if (due > now.getTime() && due < end) n++;
    }
  }
  return n;
}

export interface NextStep {
  label: string;
  tab: DashboardTab;
}

/**
 * The one light thing offered once the day is done: first using what was learned in a conversation (when none was
 * practised today), then pronunciation, then reading
 */
export function pickNextStep(s: { pronunciationAvailable: boolean; pronunciationDone: boolean; simple: boolean; talkDone?: boolean }): NextStep {
  if (s.talkDone === false) return { label: "Dùng từ vừa học trong một hội thoại", tab: "talk" };
  if (s.pronunciationAvailable && !s.pronunciationDone) return { label: "Phát âm 5 phút", tab: "pronunciation" };
  // Reading asks for a real text to paste: too much for a beginner at the end of the day
  if (!s.simple) return { label: "Đọc một đoạn thật", tab: "reading" };
  return { label: "Xem tiến độ", tab: "analytics" };
}

// ─── Moments: milestones, coverage gain, weekly card ─────────────────────────

/** "Nhớ lâu" counts worth a small celebration (words only marked "Đã biết" never count) */
export const REMEMBERED_MILESTONES = [100, 250, 500, 1000] as const;

export interface MilestoneMark {
  value: number;
  /** Local day it was first celebrated: the line stays for that day */
  day: string;
}

/**
 * The milestone to show: a new one the first time the count reaches it (the highest one reached), then the
 * same one for the rest of that day; never again after. `next` is the mark to save (null = unchanged).
 */
export function milestoneToCelebrate(
  count: number,
  stored: MilestoneMark | null,
  today: string
): { show: number | null; next: MilestoneMark | null } {
  const reached = [...REMEMBERED_MILESTONES].reverse().find((m) => count >= m) ?? null;
  if (reached !== null && reached > (stored?.value ?? 0)) return { show: reached, next: { value: reached, day: today } };
  if (stored && stored.day === today) return { show: stored.value, next: null };
  return { show: null, next: null };
}

export interface CoverageBaseline {
  percent: number;
  day: string;
}

/** "46% → 52%": only once the coverage went up since the first measure */
export function coverageGain(current: number, baseline: CoverageBaseline | null): { from: number; to: number } | null {
  return baseline && current > baseline.percent ? { from: baseline.percent, to: current } : null;
}

export interface WeeklyCardMark {
  week: string;
  /** First day the app was opened this week: the card shows on that day only */
  day: string;
  dismissed: boolean;
}

/** The weekly summary shows on the first day the app is opened in a new week (Monday most of the time), until hidden */
export function weeklyCardVisibility(stored: WeeklyCardMark | null, now: Date = new Date()): { visible: boolean; next: WeeklyCardMark | null } {
  const week = weekKey(now);
  const today = getLocalDateString(now);
  if (!stored || stored.week !== week) return { visible: true, next: { week, day: today, dismissed: false } };
  return { visible: !stored.dismissed && stored.day === today, next: null };
}

const MILESTONE_KEY = "myenglish_remembered_milestone_v1";
const COVERAGE_BASELINE_KEY = "myenglish_coverage_baseline_v1";
const WEEKLY_CARD_KEY = "myenglish_weekly_card_v1";

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    persistKeyNow(key);
  } catch {}
}

export const readMilestoneMark = () => readJson<MilestoneMark>(MILESTONE_KEY);
export const saveMilestoneMark = (m: MilestoneMark) => writeJson(MILESTONE_KEY, m);
export const readCoverageBaseline = () => readJson<CoverageBaseline>(COVERAGE_BASELINE_KEY);
export const saveCoverageBaseline = (b: CoverageBaseline) => writeJson(COVERAGE_BASELINE_KEY, b);
export const readWeeklyCardMark = () => readJson<WeeklyCardMark>(WEEKLY_CARD_KEY);
export const saveWeeklyCardMark = (m: WeeklyCardMark) => writeJson(WEEKLY_CARD_KEY, m);
