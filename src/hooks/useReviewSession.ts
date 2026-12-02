import { useState, useEffect, useRef, useMemo } from "react";
import { countTodayWork } from "@/services/todayWork";
import {
  getNextIntervalPreviews,
  Rating,
  type FSRSResult,
  type IntervalPreviews,
} from "@/services/srs";
import { calculateStreakAndGoal, getLocalDateString } from "@/services/streak";
import { shouldCelebrateDailyGoal } from "@/services/progress";
import { parseTerms, type WordDetail, type ReviewCard } from "@/types/database";
import { isValidEvidence, toCard } from "@/services/cards";
import { isSimpleMode } from "@/services/learnerProfile";
import {
  isCatalogSynonym,
  isKnownOnly,
  isLeech,
  isNewCard,
  needsRelearnIntro,
  requeuePosition,
  getXPState,
  selectExerciseType,
  deriveRating,
  matchTypedAnswer,
  formInSentence,
  pickExample,
  prepareContextMatch,
  prepareMeaningMatch,
  batchMeaningMatchGroup,
  freeWritingUsedToday,
  FREE_WRITING_PER_DAY,
  MATURE_STABILITY_DAYS,
  type ExerciseType,
  type XPReward,
  type XPState,
} from "@/services/smartReview";
import { getRecentIntros } from "@/services/intros";
import { hasVietnameseLetters, undoTelex } from "@/lib/telex";
import {
  cardWithResult,
  INTRO_MIN_GAP_MS,
  postponeNewCard,
  recordCardAnswer,
  recordIntro,
  markWordKnown,
  schedulingDecision,
  type PracticeReason,
} from "@/services/reviewRecorder";
import { nextWaitingWord } from "@/services/vocabFeed";
import { loadCatalogMeanings } from "@/services/vocabCatalog";
import { setMainSessionActive } from "@/services/activeSession";
import { needsIntro } from "@/services/popupSession";
import { checkAiReady } from "@/services/ai";
import { buildPretest, recordPretest, shouldPretest, type PretestResult } from "@/services/pretest";
import { celebrationFor, type Celebration } from "@/services/celebrations";
import { logLearningEvent } from "@/services/learningEvents";
import { checkAndUnlockAchievements, recordFirstTryCorrect } from "@/services/achievements";
import { triggerConfetti } from "@/utils/confetti";
import { playAnswerSound, playSound, playWrongTry, resetSoundSession } from "@/services/sound";
import { handleSpeak, AUTO_SPEAK_DELAY_MS } from "@/components/review/speech";

const MAX_REQUEUES_PER_WORD = 2;
const REQUEUE_GAP = 3; // Cards shown before a forgotten word comes back
const INTRO_GAP = 4; // Cards shown between a new word's introduction and its first quiz
// Cards shown between that first quiz (recalled) and the second, harder one: typing the word
const SECOND_RECALL_GAP = 8;
// Fewer cards than this left after the first recall: no second one this session (it would come right away)
const MIN_SECOND_RECALL_GAP = 3;
/** Local day the daily goal was last celebrated with confetti (once a day, see shouldCelebrateDailyGoal) */
const GOAL_CELEBRATED_KEY = "myenglish_goal_celebrated_v1";

function readGoalCelebratedDay(): string | null {
  try {
    return localStorage.getItem(GOAL_CELEBRATED_KEY);
  } catch {
    return null;
  }
}

function markGoalCelebrated(day: string): void {
  try {
    localStorage.setItem(GOAL_CELEBRATED_KEY, day);
  } catch {}
}

/** Index of the first letter that differs (to tell the learner how much of a typed answer was right) */
export function firstMismatchIndex(input: string, target: string): number {
  const a = input.trim().toLowerCase();
  const b = target.trim().toLowerCase();
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

export type StudyMode =
  | "mixed"
  | "flip"
  | "cloze"
  | "spelling"
  | "multiple_choice"
  | "sentence_builder"
  | "context_match"
  | "meaning_match"
  | "listening"
  | "reverse_cloze"
  | "free_writing"
  | "letter_tiles";

export interface SessionStats {
  /** Words that reached long-term memory in this session */
  masteredWords: string[];
  /** Fading words remembered just in time */
  rescuedCount: number;
  firstTryCorrect: number;
  retryCorrect: number;
  revealedCount: number;
  skippedCount: number;
  totalWrongAttempts: number;
  totalXPEarned: number;
  leechesSlain: number;
  /** The day after this session (set when it ends): streak, answers today vs the goal */
  day?: {
    streak: number;
    todayCount: number;
    dailyGoal: number;
    /** This session reached the daily goal for the first time today */
    goalReachedNow: boolean;
    /** The daily goal is reached (now or earlier today): the summary says the learner may stop */
    goalReached: boolean;
    /** Review cards still due after the session (null until counted) */
    dueLeft: number | null;
  };
}

/** What advancing needs to know about a recorded answer */
interface RecordedAnswer {
  /** Queue length once a forgotten card was put back */
  nextQueueLength: number;
  /** Answers recorded in this session, this one included */
  reviewCountAfter: number;
}

export interface FeedbackMessage {
  text: string;
  type: "error" | "success" | "info";
}

interface UseReviewSessionOptions {
  wordsToReview: Array<WordDetail | ReviewCard>;
  distractorPool?: WordDetail[];
  practiceMode: boolean;
  /** False while the session is kept mounted behind another tab: its keyboard shortcuts must not run */
  active?: boolean;
  /**
   * Focus session out of time: the session ends once the card on screen is answered (never in the middle of
   * one). Cards not reached stay due as they were.
   */
  stopAfterCurrent?: boolean;
}

/**
 * Review session engine: queue with in-session requeue of forgotten cards, per-card answer state,
 * adaptive exercise selection, grading (FSRS / practice), session stats, XP and keyboard shortcuts.
 */
export function useReviewSession({
  wordsToReview,
  distractorPool,
  practiceMode,
  active = true,
  stopAfterCurrent = false,
}: UseReviewSessionOptions) {
  // Read when a card is done (after awaits): the latest value, not the one of the render that started it
  const stopAfterCurrentRef = useRef(stopAfterCurrent);
  stopAfterCurrentRef.current = stopAfterCurrent;
  // Preferred mode persistence
  const [mode, setMode] = useState<StudyMode>(() => {
    // Simple mode: the app always picks the exercise (no mode selector on screen)
    if (isSimpleMode()) return "mixed";
    try {
      const saved = localStorage.getItem("myenglish_flashcard_mode");
      if (saved) return saved as StudyMode;
    } catch {}
    return "mixed";
  });

  const [fallbackMode, setFallbackMode] = useState<ExerciseType | null>(null);
  const [consecutiveCorrect, setConsecutiveCorrect] = useState(0);
  // The answer tones count right answers in a row per session
  useEffect(() => resetSoundSession(), []);

  // Session queue: words graded Again are re-inserted a few cards later for in-session relearning
  const [queue, setQueue] = useState<ReviewCard[]>(() =>
    wordsToReview.map((w) => ("direction" in w ? w : toCard(w, "recognition")))
  );
  // Latest queue for code running after an await (requeue position, session end)
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const requeueCountRef = useRef<Map<string, number>>(new Map());
  // New cards asked once more at the end of the session because their quiz came too soon after the intro
  const introRetryRef = useRef<Set<string>>(new Set());
  // Cards (word + direction) already recorded in FSRS this session: retries are practice only,
  // so one bad session can't drive difficulty to the maximum
  const scheduledThisSessionRef = useRef<Set<string>>(new Set());
  // Set as soon as a card is being graded or a correct typed answer is waiting to be graded
  const gradingLockRef = useRef(false);
  // Cards whose first answer this session was already recorded (retries don't count toward the daily goal)
  const answeredThisSessionRef = useRef<Set<string>>(new Set());
  // When each card's introduction (new word / leech relearn) was shown in this session
  const introducedAtRef = useRef<Map<string, number>>(new Map());
  // Cards introduced in this session: how many times each was recalled since. A word is only learned here
  // once it is recalled twice: a choice among four a few cards later, then the word typed after more cards
  const recallsAfterIntroRef = useRef<Map<string, number>>(new Map());
  // The learner typed a synonym of the target before finding it: the exact word needed a cue
  const synonymTriedRef = useRef(false);
  // Why the last answer did not move the schedule (shown as a hint in the UI)
  const [lastPracticeReason, setLastPracticeReason] = useState<PracticeReason | null>(null);
  // Praise for a word reaching long-term memory or remembered just before fading (shown a few seconds)
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const celebrationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const xpPopupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shakeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reviewCountRef = useRef(0);
  const consecutiveCorrectRef = useRef(0);
  const leechesSlainRef = useRef(0);
  useEffect(() => () => {
    if (celebrationTimerRef.current) clearTimeout(celebrationTimerRef.current);
    if (xpPopupTimerRef.current) clearTimeout(xpPopupTimerRef.current);
    if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
  }, []);
  // Was the daily goal already reached when the session started (answers given elsewhere, or a practice
  // session with nothing left due)? Then finishing it is no first time today, and no confetti.
  const goalAtStartRef = useRef<boolean | null>(null);
  if (goalAtStartRef.current === null) {
    const start = calculateStreakAndGoal([]);
    goalAtStartRef.current = start.todayCount >= start.dailyGoal || (!!practiceMode && start.todayCount > 0);
  }
  const answerLockedRef = useRef(false);
  // A finished answer (typed word, or an exercise such as multiple choice) waiting for the learner to
  // continue (Enter / "Tiếp tục"): the card stays on screen so the right answer can be read. It is recorded
  // when it is given (holdAnswer), with the response time of that moment; continuing only moves on.
  const [pendingAnswer, setPendingAnswer] = useState<{
    rating: Rating;
    exerciseType?: ExerciseType;
    attempts?: number;
    responseTimeMs: number;
  } | null>(null);
  const pendingRating = pendingAnswer?.rating ?? null;
  // Saving of the answer on screen, started when it was given (see holdAnswer)
  const pendingRecordRef = useRef<Promise<RecordedAnswer | null> | null>(null);
  const continuingRef = useRef(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [reviewCount, setReviewCount] = useState(0);
  const [sessionCompleted, setSessionCompleted] = useState(false);
  const [lastResult, setLastResult] = useState<FSRSResult | null>(null);
  const [intervalPreviews, setIntervalPreviews] = useState<IntervalPreviews>({
    [Rating.Again]: "1 phút",
    [Rating.Hard]: "1 ngày",
    [Rating.Good]: "3 ngày",
    [Rating.Easy]: "7 ngày",
  });

  // Cloze & Spelling Interactive State
  const [userInput, setUserInput] = useState("");
  const [hasCheckedAnswer, setHasCheckedAnswer] = useState(false);
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [wrongAttempts, setWrongAttempts] = useState(0);
  const [isShaking, setIsShaking] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<{
    text: string;
    type: "error" | "success" | "info";
  } | null>(null);
  const [isAdvancing, setIsAdvancing] = useState(false);

  // Session-wide Learning Evaluation Statistics
  const [sessionStats, setSessionStats] = useState<SessionStats>({
    masteredWords: [],
    rescuedCount: 0,
    firstTryCorrect: 0,
    retryCorrect: 0,
    revealedCount: 0,
    skippedCount: 0,
    totalWrongAttempts: 0,
    totalXPEarned: 0,
    leechesSlain: 0,
  });
  // Words already counted as "coming back soon" (skipped, revealed or missed): one word, one count
  const comingBackWordsRef = useRef<Set<string>>(new Set());
  const countComingBack = (wordId: string, field: "skippedCount" | "revealedCount") => {
    if (comingBackWordsRef.current.has(wordId)) return;
    comingBackWordsRef.current.add(wordId);
    setSessionStats((prev) => ({ ...prev, [field]: prev[field] + 1 }));
  };

  // Phase 1: Response Time Tracking
  const cardStartTime = useRef<number>(Date.now());
  const [lastXPReward, setLastXPReward] = useState<XPReward | null>(null);
  const [showXPPopup, setShowXPPopup] = useState(false);
  const [xpState, setXpState] = useState<XPState>(getXPState);

  const inputRef = useRef<HTMLInputElement>(null);

  // Only the main window runs this hook (the popup grades through FocusReviewModal): while a session is
  // in progress the reminder worker must not show the nudge/popup on top of it (see activeSession)
  useEffect(() => {
    setMainSessionActive(!sessionCompleted);
    return () => setMainSessionActive(false);
  }, [sessionCompleted]);

  // Kept mounted behind another tab: time spent away is not response time, and the input gets focus back
  const hiddenAtRef = useRef<number | null>(null);
  useEffect(() => {
    if (!active) {
      hiddenAtRef.current = Date.now();
      return;
    }
    if (hiddenAtRef.current != null) {
      cardStartTime.current += Date.now() - hiddenAtRef.current;
      hiddenAtRef.current = null;
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [active]);

  // Whole-collection totals for achievements (the session itself is only a slice)
  const collectionStats = useMemo(() => {
    const collection = distractorPool && distractorPool.length > 0 ? distractorPool : wordsToReview;
    const masteredByTopic = new Map<string, number>();
    // A word only marked "Đã biết" is not remembered until a real review confirms it (S2)
    const confirmed = collection.filter((w) => !isKnownOnly((w as Partial<ReviewCard>).srsRecognition ?? w.srs));
    for (const w of confirmed) {
      if (w.srs.state === 2 && (w.srs.stability ?? 0) >= 21) {
        const topic = (w.topic || "General Tech").toLowerCase();
        masteredByTopic.set(topic, (masteredByTopic.get(topic) ?? 0) + 1);
      }
    }
    return {
      totalWords: collection.length,
      rememberedWords: confirmed.filter((w) => (w.srs.state ?? 0) === 2).length,
      masteredWords: confirmed.filter((w) => (w.srs.state ?? 0) === 2 && (w.srs.stability ?? 0) >= 21).length,
      currentStreak: calculateStreakAndGoal(collection).currentStreak,
      topicMasterCount: Math.max(0, ...masteredByTopic.values()),
    };
  }, [distractorPool, wordsToReview]);
  const knownWordStrings = useMemo(
    () => (distractorPool ?? wordsToReview).map((w) => w.word),
    [distractorPool, wordsToReview]
  );
  const currentWord = queue[currentIndex];
  const currentKey = currentWord ? `${currentWord.id}:${currentWord.direction}` : "";

  // Introductions shown recently in any window (popup / earlier session): those words go straight to their quiz
  const [introsLoaded, setIntrosLoaded] = useState(false);
  const [aiReady, setAiReady] = useState(false);
  useEffect(() => {
    // Deck meanings: another deck word typed is not a typo, one with the same meaning is a synonym
    loadCatalogMeanings().catch(() => {});
    checkAiReady().then(setAiReady).catch(() => setAiReady(false));
    getRecentIntros()
      .then((m) => m.forEach((t, k) => introducedAtRef.current.set(k, t)))
      .catch(() => {})
      .finally(() => setIntrosLoaded(true));
  }, []);

  // A new word (or a leech to relearn) is first shown as an introduction card, never quizzed cold.
  // Practice sessions don't introduce: nothing they record touches the schedule.
  const isIntroCard =
    !!currentWord &&
    introsLoaded &&
    !practiceMode &&
    !introducedAtRef.current.has(currentKey) &&
    (needsIntro(currentWord) || needsRelearnIntro(currentWord));

  // Optional say-aloud practice on introduction cards: keyed by card so the state resets on the next word.
  const [sayPassedKey, setSayPassedKey] = useState<string | null>(null);
  // "Đã biết" being checked on this card (see startKnownCheck), or failed: then it is learned as a new word
  const [knownCheck, setKnownCheck] = useState<{ key: string; failed: boolean } | null>(null);
  const sayPassedRef = useRef<string | null>(null);
  const introSayPassed = sayPassedKey === currentKey;
  const markIntroSaid = () => {
    sayPassedRef.current = currentKey;
    setSayPassedKey(currentKey);
  };

  // Brand-new word: guess its meaning from a sentence before the introduction (practice, never graded)
  const [pretestResults, setPretestResults] = useState<Map<string, PretestResult>>(() => new Map());
  const pretest = useMemo(
    () =>
      isIntroCard && currentWord && shouldPretest(currentWord) && !pretestResults.has(currentKey)
        ? buildPretest(currentWord, distractorPool && distractorPool.length >= 4 ? distractorPool : wordsToReview)
        : null,
    // Rebuilt per card only, so the options don't reshuffle on every render
    [isIntroCard, currentKey, pretestResults]
  );
  const isPretestCard = !!pretest;
  const pretestResult = pretestResults.get(currentKey) ?? null;
  const handlePretestDone = (result: PretestResult) => {
    if (!currentWord) return;
    setPretestResults((prev) => new Map(prev).set(currentKey, result));
    recordPretest(currentWord, result, "flashcard");
  };

  /**
   * The exercise if it can be built for this card, else a same-direction exercise that always can.
   * Checked here (not only by the exercise's own onFallback) because a fallback requested while the card
   * is being set up is cleared by resetCardState, which left an empty card on screen.
   */
  const playableOrFallback = (type: ExerciseType, card: ReviewCard, preferWords: readonly WordDetail[] = []): ExerciseType => {
    const pool = distractorPool && distractorPool.length >= 4 ? distractorPool : (wordsToReview as WordDetail[]);
    const upcoming = new Set(queue.slice(currentIndex + 1).map((c) => c.id));
    if (type === "cloze" && !pickExample(card)) return "spelling";
    if (type === "reverse_cloze" && !pickExample(card)) return "multiple_choice";
    if (type === "context_match" && prepareContextMatch(card, pool, upcoming).length < 3) return "multiple_choice";
    if (type === "meaning_match" && prepareMeaningMatch(card, pool, upcoming, undefined, preferWords).length < 3) return "multiple_choice";
    return type;
  };

  // C1: each group of new words introduced in this session ends with a meaning match of the group's words
  const matchedBatchesRef = useRef<Set<number>>(new Set());
  const cardKeyOf = (c: ReviewCard) => `${c.id}:${c.direction}`;
  /** The group of new words this card's turn closes (see batchMeaningMatchGroup), or null */
  const batchMatchAt = (key: string, idx: number) =>
    batchMeaningMatchGroup(recallsAfterIntroRef.current, key, {
      matched: matchedBatchesRef.current,
      moreNewComing: queue
        .slice(idx + 1)
        .some((c) => !introducedAtRef.current.has(cardKeyOf(c)) && (needsIntro(c) || needsRelearnIntro(c))),
    });
  // The words of the group the current turn closes (the current one among them), or null
  const batchMatchWords = useMemo(() => {
    if (!currentWord || isIntroCard || fallbackMode || mode !== "mixed") return null;
    const group = batchMatchAt(currentKey, currentIndex);
    if (!group) return null;
    const byKey = new Map(queue.map((c) => [cardKeyOf(c), c] as const));
    return group.keys.map((k) => byKey.get(k)).filter((c): c is ReviewCard => !!c);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, currentWord, fallbackMode, isIntroCard, currentKey, currentIndex]);

  // Adaptive exercise type calculation
  const effectiveExerciseType: ExerciseType = useMemo(() => {
    if (isIntroCard) return knownCheck?.key === currentKey && !knownCheck.failed ? "multiple_choice" : "flip";
    if (fallbackMode) return fallbackMode;
    if (mode !== "mixed") return currentWord ? playableOrFallback(mode as ExerciseType, currentWord) : (mode as ExerciseType);
    if (!currentWord) return "flip";
    const recalls = recallsAfterIntroRef.current.get(currentKey);
    // The group's match takes the second recall of its last word; when too few words can be matched, the
    // usual letter tiles stay
    if (batchMatchWords && playableOrFallback("meaning_match", currentWord, batchMatchWords) === "meaning_match") {
      return "meaning_match";
    }
    if (recalls === 1) return "letter_tiles";
    // Quiz after the introduction: one new word in two is heard (listening), the others read (multiple choice).
    // By its place among the session's new words: a word just met has no review count to rotate on yet.
    if (recalls === 0 || (introducedAtRef.current.has(currentKey) && isNewCard(currentWord))) {
      const order = [...recallsAfterIntroRef.current.keys()].indexOf(currentKey);
      return (order >= 0 ? order : (currentWord.srs?.reps ?? 0)) % 2 === 1 ? "listening" : "multiple_choice";
    }
    const picked = selectExerciseType(currentWord);
    // Mature recall cards sometimes get output practice: recall the word and write a sentence with it,
    // graded by the AI (a few per day: each AI check takes seconds)
    if (
      aiReady &&
      picked === "spelling" &&
      currentWord.direction === "production" &&
      (currentWord.srs.stability ?? 0) >= MATURE_STABILITY_DAYS &&
      freeWritingUsedToday() < FREE_WRITING_PER_DAY &&
      // One mature review in three (deterministic, like selectExerciseType)
      (currentWord.srs.reps ?? 0) % 3 === 0
    ) {
      return "free_writing";
    }
    return playableOrFallback(picked, currentWord);
    // currentIndex: the second recall is the same card object under the same key, later in the queue
  }, [mode, currentWord, fallbackMode, isIntroCard, currentKey, currentIndex, knownCheck, aiReady, batchMatchWords]);

  /**
   * A new word's first quiz (a choice among four): the learner first recalls the meaning without the options,
   * then opens them. Recognising the right one among four is much easier than remembering it.
   */
  const recallFirst =
    !isIntroCard &&
    effectiveExerciseType === "multiple_choice" &&
    !!currentWord &&
    (recallsAfterIntroRef.current.get(currentKey) === 0 ||
      (introducedAtRef.current.has(currentKey) && isNewCard(currentWord)));

  /** The card is quizzed right after its introduction: the answer will be practice, graded on the end-of-batch consolidation pass */
  const introAt = currentKey ? introducedAtRef.current.get(currentKey) : undefined;
  const isConsolidationRetry =
    !!currentKey && !scheduledThisSessionRef.current.has(currentKey) && introRetryRef.current.has(currentKey);
  const introWaitMs =
    !!currentWord && !isIntroCard && introAt !== undefined && isNewCard(currentWord) && !isConsolidationRetry
      ? INTRO_MIN_GAP_MS - (Date.now() - introAt)
      : 0;
  const quizRightAfterIntro = introWaitMs > 0;
  // The note goes away once the gap has passed while the card is on screen: the answer is then graded
  const [, setIntroGapPassed] = useState(0);
  useEffect(() => {
    if (introWaitMs <= 0) return;
    const timer = setTimeout(() => setIntroGapPassed((n) => n + 1), introWaitMs + 50);
    return () => clearTimeout(timer);
  }, [currentKey, currentIndex, introWaitMs > 0]);

  /** Whether the current exercise can update this card's schedule (shown before answering) */
  const exerciseCountsForSchedule = !!currentWord && !practiceMode && isValidEvidence(effectiveExerciseType, currentWord.direction);
  /**
   * The answer on screen will not move the schedule (as recordAnswer decides): "gặp lại sau 3 ngày" would be untrue.
   * Practice session, an exercise that does not test this card, a quiz minutes after the introduction, a card graded
   * earlier in this session, or a recognition card's typed second recall.
   */
  // Read when the card shows: answering changes both refs (the card graded, one more recall)
  const practiceByCard = useMemo(
    () =>
      scheduledThisSessionRef.current.has(currentKey) ||
      (recallsAfterIntroRef.current.get(currentKey) === 1 && currentWord?.direction === "recognition" && !isConsolidationRetry),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentIndex, currentKey, isConsolidationRetry]
  );
  const answerIsPractice = practiceMode || !exerciseCountsForSchedule || quizRightAfterIntro || practiceByCard;

  // "Xem đáp án" pressed on a typed exercise: the word was not recalled
  const revealedWithoutRecall = effectiveExerciseType !== "flip" && hasCheckedAnswer && !isCorrect;

  const handleModeChange = (newMode: StudyMode) => {
    setMode(newMode);
    try {
      localStorage.setItem("myenglish_flashcard_mode", newMode);
    } catch {}
    resetCardState();
  };

  const resetCardState = () => {
    if (xpPopupTimerRef.current) {
      clearTimeout(xpPopupTimerRef.current);
      xpPopupTimerRef.current = null;
    }
    if (shakeTimerRef.current) {
      clearTimeout(shakeTimerRef.current);
      shakeTimerRef.current = null;
    }
    setIsFlipped(false);
    setUserInput("");
    setHasCheckedAnswer(false);
    setIsCorrect(null);
    setShowHint(false);
    setWrongAttempts(0);
    setIsShaking(false);
    setFeedbackMessage(null);
    setIsAdvancing(false);
    setLastXPReward(null);
    setShowXPPopup(false);
    setFallbackMode(null);
    gradingLockRef.current = false;
    answerLockedRef.current = false;
    setPendingAnswer(null);
    pendingRecordRef.current = null;
    continuingRef.current = false;
    synonymTriedRef.current = false;
    cardStartTime.current = Date.now(); // Reset response timer
    setTimeout(() => {
      inputRef.current?.focus();
    }, 100);
  };

  useEffect(() => {
    resetCardState();
    if (currentWord) {
      setIntervalPreviews(getNextIntervalPreviews(currentWord.srs));
    }
  }, [currentIndex, currentWord]);

  // Introduction cards show the answer side and read the word aloud. Recall exercises never play the
  // word before the answer: hearing it would turn recall into dictation.
  // A brand-new word's guess (pretest) comes first: the word is read when the introduction itself shows, so the
  // microphone that follows it (SayAloudPrompt) has something to repeat.
  useEffect(() => {
    if (isIntroCard && currentWord) {
      setIsFlipped(true);
      if (isPretestCard) return;
      const t = setTimeout(() => handleSpeak(currentWord.word), AUTO_SPEAK_DELAY_MS);
      return () => clearTimeout(t);
    }
  }, [currentIndex, isIntroCard, isPretestCard]);

  /** The introduction was read: log it and bring the card back for its first quiz a few cards later */
  const handleIntroDone = () => {
    if (!currentWord || gradingLockRef.current) return;
    gradingLockRef.current = true;
    if (sayPassedRef.current !== currentKey) {
      logLearningEvent("say_aloud", { wordId: currentWord.id, meta: { ok: false, surface: "intro", how: "skip" } });
    }
    introducedAtRef.current.set(currentKey, Date.now());
    recallsAfterIntroRef.current.set(currentKey, 0);
    currentWord.srs = {
      ...currentWord.srs,
      last_review: currentWord.srs.last_review ?? new Date().toISOString(),
    };
    recordIntro(currentWord).catch(() => {});
    // Focus session out of time: the introduction was the last card (its quiz comes in a later session)
    if (stopAfterCurrentRef.current) {
      endSession(reviewCountRef.current);
      return;
    }
    const insertAt = requeuePosition(queue.length, currentIndex, INTRO_GAP);
    setQueue((prev) => [...prev.slice(0, insertAt), currentWord, ...prev.slice(insertAt)]);
    setCurrentIndex((prev) => prev + 1);
  };

  /** "Đã biết": only for a brand-new word, never for a word being relearned */
  const canMarkKnown =
    isIntroCard && !!currentWord && currentWord.direction === "recognition" && (currentWord.srs.reps ?? 0) === 0;

  /**
   * "Đã biết" is checked first: a word that only looks familiar (a cognate, a half-known meaning) would otherwise
   * leave the deck for weeks. The meaning is recalled, then picked among four; right at once, the word is marked
   * known; otherwise it is learned as a new word. The check is never recorded.
   */
  const checkingKnown = isIntroCard && knownCheck?.key === currentKey && !knownCheck.failed;
  const knownCheckFailed = isIntroCard && knownCheck?.key === currentKey && knownCheck.failed;
  const startKnownCheck = () => {
    if (!canMarkKnown || gradingLockRef.current) return;
    setKnownCheck({ key: currentKey, failed: false });
  };
  const finishKnownCheck = (knewIt: boolean) => {
    if (knownCheck?.key !== currentKey) return;
    if (knewIt) {
      setKnownCheck(null);
      void handleIntroKnown();
    } else {
      setKnownCheck({ key: currentKey, failed: true });
      if (currentWord) handleSpeak(currentWord.word);
    }
  };

  /**
   * The learner already knows this new word: it is scheduled as Easy without a quiz (outside the daily
   * budget) and the next waiting word takes its place in the session.
   */
  const handleIntroKnown = async () => {
    if (!currentWord || !canMarkKnown || gradingLockRef.current || sessionCompleted || sessionEndedRef.current) return;
    gradingLockRef.current = true;
    const word = currentWord;
    introducedAtRef.current.set(currentKey, Date.now());
    const marked = await markWordKnown(word.id).catch((err) => {
      console.warn("Failed to mark word as known:", err);
      return false;
    });
    if (!marked) console.warn("Word was not marked as known:", word.id);
    const replacement = await nextWaitingWord(queueRef.current.map((c) => c.id)).catch((err) => {
      console.warn("Failed to find a replacement for a known word:", err);
      return null;
    });
    if (sessionEndedRef.current) {
      gradingLockRef.current = false;
      return;
    }
    const rest = queueRef.current.filter((c, i) => i <= currentIndex || c.id !== word.id);
    const nextQueue = replacement ? [...rest, toCard(replacement, "recognition")] : rest;
    queueRef.current = nextQueue;
    setQueue((prev) => {
      const kept = prev.filter((c, i) => i <= currentIndex || c.id !== word.id);
      return replacement ? [...kept, toCard(replacement, "recognition")] : kept;
    });
    // Nothing left after this card: end the session the way the last answer does (advance), instead of
    // moving past the end of the queue with no summary
    resetCardState();
    advance({ nextQueueLength: nextQueue.length, reviewCountAfter: reviewCountRef.current });
  };

  // Exercises report their own attempts; the FSRS grade is derived centrally.
  // An exercise reporting Hard with 0 wrong attempts means a hint was used.
  const gradeExercise = (exerciseType: ExerciseType, attempts: number, exerciseRating: Rating): Rating => {
    if (exerciseRating === Rating.Again) return Rating.Again;
    return deriveRating({
      exerciseType,
      wrongAttempts: attempts,
      usedHint: attempts === 0 && exerciseRating === Rating.Hard,
      responseTimeMs: Date.now() - cardStartTime.current,
      srs: currentWord?.srs,
    });
  };

  /**
   * Record one answer: FSRS or practice (see schedulingDecision), stats, XP, celebrations and the in-session
   * requeue of a forgotten card. Does not move to the next card. Null when it could not be saved.
   */
  const recordAnswer = async (
    requestedRating: Rating,
    overrideExerciseType?: ExerciseType,
    attempts?: number,
    answeredInMs?: number
  ): Promise<RecordedAnswer | null> => {
    if (!currentWord) return null;

    // The answer is recorded on this card's own schedule; recognition is capped at Good
    const rating =
      currentWord.direction === "recognition" && requestedRating === Rating.Easy ? Rating.Good : requestedRating;

    const activeExType = overrideExerciseType || effectiveExerciseType;
    const responseTimeMs = answeredInMs ?? Date.now() - cardStartTime.current;
    const wordIsLeech = isLeech(currentWord.srs);
    const attemptCount = attempts ?? wrongAttempts;
    const isFirstTry = attemptCount === 0 && !showHint;
    const cardKey = `${currentWord.id}:${currentWord.direction}`;
    const isRequeuedCard =
      (requeueCountRef.current.get(currentWord.id) ?? 0) > 0 ||
      introRetryRef.current.has(cardKey) ||
      (recallsAfterIntroRef.current.get(cardKey) ?? 0) > 0;

    // Only the first answer to a due card, through an exercise that tests this card's direction,
    // moves its schedule. Retries after Again, practice sessions and mismatched exercises are practice.
    // On the consolidation retry at the end of a new-word batch (`introRetryRef`), all sibling cards have
    // interleaved since intro + 1st recall, so graduate it to FSRS even if solved within <60s (#33).
    const consolidationPass = !scheduledThisSessionRef.current.has(cardKey) && introRetryRef.current.has(cardKey);
    const recallsAfterIntro = recallsAfterIntroRef.current.get(cardKey);
    const decided = schedulingDecision({
      card: currentWord,
      exerciseType: activeExType,
      practiceMode,
      alreadyGraded: scheduledThisSessionRef.current.has(cardKey),
      introducedAt: consolidationPass ? null : introducedAtRef.current.get(cardKey) ?? null,
    });
    // The typed second recall of a word met minutes ago is practice on a recognition card: typing a word is much
    // harder than knowing its meaning, and one misspelt letter as its very first grade would mark it hard for good.
    // Not graded yet, the card is postponed (below): its first grade is a recognition quiz in a later review.
    const decision =
      !consolidationPass && recallsAfterIntro === 1 && currentWord.direction === "recognition" && decided.scheduled
        ? { scheduled: false, reason: "intro_too_recent" as const }
        : decided;

    const firstAnswer = !answeredThisSessionRef.current.has(cardKey);
    answeredThisSessionRef.current.add(cardKey);
    // Introduced in this session and recalled for the first time: asked again, harder, some cards later (that
    // answer is graded when this one came too soon after the introduction). Not when too few cards are left to
    // space it: asked right away it would only repeat what is still in mind; the card waits for a later review.
    const firstRecall = recallsAfterIntro === 0 && rating !== Rating.Again;
    const secondRecall = firstRecall && queueRef.current.length - currentIndex - 1 >= MIN_SECOND_RECALL_GAP;
    // Quizzed seconds after its introduction (practice): asked once more at the end of the session, a minute
    // or more later, so a session of only new words still grades them. Pointless as the last card.
    const retryIntro =
      recallsAfterIntro === undefined &&
      decision.reason === "intro_too_recent" &&
      rating !== Rating.Again &&
      !introRetryRef.current.has(cardKey) &&
      currentIndex < queueRef.current.length - 1;
    // The tone plays now, still inside the answer's key press or click (see playSound)
    playAnswerSound(rating > Rating.Again);
    let recorded: Awaited<ReturnType<typeof recordCardAnswer>>;
    try {
      recorded = await recordCardAnswer({
        card: currentWord,
        exerciseType: activeExType,
        rating,
        wrongAttempts: attemptCount,
        responseTimeMs,
        scheduled: decision.scheduled,
        countsForDailyGoal: firstAnswer,
      });
    } catch (err) {
      console.error("Failed to record review:", err);
      // Nothing was saved: a retry is still this card's first answer
      if (firstAnswer) answeredThisSessionRef.current.delete(cardKey);
      return null;
    }

    const nextReviewCount = reviewCountRef.current + 1;
    reviewCountRef.current = nextReviewCount;
    const nextConsecutive = rating === Rating.Again ? 0 : consecutiveCorrectRef.current + 1;
    consecutiveCorrectRef.current = nextConsecutive;

    try {
      // Track statistics (only the first time a word is shown in this session)
      if (!isRequeuedCard) {
        if (rating === Rating.Again) {
          countComingBack(currentWord.id, "revealedCount");
        } else if (isFirstTry && rating !== Rating.Hard) {
          setSessionStats((prev) => ({ ...prev, firstTryCorrect: prev.firstTryCorrect + 1 }));
        } else {
          setSessionStats((prev) => ({ ...prev, retryCorrect: prev.retryCorrect + 1 }));
        }
      }
      setConsecutiveCorrect(nextConsecutive);

      // Still studying: keeps reminders away (the flag goes stale without answers)
      setMainSessionActive(true);
      const result: FSRSResult | null = recorded.result;
      // The recorder may downgrade a scheduled answer to practice (card graded since the queue was built)
      const scheduled = recorded.scheduled;
      if (decision.scheduled) scheduledThisSessionRef.current.add(cardKey);
      if (decision.reason === "intro_too_recent" && !retryIntro && !secondRecall) {
        // Asked seconds after its introduction and not asked again here: its first graded quiz waits
        postponeNewCard(currentWord.id, currentWord.direction).catch(() => {});
      }
      setLastPracticeReason(scheduled ? null : recorded.practiceReason ?? decision.reason ?? null);
      const praise = celebrationFor({ ...recorded, direction: currentWord.direction, word: currentWord.word });
      if (praise) {
        setCelebration(praise);
        if (celebrationTimerRef.current) clearTimeout(celebrationTimerRef.current);
        celebrationTimerRef.current = setTimeout(() => setCelebration(null), praise.kind === "mastered" ? 6000 : 3500);
      }
      if (recorded.mastered || recorded.rescued) {
        setSessionStats((prev) => ({
          ...prev,
          masteredWords: recorded.mastered ? [...prev.masteredWords, currentWord.word] : prev.masteredWords,
          rescuedCount: prev.rescuedCount + (recorded.rescued ? 1 : 0),
        }));
      }
      if (result) setLastResult(result);
      setReviewCount(nextReviewCount);

      const xpReward = recorded.xp;
      const leechSlainDelta = xpReward.totalXP > 0 && wordIsLeech && scheduled && rating >= Rating.Good ? 1 : 0;
      const nextLeechesSlain = leechesSlainRef.current + leechSlainDelta;
      leechesSlainRef.current = nextLeechesSlain;
      if (xpReward.totalXP > 0) {
        setLastXPReward(xpReward);
        setShowXPPopup(true);
        if (xpPopupTimerRef.current) clearTimeout(xpPopupTimerRef.current);
        xpPopupTimerRef.current = setTimeout(() => setShowXPPopup(false), 1500);
        setSessionStats((prev) => ({
          ...prev,
          totalXPEarned: prev.totalXPEarned + xpReward.totalXP,
          leechesSlain: nextLeechesSlain,
        }));
      }
      setXpState(getXPState());

      // Check gamification achievements (scheduled answers only)
      if (scheduled) {
        if (rating >= Rating.Good && attemptCount === 0) recordFirstTryCorrect();
        checkAndUnlockAchievements({
          ...collectionStats,
          consecutiveCorrect: rating >= Rating.Good ? nextConsecutive : 0,
          sessionReviewCount: nextReviewCount,
          leechesSlain: nextLeechesSlain,
          responseTimeMs,
          isCorrect: rating >= Rating.Good,
        });
      }
    } catch (err) {
      // Saved already: a display error must not record the answer a second time
      console.warn("Review recorded, session update failed:", err);
    }

    // In-session relearning: show a forgotten word again a few cards later (max 2 times, practice only)
    let nextQueueLength = queueRef.current.length;
    const requeued = requeueCountRef.current.get(currentWord.id) ?? 0;
    if (rating === Rating.Again && requeued < MAX_REQUEUES_PER_WORD) {
      requeueCountRef.current.set(currentWord.id, requeued + 1);
      const result = recorded.result;
      const updatedWord: ReviewCard =
        result && result.direction === currentWord.direction ? cardWithResult(currentWord, result) : currentWord;
      const index = currentIndex;
      setQueue((prev) => {
        const insertAt = requeuePosition(prev.length, index, REQUEUE_GAP);
        return [...prev.slice(0, insertAt), updatedWord, ...prev.slice(insertAt)];
      });
      nextQueueLength += 1;
    } else if (secondRecall) {
      // With the schedule this answer gave it (interval previews, "new card" checks)
      const result = recorded.result;
      const card: ReviewCard =
        result && result.direction === currentWord.direction ? cardWithResult(currentWord, result) : currentWord;
      const index = currentIndex;
      setQueue((prev) => {
        const insertAt = requeuePosition(prev.length, index, SECOND_RECALL_GAP);
        return [...prev.slice(0, insertAt), card, ...prev.slice(insertAt)];
      });
      nextQueueLength += 1;
    } else if (retryIntro) {
      introRetryRef.current.add(cardKey);
      const card = currentWord;
      setQueue((prev) => [...prev, card]);
      nextQueueLength += 1;
    }
    // A group's match is offered once: failed, the word goes back to its usual second recall
    if (activeExType === "meaning_match" && recallsAfterIntro === 1) {
      const group = batchMatchAt(cardKey, currentIndex);
      if (group) matchedBatchesRef.current.add(group.index);
    }
    if (recallsAfterIntro !== undefined && rating !== Rating.Again) recallsAfterIntroRef.current.set(cardKey, recallsAfterIntro + 1);
    return { nextQueueLength, reviewCountAfter: nextReviewCount };
  };

  /**
   * End of the session: the streak and today's answers go to the summary right away; confetti only when this
   * session reached the daily goal for the first time today (by the number of answers, or by leaving nothing
   * due, which needs a fresh count of what is left).
   */
  const finishDay = () => {
    const today = getLocalDateString();
    const now = calculateStreakAndGoal([]);
    const dayOf = (s: typeof now, goalReachedNow: boolean, dueLeft: number | null) => ({
      streak: s.currentStreak,
      todayCount: s.todayCount,
      dailyGoal: s.dailyGoal,
      goalReachedNow,
      goalReached: s.goalReached,
      dueLeft,
    });
    setSessionStats((prev) => ({ ...prev, day: dayOf(now, false, null) }));
    const reachedAtStart = goalAtStartRef.current ?? false;
    countTodayWork()
      .catch(() => null)
      .then((work) => {
        const after = calculateStreakAndGoal([], work?.total ?? null);
        const celebrate = shouldCelebrateDailyGoal({
          reachedAtStart,
          reachedNow: after.goalReached,
          celebratedOn: readGoalCelebratedDay(),
          today,
        });
        if (after.goalReached) markGoalCelebrated(today);
        setSessionStats((prev) => ({ ...prev, day: dayOf(after, celebrate, work?.reviews ?? null) }));
        if (celebrate) triggerConfetti(3000);
      });
  };

  /** The summary: the day's goal and streak, achievements, the session log. Once per session. */
  const sessionEndedRef = useRef(false);
  const endSession = (cards: number) => {
    if (sessionEndedRef.current) return;
    sessionEndedRef.current = true;
    if (cards > 0) playSound("complete");
    finishDay();
    setSessionCompleted(true);
    checkAndUnlockAchievements({ ...collectionStats, sessionCompleted: true });
    logLearningEvent("session_completed", { meta: { cards, practice: practiceMode } });
  };

  /** Next card, or the end of the session (no card left, or a focus session out of time) */
  const advance = (recorded: RecordedAnswer) => {
    if (currentIndex + 1 < recorded.nextQueueLength && !stopAfterCurrentRef.current) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      endSession(recorded.reviewCountAfter);
    }
  };

  /**
   * End now ("Xong" in a focus session). An answer still on screen was recorded when it was given (holdAnswer),
   * so nothing is lost.
   */
  const finishNow = async () => {
    const recorded = pendingRecordRef.current ? await pendingRecordRef.current.catch(() => null) : null;
    endSession(recorded ? recorded.reviewCountAfter : reviewCountRef.current);
  };

  /** Record an answer and go to the next card right away (flip grades, skip, free writing) */
  const handleGrade = async (
    requestedRating: Rating,
    overrideExerciseType?: ExerciseType,
    attempts?: number,
    answeredInMs?: number
  ) => {
    // A ref, not state: a second grade queued from a stale render (double Enter, Skip + timer)
    // must not record the card twice or skip the next card
    if (!currentWord || gradingLockRef.current) return;
    gradingLockRef.current = true;
    setIsAdvancing(true);
    const recorded = await recordAnswer(requestedRating, overrideExerciseType, attempts, answeredInMs);
    if (!recorded) {
      gradingLockRef.current = false;
      setIsAdvancing(false);
      return;
    }
    advance(recorded);
  };

  /**
   * A finished answer that stays on screen until the learner continues: it is recorded now (M18), so it is
   * never lost when the learner leaves before "Tiếp tục", and continuing only moves to the next card.
   */
  const holdAnswer = (answer: NonNullable<typeof pendingAnswer>) => {
    gradingLockRef.current = true; // no second grade (Skip, hotkeys, a late exercise callback) for this card
    setPendingAnswer(answer);
    pendingRecordRef.current = recordAnswer(answer.rating, answer.exerciseType, answer.attempts, answer.responseTimeMs);
  };

  // Submit Answer in Cloze or Spelling mode
  const handleCheckAnswer = () => {
    if (!currentWord || hasCheckedAnswer || isAdvancing || answerLockedRef.current) return;
    if (!userInput.trim()) {
      setIsShaking(true);
      if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
      shakeTimerRef.current = setTimeout(() => setIsShaking(false), 350);
      setFeedbackMessage({
        text: "Hãy gõ từ rồi mới kiểm tra nhé.",
        type: "info",
      });
      inputRef.current?.focus();
      return;
    }

    const clozeSentence = effectiveExerciseType === "cloze" ? pickExample(currentWord)?.sentence_en : undefined;
    // The form the blank needs ("deployed"); any correct form of the word counts as recalled
    const expectedForm = formInSentence(clozeSentence, currentWord.word) ?? currentWord.word;
    const matchOf = (text: string) => matchTypedAnswer(text, currentWord.word, clozeSentence, knownWordStrings);

    // Typed with a Vietnamese keyboard (Telex turns "how" into "hơ"): read it as the keys that were pressed. Text
    // that still does not fit is no memory failure either: the learner is asked to switch the keyboard
    let answer = userInput;
    if (hasVietnameseLetters(userInput)) {
      const meant = undoTelex(userInput.trim());
      const best = meant.find((t) => matchOf(t) === "exact") ?? meant.find((t) => matchOf(t) !== "wrong");
      if (!best) {
        setFeedbackMessage({
          text: "Có vẻ bạn đang gõ bằng bộ gõ tiếng Việt (Telex). Chuyển bàn phím sang tiếng Anh rồi gõ lại nhé.",
          type: "info",
        });
        setUserInput("");
        setTimeout(() => inputRef.current?.focus(), 50);
        return;
      }
      answer = best;
    }
    const match = matchOf(answer);
    const matched = match !== "wrong";

    // A synonym of the target is not a memory failure: the meaning was recalled, the exact word was not.
    // Not counted as a wrong attempt, but the final grade becomes Hard. Another deck word sharing a meaning
    // with the target ("him" for "he", "telephone" for "phone") is handled the same way (M8).
    const typed = answer.trim().toLowerCase();
    const listedSynonym = parseTerms(currentWord.synonyms).some((t) => t.word.trim().toLowerCase() === typed);
    if (!matched && (listedSynonym || isCatalogSynonym(typed, currentWord))) {
      synonymTriedRef.current = true;
      setFeedbackMessage({
        text: listedSynonym
          ? `"${answer.trim()}" là từ đồng nghĩa — đúng nghĩa nhưng cần một từ khác. Thử lại!`
          : `"${answer.trim()}" cùng nghĩa với từ cần tìm — đúng nghĩa nhưng cần một từ khác. Thử lại!`,
        type: "info",
      });
      setUserInput("");
      setTimeout(() => inputRef.current?.focus(), 50);
      return;
    }

    if (matched) {
      // ---------------- CORRECT ----------------
      // Lock the card right away: Enter / Skip / Show answer during the short delay are ignored
      answerLockedRef.current = true;
      setIsCorrect(true);
      const typedForm = answer.trim().toLowerCase();
      setFeedbackMessage({
        text:
          clozeSentence && typedForm !== expectedForm.toLowerCase()
            ? `Đúng từ rồi! Trong câu này dùng dạng "${expectedForm}". Bấm Tiếp tục.`
            : wrongAttempts > 0
              ? "Đúng rồi! Lần đầu chưa nhớ ra nên từ này sẽ quay lại để ôn thêm. Bấm Tiếp tục."
              : "Chính xác! 🎉 Đọc lại đáp án rồi bấm Tiếp tục.",
        type: "success",
      });
      handleSpeak(currentWord.word);

      // FSRS grade: any wrong attempt = Again, hint / typo = Hard, otherwise Good
      const rating = deriveRating({
        exerciseType: effectiveExerciseType,
        wrongAttempts,
        usedHint: showHint,
        nearMiss: match === "near",
        confusedWithSynonym: synonymTriedRef.current,
        responseTimeMs: Date.now() - cardStartTime.current,
        srs: currentWord.srs,
      });
      if (match === "near") {
        setFeedbackMessage({
          text: `Gần đúng! Từ chính xác là "${expectedForm}" (tính là Khó). Bấm Tiếp tục.`,
          type: "info",
        });
      }

      // No auto-advance: the learner reads the answer and continues when ready (recorded now)
      holdAnswer({
        rating,
        exerciseType: effectiveExerciseType,
        attempts: wrongAttempts,
        responseTimeMs: Date.now() - cardStartTime.current,
      });
    } else {
      // ---------------- INCORRECT ----------------
      const newAttempts = wrongAttempts + 1;
      setWrongAttempts(newAttempts);
      setIsCorrect(false);
      playWrongTry();
      setIsShaking(true);
      if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
      shakeTimerRef.current = setTimeout(() => setIsShaking(false), 350);

      setSessionStats((prev) => ({
        ...prev,
        totalWrongAttempts: prev.totalWrongAttempts + 1,
      }));

      if (newAttempts >= 2) {
        setShowHint(true);
        setFeedbackMessage({
          text: "Chưa đúng. Xem gợi ý rồi thử lại, hoặc xem đáp án: từ này sẽ quay lại sớm để bạn ôn.",
          type: "error",
        });
      } else {
        const right = firstMismatchIndex(answer, expectedForm);
        setFeedbackMessage({
          text:
            right > 0
              ? `Gần rồi: đúng ${right} chữ cái đầu, xem lại từ chữ thứ ${right + 1} nhé.`
              : "Chưa đúng, thử lại nhé!",
          type: "error",
        });
      }

      // Keep focus on input for immediate re-typing
      setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 50);
    }
  };

  /** Go to the next card once the finished answer is saved (it was recorded when it was given) */
  const confirmCorrectAnswer = async () => {
    if (!pendingAnswer || continuingRef.current) return;
    continuingRef.current = true;
    setIsAdvancing(true);
    let recorded = await (pendingRecordRef.current ?? Promise.resolve(null));
    // Saving failed when the answer was given: try once more
    if (!recorded) {
      recorded = await recordAnswer(pendingAnswer.rating, pendingAnswer.exerciseType, pendingAnswer.attempts, pendingAnswer.responseTimeMs);
      pendingRecordRef.current = recorded ? Promise.resolve(recorded) : null;
    }
    continuingRef.current = false;
    if (!recorded) {
      setIsAdvancing(false);
      return;
    }
    advance(recorded);
  };

  /**
   * An exercise was answered (multiple choice, letter tiles, matching…): keep it on screen with the right
   * answer until the learner continues, instead of jumping to the next card.
   */
  const holdExerciseAnswer = (rating: Rating, exerciseType: ExerciseType, attempts: number) => {
    if (!currentWord || gradingLockRef.current || pendingAnswer) return;
    // Recognition is capped at Good (as when it is recorded), so the "see it again in…" preview is right
    const shown = currentWord.direction === "recognition" && rating === Rating.Easy ? Rating.Good : rating;
    holdAnswer({ rating: shown, exerciseType, attempts, responseTimeMs: Date.now() - cardStartTime.current });
  };

  /**
   * "Không nhớ": recorded as forgotten (Again, not counted again as revealed), and the answer stays on screen until the
   * learner continues: giving up must still show the word, or it comes back a few cards later just as unknown.
   * A typed exercise shows its answer; the others turn into the card's answer side.
   */
  const handleSkip = () => {
    if (!currentWord || isAdvancing || answerLockedRef.current || gradingLockRef.current) return;
    countComingBack(currentWord.id, "skippedCount");
    const exerciseType = effectiveExerciseType;
    if (exerciseType === "cloze" || exerciseType === "spelling") {
      setHasCheckedAnswer(true);
      setIsCorrect(false);
    } else if (exerciseType !== "flip") {
      setFallbackMode("flip");
    }
    setIsFlipped(true);
    handleSpeak(currentWord.word);
    holdAnswer({
      rating: Rating.Again,
      exerciseType,
      attempts: wrongAttempts,
      responseTimeMs: Date.now() - cardStartTime.current,
    });
  };

  // User explicitly asks to see result and detailed grammar/example
  const handleShowAnswer = () => {
    if (!currentWord || isAdvancing || answerLockedRef.current) return;
    setHasCheckedAnswer(true);
    setIsFlipped(true);
    setIsCorrect(false);
    countComingBack(currentWord.id, "revealedCount");
    handleSpeak(currentWord.word);
  };

  // Keyboard navigation & Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Hidden behind another tab, paused for an open dialog (e.g. SoundIntro modal): the keys stay there
      if (!active || sessionCompleted || isAdvancing) return;
      if (document.querySelector('[aria-modal="true"]')) return;

      // Answer waiting (any exercise): Enter (or Space outside buttons/inputs) moves to the next card
      if (pendingAnswer) {
        const onInteractiveButton = e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement;
        if (e.key === "Enter" || (e.key === " " && !onInteractiveButton)) {
          e.preventDefault();
          confirmCorrectAnswer();
        }
        return;
      }

      const isInteractiveExercise = [
        "multiple_choice",
        "sentence_builder",
        "context_match",
        "meaning_match",
        "listening",
        "reverse_cloze",
        "free_writing",
        "letter_tiles",
      ].includes(effectiveExerciseType);

      if (isInteractiveExercise) return;

      // Guessing the meaning: the pretest card handles its own keys
      if (isPretestCard) return;

      // Introduction card: Enter / Space continues
      if (isIntroCard) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleIntroDone();
        }
        return;
      }

      const isTyping =
        e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;

      // In Cloze or Spelling mode, if typing into input, Enter submits answer
      if (isTyping) {
        if (e.key === "Enter" && !hasCheckedAnswer) {
          e.preventDefault();
          handleCheckAnswer();
        }
        return;
      }

      // Flip card with Space if in flip mode
      if (effectiveExerciseType === "flip" && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        setIsFlipped((prev) => !prev);
      } else if (isFlipped || hasCheckedAnswer) {
        // Grading hotkeys: 1 (Again), 2 (Hard), 3 (Good), 4 (Easy), Enter (Advance with Again).
        // After revealing the answer only Again is allowed; Easy only on recall cards.
        if (e.key === "1" || e.key === "Enter") handleGrade(Rating.Again);
        else if (!revealedWithoutRecall) {
          if (e.key === "2") handleGrade(Rating.Hard);
          else if (e.key === "3") handleGrade(Rating.Good);
          else if (e.key === "4" && currentWord?.direction === "production") handleGrade(Rating.Easy);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    active,
    isFlipped,
    currentIndex,
    sessionCompleted,
    currentWord,
    effectiveExerciseType,
    hasCheckedAnswer,
    userInput,
    isAdvancing,
    wrongAttempts,
    showHint,
    pendingAnswer,
    isIntroCard,
    isPretestCard,
  ]);

  return {
    revealedWithoutRecall,
    pendingRating,
    confirmCorrectAnswer,
    holdExerciseAnswer,
    mode,
    handleModeChange,
    setFallbackMode,
    queue,
    currentIndex,
    currentWord,
    effectiveExerciseType,
    batchMatchWords,
    isIntroCard,
    handleIntroDone,
    introSayPassed,
    markIntroSaid,
    canMarkKnown,
    handleIntroKnown,
    checkingKnown,
    knownCheckFailed,
    startKnownCheck,
    finishKnownCheck,
    pretest,
    isPretestCard,
    pretestResult,
    handlePretestDone,
    exerciseCountsForSchedule,
    quizRightAfterIntro,
    recallFirst,
    answerIsPractice,
    lastPracticeReason,
    celebration,
    consecutiveCorrect,
    isFlipped,
    setIsFlipped,
    reviewCount,
    sessionCompleted,
    lastResult,
    intervalPreviews,
    userInput,
    setUserInput,
    hasCheckedAnswer,
    isCorrect,
    showHint,
    setShowHint,
    wrongAttempts,
    isShaking,
    feedbackMessage,
    setFeedbackMessage,
    isAdvancing,
    sessionStats,
    lastXPReward,
    showXPPopup,
    xpState,
    inputRef,
    gradeExercise,
    handleGrade,
    handleCheckAnswer,
    handleSkip,
    handleShowAnswer,
    finishNow,
  };
}
