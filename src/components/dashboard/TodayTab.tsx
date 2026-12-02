import { RankPanel, useRankPanelVisible } from "./RankWidgets";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bug, Check, ChevronDown, ChevronRight, Compass, Layers } from "lucide-react";
import { Button, Card, ProgressRing } from "../ui/kit";
import { Skeleton, SkeletonList } from "../ui/Motion";
import { EmptyBooksIllustration } from "../ui/illustrations";
import InfoTip from "../ui/InfoTip";
import type { WordDetail } from "@/types/database";
import type { TodayWork } from "@/services/smartReview";
import { getUnmasteredWords, getXPState, youngWordCap } from "@/services/smartReview";
import { triggerConfetti } from "@/utils/confetti";
import { getLocalDateString, type StreakStats } from "@/services/streak";
import { minutesFor, type ComebackStatus } from "@/services/comeback";
import { loadCoverage, type Coverage } from "@/services/coverage";
import {
  getPronunciationProgress,
  isLessonPassed,
  loadFastTrackSoundLessons,
  loadPhonemeLessons,
  loadPronunciationLessons,
  matchedStageWordsForLesson,
  nextPronunciationLesson,
  pickDailyBeginnerSound,
  pronunciationPracticedToday,
} from "@/services/pronunciation";
import { getAllMetPhonemeWords } from "@/services/ipaPhonemes";
import { chosenLevel, dismissFastInvite, getLearningTrack, isBeginner, setLearningTrack, shouldShowFastTrackInvite } from "@/services/learnerProfile";
import { buildPathStages } from "@/services/roadmap/stages";
import { currentStage, getRoadmap } from "@/services/roadmap/state";
import { isOnboardingDone } from "@/services/onboarding";
import { filterStudiedReflexWords, isReflexPracticedToday, MIN_REFLEX_STUDIED_WORDS } from "@/services/reflexChallenge";
import { useLearningTrack } from "../Jargon";
import { getAllGrammarProgress, getDueGrammarLessons, initGrammarStorage } from "@/services/grammarService";
import { getTodayGrammarPlan } from "@/services/grammarPath";
import { countWordStatus, WORD_STATUS_LABELS } from "@/services/wordStatus";
import { AI_VOCAB_ENABLED } from "@/services/features";
import { canPinHomeWidget, pinHomeWidget } from "@/services/mobileReminders";
import { PAGE_CONTAINER, type DashboardTab } from "./shared";
import { useAuthStore } from "@/stores/authStore";
import {
  buildTodayTasks,
  cardsLaterToday,
  chosenDailyMinutes,
  coverageGain,
  milestoneToCelebrate,
  pickNextStep,
  primaryTask,
  coreTasks,
  quickStartMode,
  readCoverageBaseline,
  readMilestoneMark,
  saveCoverageBaseline,
  saveMilestoneMark,
  type TodayTask,
  type TodayTaskInput,
} from "./todayPlan";
import TodayChecklist from "./TodayChecklist";
import DayCloseCard from "./DayCloseCard";
import WeeklySummaryCard from "./WeeklySummaryCard";
import { FeedbackDialog } from "./FeedbackForm";
import { isCloudConfigured } from "@/services/supabase";
import StudyLevelBar from "./StudyLevelBar";
import AppUpdateBanner from "./AppUpdateBanner";
import InstallAppCard from "./InstallAppCard";
import RoadmapTodayCard from "../roadmap/RoadmapTodayCard";
import { useRoadmap } from "../roadmap/useRoadmap";
import { PATTERNS } from "@/data/patterns";
import { jumpFlow, planFlow, startFlow } from "@/services/dayFlow";
import { runTodayTask, setPronunciationTarget, weakGrammarTask } from "./runTask";
import { PATTERNS_UPDATED_EVENT } from "@/services/patterns/progress";
import { dueSentenceCount } from "@/services/sentenceReview";
import { allSituations } from "@/data/situations";
import { TALK_UPDATED_EVENT } from "@/services/talk/progress";
import { getTodayUnlockedMilestones, LOCAL_METRICS_EVENT, pendingWeeklyBoss } from "@/services/localMetrics";
import { WEAK_POINTS_EVENT } from "@/services/weakPoints";
import { practicedToday } from "@/services/learningLinks";
import DailyQuestsCard from "./DailyQuestsCard";
import { FOCUS_SETTINGS_EVENT, getFocusSettings, nextReviewPeek } from "@/services/focusSession";
import { nextReviewText } from "@/services/dayClose";

interface TodayTabProps {
  words: WordDetail[];
  todayWork: TodayWork;
  comeback: ComebackStatus | null;
  streakStats: StreakStats;
  onStart: () => void;
  onStartReview?: () => void;
  onStartNew?: () => void;
  /** The 3-card mini session ("Chỉ 1 phút") */
  onQuickStart: () => void;
  /** Timed focus session (minutes) */
  onStartFocus?: (minutes: number) => void;
  onStartReflex?: () => void;
  /** Words often forgotten that are due now: a hint to review them apart from 3 on */
  forgottenDue?: number;
  setActiveTab: (tab: DashboardTab) => void;
  /** Opens a lesson of the grammar book (the grammar the learner keeps missing) */
  openGrammarLesson?: (lessonId: string) => void;
  /** Words still loading: no "done" state yet */
  loading?: boolean;
  simpleMode?: boolean;
  /** Fixed clock for previews */
  now?: Date;
}

/** From this many words often forgotten due now, Today points to their own section */
const FORGOTTEN_HINT_MIN = 3;

function greeting(hour: number, name?: string | null): string {
  const base = hour < 12 ? "Chào buổi sáng" : hour < 18 ? "Chào buổi chiều" : "Chào buổi tối";
  const clean = name?.trim();
  return clean ? `${base}, ${clean} 👋` : `${base} 👋`;
}

/** Minutes for today's words: a new word costs an introduction and a quiz, about two reviews */
function todayMinutes(work: TodayWork): number {
  return minutesFor(work.reviews + work.newToday * 2);
}

/**
 * Redesigned Mobile-First Today Screen:
 * 1. Unified Hero Overview Card (Greeting + Active Level Pill + Daily Goal Ring + 3-Metric Glass Strip)
 * 2. Primary Action Checklist (`TodayChecklist` / `DayCloseCard`)
 * 3. Balanced 2-Column Quick Utility Grid (`Luyện phản xạ` + `Ghim Widget`)
 * 4. Collapsible Quests & Leaderboard section
 */
export default function TodayTab({
  words,
  todayWork,
  comeback,
  streakStats,
  onStart,
  onStartReview,
  onStartNew,
  onQuickStart,
  onStartFocus,
  onStartReflex,
  forgottenDue = 0,
  setActiveTab,
  openGrammarLesson,
  loading = false,
  simpleMode = false,
  now: fixedNow,
}: TodayTabProps) {
  const now = fixedNow ?? new Date();
  const today = getLocalDateString(now);
  const signedIn = useAuthStore((s) => s.user != null);
  const displayName = useAuthStore((s) => s.profile?.displayName);
  const showRank = useRankPanelVisible();
  const [coverage, setCoverage] = useState<Coverage | null>(null);
  const [pron, setPron] = useState<(NonNullable<TodayTaskInput["pronunciation"]> & { soundId?: string | null }) | null>(null);
  const [pronFoundation, setPronFoundation] = useState(false);
  const [grammar, setGrammar] = useState<TodayTaskInput["grammar"]>(null);
  const [reflexDone, setReflexDone] = useState(() => isReflexPracticedToday(now));
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const closeFeedback = useCallback(() => setFeedbackOpen(false), []);
  const prevTodayXpRef = useRef<number>(getXPState().todayXP);
  // One +XP badge on screen at a time: a new gain replaces the badge; the chest shows its own (see DailyQuestsCard)
  const [xpBurst, setXpBurst] = useState<{ id: number; amount: number } | null>(null);
  const chestOpenedAtRef = useRef(0);
  const onChestOpen = useCallback(() => {
    chestOpenedAtRef.current = Date.now();
    setXpBurst(null);
  }, []);

  useEffect(() => {
    const onXp = () => {
      const next = getXPState().todayXP;
      const delta = next - prevTodayXpRef.current;
      prevTodayXpRef.current = next;
      if (delta > 0 && Date.now() - chestOpenedAtRef.current > 1500) {
        setXpBurst({ id: Date.now(), amount: delta });
      }
    };
    window.addEventListener("myenglish-xp-updated", onXp);
    return () => window.removeEventListener("myenglish-xp-updated", onXp);
  }, []);

  useEffect(() => {
    if (!xpBurst) return;
    const t = window.setTimeout(() => setXpBurst(null), 1200);
    return () => window.clearTimeout(t);
  }, [xpBurst]);

  useEffect(() => {
    const onReflexUpdate = () => setReflexDone(isReflexPracticedToday(fixedNow ?? new Date()));
    window.addEventListener("myenglish-reflex-updated", onReflexUpdate);
    return () => window.removeEventListener("myenglish-reflex-updated", onReflexUpdate);
  }, [fixedNow]);

  const [focusMinutes, setFocusMinutes] = useState(() => getFocusSettings().minutes);
  useEffect(() => {
    const onChange = () => setFocusMinutes(getFocusSettings().minutes);
    window.addEventListener(FOCUS_SETTINGS_EVENT, onChange);
    return () => window.removeEventListener(FOCUS_SETTINGS_EVENT, onChange);
  }, []);

  useEffect(() => {
    loadCoverage(words).then(setCoverage).catch(() => setCoverage(null));
  }, [words]);

  useEffect(() => {
    const load = () => {
      const at = fixedNow ?? new Date();
      Promise.all([
        loadPronunciationLessons().catch(() => []),
        loadPhonemeLessons().catch(() => ({ lessons: [], chart: [] })),
        getLearningTrack() === "fast" ? loadFastTrackSoundLessons().catch(() => []) : Promise.resolve([]),
      ])
        .then(([lessons, phonemeRes, fastPool]) => {
          const progress = getPronunciationProgress();
          const currentTrack = getLearningTrack();
          const beginner = isBeginner();
          const road = getRoadmap();
          const levelNow = chosenLevel();
          const curStage = currentStage(
            buildPathStages(PATTERNS, road.goal ?? "all", levelNow && levelNow !== "A0" ? levelNow : "A1"),
            road
          );
          const stageWords = curStage?.words ?? [];
          const dailySound =
            currentTrack === "fast"
              ? pickDailyBeginnerSound(fastPool.length > 0 ? fastPool : phonemeRes.lessons, progress, getAllMetPhonemeWords(), at, {
                  track: "fast",
                  stageWords,
                })
              : beginner
                ? pickDailyBeginnerSound(phonemeRes.lessons, progress, getAllMetPhonemeWords(), at)
                : null;
          const next = nextPronunciationLesson(lessons, progress);
          const doneToday = pronunciationPracticedToday(at);
          const stageMatches = dailySound ? matchedStageWordsForLesson(dailySound, stageWords).slice(0, 3) : [];
          const lessonTitle = dailySound
            ? stageMatches.length > 0
              ? `${dailySound.title} · từ: ${stageMatches.join(", ")}`
              : dailySound.title
            : (next?.title ?? null);
          setPron(
            dailySound || next || doneToday
              ? { doneToday, lessonTitle, soundId: dailySound?.id ?? null }
              : null
          );
          const stage1Left = lessons.some((l) => l.stage === 1 && !isLessonPassed(progress[l.id]));
          setPronFoundation((beginner || currentTrack === "fast") && (!!dailySound || stage1Left || doneToday));
        })
        .catch(() => {
          setPron(null);
          setPronFoundation(false);
        });
      initGrammarStorage()
        .then(() => getTodayGrammarPlan(at))
        .then((plan) => {
          if (plan.pathLength === 0) return setGrammar(null);
          const day = getLocalDateString(at);
          const studiedToday =
            plan.newLessonDoneToday ||
            Object.values(getAllGrammarProgress()).some((p) => !!p.lastAttemptDate && getLocalDateString(new Date(p.lastAttemptDate)) === day);
          setGrammar({
            due: getDueGrammarLessons(at).length,
            studiedToday,
            nextTitle: plan.nextLesson && !plan.newLessonDoneToday ? plan.nextLesson.titleVn || plan.nextLesson.title : null,
            relearnTitle: plan.relearn ? plan.relearn.titleVn || plan.relearn.title : null,
          });
        })
        .catch(() => setGrammar(null));
    };
    load();
    window.addEventListener("myenglish-pronunciation-updated", load);
    window.addEventListener("myenglish-grammar-updated", load);
    window.addEventListener("myenglish-profile-updated", load);
    return () => {
      window.removeEventListener("myenglish-pronunciation-updated", load);
      window.removeEventListener("myenglish-grammar-updated", load);
      window.removeEventListener("myenglish-profile-updated", load);
    };
  }, [streakStats.todayCount, fixedNow]);

  const status = useMemo(() => countWordStatus(words), [words]);
  const hasStudied = useMemo(() => words.some((w) => (w.srs?.reps ?? 0) > 0 || (w.srs?.state ?? 0) > 0), [words]);
  const unmasteredCount = useMemo(() => getUnmasteredWords(words).length, [words]);
  const laterToday = useMemo(() => cardsLaterToday(words, now), [words, todayWork.total]);
  const nextReview = useMemo(() => nextReviewPeek(words, now), [words, todayWork.total]);

  const [baseline, setBaseline] = useState(readCoverageBaseline);
  useEffect(() => {
    if (!coverage || loading || baseline) return;
    const first = { percent: coverage.percent, day: today };
    saveCoverageBaseline(first);
    setBaseline(first);
  }, [coverage, loading, baseline, today]);
  const gain = coverage ? coverageGain(coverage.percent, baseline) : null;
  const milestoneResult = useMemo(
    () => (loading ? { show: null, next: null } : milestoneToCelebrate(status.rememberedLong, readMilestoneMark(), today)),
    [loading, status.rememberedLong, today]
  );
  useEffect(() => {
    if (milestoneResult.next) saveMilestoneMark(milestoneResult.next);
  }, [milestoneResult.next]);

  const inComeback = !!comeback && !comeback.caughtUp;
  const [linksTick, setLinksTick] = useState(0);
  useEffect(() => {
    const bump = () => setLinksTick((t) => t + 1);
    window.addEventListener(TALK_UPDATED_EVENT, bump);
    window.addEventListener(WEAK_POINTS_EVENT, bump);
    window.addEventListener(PATTERNS_UPDATED_EVENT, bump);
    window.addEventListener(LOCAL_METRICS_EVENT, bump);
    return () => {
      window.removeEventListener(TALK_UPDATED_EVENT, bump);
      window.removeEventListener(WEAK_POINTS_EVENT, bump);
      window.removeEventListener(PATTERNS_UPDATED_EVENT, bump);
      window.removeEventListener(LOCAL_METRICS_EVENT, bump);
    };
  }, []);

  const path = useRoadmap();
  const track = useLearningTrack();
  const isFast = track === "fast";
  // The "Tôi có thể…" card and the weekly boss belong to the 12-week track: the full track's Today stays as it was
  const todayMilestones = useMemo(() => (isFast ? getTodayUnlockedMilestones(now) : []), [linksTick, today, isFast]);
  const weeklyBoss = useMemo(
    () => (isFast && PATTERNS.length > 0 ? pendingWeeklyBoss(path.stages, path.road, allSituations()) : null),
    [linksTick, path.stages, path.road, isFast]
  );
  const talkDue = useMemo(
    () => dueSentenceCount(now, { patterns: isFast }),
    [linksTick, today, isFast]
  );
  const weak = useMemo(() => weakGrammarTask(now), [linksTick, today]);
  const reflexStudiedCount = useMemo(() => filterStudiedReflexWords(words).length, [words]);
  const reflexUnlocked = reflexStudiedCount >= MIN_REFLEX_STUDIED_WORDS;
  const reflexRemaining = Math.max(0, MIN_REFLEX_STUDIED_WORDS - reflexStudiedCount);
  const speaking: TodayTaskInput["speaking"] = !PATTERNS.length
    ? null
    : path.road.goal === null
      ? { title: "Chọn mục tiêu cho lộ trình nói", detail: "Du lịch, đi làm, đời sống hay kết bạn", minutes: 1, done: false }
      : path.current && path.plan
        ? {
            title: `Lộ trình nói: ${path.current.title}`,
            detail:
              path.plan.tasks.length > 0
                ? isFast
                  ? `${path.fastProgress.label} · ${path.plan.tasks.length} phần hôm nay`
                  : `Chặng ${path.stages.indexOf(path.current) + 1}/${path.stages.length} · ${path.plan.tasks.length} phần hôm nay`
                : "Xong phần hôm nay, phần tiếp theo vào ngày mai",
            minutes: path.plan.tasks.length > 0 ? path.plan.minutes : 0,
            done: path.plan.tasks.length === 0,
            onPath: true,
          }
        : null;
  const tasks = buildTodayTasks({
    splitVocab: true,
    track,
    reflexLocked: !reflexUnlocked,
    level: chosenLevel(),
    speaking,
    talkReview: { due: talkDue },
    weakGrammar: weak,
    minutes: chosenDailyMinutes(streakStats.dailyGoal),
    vocab: {
      reviews: todayWork.reviews,
      newToday: todayWork.newToday,
      minutes: todayMinutes(todayWork),
      comebackDay: inComeback ? comeback.dayNumber : null,
    },
    grammar: isFast ? null : grammar,
    pronunciation: pron,
    prioritizePronunciation: pronFoundation || isFast,
    reflex: onStartReflex && reflexUnlocked && !isFast ? { doneToday: reflexDone } : null,
  });
  const primary = primaryTask(tasks);
  const empty = !loading && todayWork.total === 0 && !hasStudied && !(isFast && speaking);
  const showFastInvite = !loading && shouldShowFastTrackInvite(isOnboardingDone());
  const quickMode = quickStartMode({
    goalReached: streakStats.goalReached,
    todayCount: streakStats.todayCount,
    hour: now.getHours(),
    canStudy: todayWork.total > 0 || hasStudied,
  });

  const runDeps = {
    setActiveTab,
    startWords: onStart,
    startReview: onStartReview ?? onStart,
    startNew: onStartNew ?? onStart,
    startReflex: onStartReflex,
    openGrammarLesson,
  };
  // One thing opened from the list is a flow too (the running one moved to it, or a flow of its own), so the end of
  // its lesson leads back here. The words and the reflex challenge come back to Today by themselves.
  const isVocabTask = (id: TodayTask["id"]) => id === "vocab" || id === "vocabReview" || id === "vocabNew";
  const run = (task: TodayTask) => {
    if (task.id === "pronunciation" && pron?.soundId) setPronunciationTarget(pron.soundId, "intro");
    if (!jumpFlow(task.id) && !isVocabTask(task.id) && task.id !== "reflex") startFlow([task.id]);
    runTodayTask(task.id, runDeps);
  };
  const startFlowNow = () => {
    const queue = planFlow(coreTasks(tasks));
    if (queue[0] === "pronunciation" && pron?.soundId) setPronunciationTarget(pron.soundId, "intro");
    if (startFlow(queue)) runTodayTask(queue[0], runDeps);
  };
  const isCapped = unmasteredCount >= youngWordCap();
  const more = {
    label: inComeback ? "Ôn thêm thẻ tồn" : isCapped ? `Ôn từ đang học (${unmasteredCount})` : "Học thêm từ mới",
    onClick: !inComeback && !isCapped ? (onStartNew ?? onStart) : onStart,
  };
  const pathLabel = AI_VOCAB_ENABLED ? "Thêm từ bằng AI" : "Bộ từ theo cấp độ";

  const todayCore = empty ? [] : coreTasks(tasks);
  const doneCoreCount = todayCore.filter((t) => t.done).length;
  const totalCoreCount = todayCore.length;
  const heroGoalPct = totalCoreCount > 0 ? Math.round((doneCoreCount / totalCoreCount) * 100) : 0;
  const heroGoalDone = totalCoreCount > 0 && doneCoreCount >= totalCoreCount;

  // Celebrate once per local day when all core Today tasks complete (skipped under fixedNow previews)
  useEffect(() => {
    if (fixedNow || loading || empty || !heroGoalDone) return;
    const key = `myenglish_today_done_confetti_${today}`;
    try {
      if (localStorage.getItem(key) === "1") return;
      localStorage.setItem(key, "1");
      triggerConfetti();
    } catch {}
  }, [fixedNow, loading, empty, heroGoalDone, today]);

  const showQuests = !loading && !empty;
  const twoColumns = showQuests || showRank;
  const [moreOpen, setMoreOpen] = useState(false);
  const [showWidgetPin, setShowWidgetPin] = useState(() => canPinHomeWidget());
  const moreClass = moreOpen ? "" : "hidden min-[1000px]:block";

  return (
    <div className={PAGE_CONTAINER}>
      <div className="space-y-4">
        {/* 1. Unified Hero Overview Card (Greeting + Level Selector + Daily Goal Ring + 3 Key Metrics) */}
        <section
          aria-label="Tổng quan hôm nay"
          className="relative overflow-hidden rounded-3xl border border-teal-500/25 bg-gradient-to-br from-[#0F4C5C] via-[#113D4A] to-[#0B1F2A] p-4 text-white shadow-lg sm:p-6"
        >
          <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-teal-400/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-12 left-1/4 h-40 w-40 rounded-full bg-emerald-400/15 blur-3xl" />

          <div className="relative space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1.5">
                <p className="text-xs font-medium text-teal-100/80 first-letter:uppercase">
                  {now.toLocaleDateString("vi-VN", { weekday: "long", day: "numeric", month: "long" })}
                </p>
                <h2 className="text-xl font-extrabold leading-tight tracking-tight text-white sm:text-2xl">
                  {greeting(now.getHours(), signedIn ? displayName : null)}
                </h2>
                {!loading && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {!isFast && <StudyLevelBar variant="hero-pill" />}
                    {isFast && PATTERNS.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab("patterns")}
                        className="inline-flex min-h-9 items-center rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-teal-100 hover:bg-white/15"
                      >
                        {path.fastProgress.label}
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="relative shrink-0">
                {xpBurst && (
                  <span
                    key={xpBurst.id}
                    aria-live="polite"
                    className="pointer-events-none absolute -top-3 right-2 z-10 rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-extrabold text-amber-950 shadow-sm animate-xp-float"
                  >
                    +{xpBurst.amount} XP
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setActiveTab("analytics")}
                  title="Mục tiêu hôm nay (bấm để xem tiến độ)"
                  className="flex shrink-0 items-center gap-2.5 rounded-2xl border border-white/15 bg-white/10 py-2 pl-2 pr-3.5 text-left backdrop-blur-md transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300/60"
                >
                  <ProgressRing
                    value={heroGoalPct}
                    size={38}
                    stroke={4}
                    done={heroGoalDone}
                    trackClassName="stroke-white/20"
                    fillClassName={heroGoalDone ? "stroke-emerald-300" : "stroke-teal-300"}
                  >
                    {heroGoalDone ? (
                      <Check className="h-4 w-4 text-emerald-300" strokeWidth={3} />
                    ) : (
                      <span className="text-[10px] font-extrabold text-teal-200">{heroGoalPct}%</span>
                    )}
                  </ProgressRing>
                  <span className="leading-tight">
                    <span className="block text-sm font-extrabold text-white">
                      {totalCoreCount > 0 ? `${doneCoreCount}/${totalCoreCount} việc` : "Bắt đầu"}
                    </span>
                    <span className="block text-[11px] text-teal-100/80">Mục tiêu hôm nay</span>
                  </span>
                </button>
              </div>
            </div>

            {!loading && !empty && hasStudied && (
              <div className="grid grid-cols-3 divide-x divide-white/15 rounded-2xl border border-white/15 bg-white/10 py-2.5 text-center backdrop-blur-md">
                <button
                  type="button"
                  onClick={() => setActiveTab("library")}
                  className="px-2 transition-opacity hover:opacity-85"
                >
                  <div className="font-mono text-lg font-extrabold text-teal-200 sm:text-xl">{status.rememberedLong}</div>
                  <div className="text-[11px] text-teal-50/85">từ {WORD_STATUS_LABELS.remembered_long.toLowerCase()}</div>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("library")}
                  className="px-2 transition-opacity hover:opacity-85"
                >
                  <div className="font-mono text-lg font-extrabold text-white sm:text-xl">{status.learning}</div>
                  <div className="text-[11px] text-teal-50/85">từ {WORD_STATUS_LABELS.learning.toLowerCase()}</div>
                </button>
                <div className="px-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab("analytics")}
                    className="w-full transition-opacity hover:opacity-85"
                  >
                    <div className="font-mono text-lg font-extrabold text-amber-300 sm:text-xl">
                      {gain ? `${gain.from}%→${gain.to}%` : coverage ? `~${coverage.percent}%` : "…"}
                    </div>
                  </button>
                  <div className="inline-flex items-center justify-center gap-0.5 text-[11px] text-teal-50/85">
                    <button type="button" onClick={() => setActiveTab("analytics")} className="hover:underline">
                      đọc hiểu
                    </button>
                    <InfoTip title="Tỷ lệ đọc hiểu" tone="onDark" compact>
                      <p>Phần trăm từ bạn biết trong bài đọc công việc và giao tiếp thực tế.</p>
                      {gain && baseline && (
                        <p className="mt-2 text-xs text-slate-500 dark:text-zinc-400">
                          Tăng từ ngày {baseline.day.split("-").slice(1).reverse().map(Number).join("/")}.
                        </p>
                      )}
                    </InfoTip>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        <div className={twoColumns ? "grid gap-4 items-start min-[1000px]:grid-cols-[minmax(0,1fr)_320px]" : "max-w-3xl mx-auto space-y-4"}>
          <div className="min-w-0 space-y-4">
            {!loading && <AppUpdateBanner />}
            {!loading && <InstallAppCard />}
            {showFastInvite && (
              <Card className="space-y-2.5 border-teal-200 dark:border-teal-800/60 bg-teal-50/70 dark:bg-teal-950/20">
                <div className="space-y-1">
                  <p className="text-sm font-bold text-teal-950 dark:text-teal-100">
                    Muốn tập trung nghe & nói để giao tiếp trong 12 tuần?
                  </p>
                  <p className="text-xs leading-relaxed text-teal-900/90 dark:text-teal-200/90">
                    Lộ trình Giao tiếp cấp tốc dành ≥75% thời gian cho nói, nghe trước và ôn câu trong tình huống quen thuộc. Dữ liệu hiện tại của bạn được giữ nguyên.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setLearningTrack("fast")}
                  >
                    Chuyển sang lộ trình 12 tuần
                  </Button>
                  <Button size="sm" variant="ghost" onClick={dismissFastInvite}>
                    Giữ lộ trình hiện tại
                  </Button>
                </div>
              </Card>
            )}
            {!loading && todayMilestones.length > 0 && (
              <Card
                className={`space-y-2 border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/20 ${
                  simpleMode ? "" : "animate-celebrate-pop"
                }`}
              >
                <p className="text-xs font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                  Mốc "Tôi có thể…" mới hôm nay
                </p>
                <ul className="space-y-1">
                  {todayMilestones.map((m) => (
                    <li key={m.stageId} className="text-sm font-semibold text-emerald-950 dark:text-emerald-100">
                      • {m.statement}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => setActiveTab("analytics")}
                  className="text-xs font-semibold text-emerald-800 underline underline-offset-2 dark:text-emerald-300"
                >
                  Xem tất cả trong Tôi → Tiến độ
                </button>
              </Card>
            )}
            {!loading && weeklyBoss && (
              <Card className="space-y-2 border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/20 animate-rise-in">
                <p className="text-sm font-bold text-amber-950 dark:text-amber-100">
                  Thử thách cuối Tuần {weeklyBoss.week}: {weeklyBoss.stageTitles[0]} + {weeklyBoss.stageTitles[1]}
                </p>
                <p className="text-xs text-amber-900/90 dark:text-amber-200/90">
                  Ghép 2 hội thoại của tuần để kiểm tra phản xạ giao tiếp không gợi ý.
                </p>
                <Button size="sm" variant="secondary" onClick={() => setActiveTab("patterns")}>
                  Mở thử thách Tuần {weeklyBoss.week}
                </Button>
              </Card>
            )}
            {!loading && !empty && <WeeklySummaryCard simple={simpleMode} now={fixedNow} />}

            {/* 2. Primary Action Checklist */}
            {loading ? (
              // The list's shape while the words load: heading, main button, three rows
              <Card className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <Skeleton className="h-6 w-44 rounded-lg" />
                  <Skeleton className="h-6 w-16 rounded-full" />
                </div>
                <Skeleton className="h-14 rounded-2xl" />
                <SkeletonList rows={3} className="space-y-2" />
              </Card>
            ) : empty ? (
              <Card className="space-y-4 text-center py-6">
                <EmptyBooksIllustration className="mx-auto h-24 w-24" />
                <div className="mx-auto max-w-md space-y-1.5">
                  <p className="text-lg font-bold text-slate-900 dark:text-white">Sẵn sàng học 5 từ đầu tiên?</p>
                  <p className="text-sm text-slate-600 dark:text-zinc-300">
                    {AI_VOCAB_ENABLED
                      ? `Mở "${pathLabel}" để thêm vài từ đầu tiên.`
                      : `Chọn cấp độ (gợi ý A1) trong "${pathLabel}" để mỗi ngày học nhẹ vài từ thông dụng nhất.`}
                  </p>
                </div>
                <Button size="lg" block autoFocus onClick={() => setActiveTab("capture")}>
                  <Layers className="h-5 w-5" /> Mở {pathLabel}
                </Button>
              </Card>
            ) : primary ? (
              <TodayChecklist
                tasks={tasks}
                primary={primary}
                heading={inComeback ? `Kế hoạch quay lại · ngày ${comeback.dayNumber}` : "Nhiệm vụ học hôm nay"}
                onRun={run}
                onStartFlow={startFlowNow}
                quickMode={quickMode}
                onQuickStart={onQuickStart}
                streak={streakStats.currentStreak}
                onFocus={onStartFocus ? () => onStartFocus(focusMinutes) : undefined}
                focusMinutes={focusMinutes}
                goalReached={streakStats.goalReached}
                nextReviewLine={nextReviewText(nextReview, now)}
                day={today}
              />
            ) : (
              <DayCloseCard
                streakStats={streakStats}
                laterToday={laterToday}
                hour={now.getHours()}
                nextStep={pickNextStep({
                  pronunciationAvailable: !!pron,
                  pronunciationDone: !!pron?.doneToday,
                  simple: simpleMode,
                  talkDone: practicedToday("talk", now),
                })}
                onNextStep={(step) => setActiveTab(step.tab)}
                onQuickStart={onQuickStart}
                more={streakStats.todayCount > 0 ? more : null}
                nextReview={nextReview}
                dueNow={todayWork.reviews}
                milestone={milestoneResult.show}
                now={fixedNow}
                onFeedback={isCloudConfigured() ? () => setFeedbackOpen(true) : undefined}
              />
            )}

            {!loading && !empty && !reflexUnlocked && onStartReflex && !isFast && (
              <div
                className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-900/60 px-3.5 py-2.5 text-xs font-medium text-slate-600 dark:text-zinc-400"
                role="status"
              >
                Còn <strong className="text-slate-900 dark:text-zinc-200">{reflexRemaining} từ nữa</strong> để mở Thử thách phản xạ ({reflexStudiedCount}/{MIN_REFLEX_STUDIED_WORDS} từ đã học).
              </div>
            )}

            {!loading && forgottenDue >= FORGOTTEN_HINT_MIN && (
              <button
                onClick={() => setActiveTab("forgotten")}
                className="motion-lift w-full min-h-14 flex items-center gap-3 px-3.5 py-3 md:px-4 rounded-2xl border border-red-200 dark:border-red-500/30 bg-white dark:bg-zinc-900 text-left text-slate-800 dark:text-zinc-100 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-300">
                  <Bug className="h-5 w-5" />
                </span>
                <span className="flex-1 text-sm">
                  <b>{forgottenDue} từ hay quên</b> đang chờ. Ôn riêng nhóm này để nhớ chắc hơn?
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" />
              </button>
            )}

            {/* 3. Home Screen Widget */}
            {showWidgetPin && (
              <div className="grid grid-cols-1 gap-3">

                {showWidgetPin && (
                  <Card className="flex items-center gap-3 p-3.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-500/10 dark:text-teal-300">
                      <Layers className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold text-slate-900 dark:text-white">Widget màn hình</span>
                      <span className="block text-xs text-slate-500 dark:text-zinc-400">Tự đổi từ mỗi 4 phút</span>
                    </span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        if (pinHomeWidget()) setShowWidgetPin(false);
                      }}
                    >
                      Ghim
                    </Button>
                  </Card>
                )}
              </div>
            )}

            {!loading && empty && <RoadmapTodayCard setActiveTab={setActiveTab} showStart />}
          </div>

          {/* 4. Secondary Quests & Weekly Rank */}
          {(showQuests || showRank) && (
            <>
              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                aria-expanded={moreOpen}
                className="min-[1000px]:hidden w-full min-w-0 min-h-12 flex items-center gap-3 px-3.5 md:px-4 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-left text-slate-700 dark:text-zinc-200"
              >
                <Compass className="h-5 w-5 shrink-0 text-teal-700 dark:text-teal-300" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {moreOpen ? "Thu gọn nhiệm vụ thưởng & xếp hạng" : "Xem thêm: Nhiệm vụ thưởng XP & Đua top tuần"}
                </span>
                <ChevronDown className={`h-5 w-5 shrink-0 transition-transform ${moreOpen ? "rotate-180" : ""}`} />
              </button>

              <aside className={`min-w-0 space-y-4 ${moreClass} min-[1000px]:col-start-2 min-[1000px]:row-start-1`}>
                {showQuests && (
                  <DailyQuestsCard
                    words={words}
                    newToday={todayWork.newToday}
                    dailyGoal={streakStats.dailyGoal}
                    hasStudied={hasStudied}
                    freezesAvailable={streakStats.freezesAvailable}
                    refreshKey={streakStats.todayCount}
                    onStartReview={onStart}
                    onStartFocus={onStartFocus ? () => onStartFocus(focusMinutes) : undefined}
                    onStartReflex={onStartReflex}
                    setActiveTab={setActiveTab}
                    onChestOpen={onChestOpen}
                    now={fixedNow}
                  />
                )}
                {showRank && <RankPanel onNavigate={setActiveTab} />}
              </aside>
            </>
          )}
        </div>
      </div>
      <FeedbackDialog open={feedbackOpen} onClose={closeFeedback} />
    </div>
  );
}
