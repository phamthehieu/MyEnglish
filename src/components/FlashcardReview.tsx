import { Rating } from "@/services/srs";
import { useEffect, useLayoutEffect, useMemo, useState, useRef } from "react";
import { EASE, MOTION, prefersReducedMotion } from "@/lib/motion";
import { parseTerms, type WordDetail, type ReviewCard } from "@/types/database";
import LetterTilesExercise, { type LetterTilesAction } from "./exercises/LetterTilesExercise";
import MultipleChoiceExercise from "./exercises/MultipleChoiceExercise";
import SentenceBuilderExercise from "./exercises/SentenceBuilderExercise";
import ContextMatchExercise from "./exercises/ContextMatchExercise";
import MeaningMatchExercise from "./exercises/MeaningMatchExercise";
import ListeningDictationExercise from "./exercises/ListeningDictationExercise";
import ReverseClozeExercise from "./exercises/ReverseClozeExercise";
import FreeWritingExercise from "./exercises/FreeWritingExercise";
import { getUserOverrideLevel } from "@/services/userProficiency";
import { useReviewSession } from "@/hooks/useReviewSession";
import { useStandingStore } from "@/stores/standingStore";
import { formInSentence, MEANING_MATCH_PAIRS, NEW_WORDS_BATCH_SIZE, pickExample, wordFormsPattern } from "@/services/smartReview";
import { handleSpeak } from "./review/speech";
import SayAloudPrompt from "./review/SayAloudPrompt";
import SessionSummary from "./review/SessionSummary";
import ReviewTopBar from "./review/ReviewTopBar";
import CardBadges from "./review/CardBadges";
import FlipCard from "./review/FlipCard";
import ClozeCard from "./review/ClozeCard";
import SpellingCard from "./review/SpellingCard";
import GradingBar from "./review/GradingBar";
import PretestCard, { PretestFeedback } from "./review/PretestCard";
import { FocusHoldContext } from "./review/ClickableIpa";
import FocusBar from "./review/FocusBar";
import FocusSummary from "./review/FocusSummary";
import FocusTip from "./review/FocusTip";
import { useFocusSession } from "@/hooks/useFocusSession";
import { useBackButton } from "@/hooks/useBackButton";
import { nextReviewPeek, type FocusPlan } from "@/services/focusSession";
import { useWordsStore } from "@/stores/wordsStore";
import type { DashboardTab } from "./dashboard/shared";

export type { StudyMode } from "@/hooks/useReviewSession";

interface FlashcardReviewProps {
  /** Cards to review (plain words are treated as recognition cards) */
  wordsToReview: Array<WordDetail | ReviewCard>;
  /** Full vocabulary used for multiple-choice / context-match distractors */
  distractorPool?: WordDetail[];
  /** Extra practice outside the schedule: answers are logged but FSRS is not updated */
  practiceMode?: boolean;
  /** Session intent shown on the top bar: "review" | "new" | "mixed" (#33) */
  sessionKind?: "review" | "new" | "mixed";
  /**
   * False while the session is kept mounted behind another tab: its state is kept, nothing is rendered
   * (the exercises listen to keys on the window) and its shortcuts are off
   */
  active?: boolean;
  onFinish: () => void;
  onExit: () => void;
  /** Focus session: timed, ends after the card on screen once the time is up */
  focus?: FocusPlan | null;
  /** From the summary: a focus session of this length (5 more minutes, or a first try after a normal session) */
  onStartFocus?: (minutes: number) => void;
  /** Summary of a focus session that ran out of cards: go and use the minutes left elsewhere */
  onNavigate?: (tab: DashboardTab) => void;
  /** Notifies parent when the session completion state changes */
  onSessionCompleted?: (completed: boolean) => void;
  onRestartWithNext?: () => void;
}

export default function FlashcardReview({
  wordsToReview,
  distractorPool,
  practiceMode = false,
  sessionKind,
  active = true,
  onFinish,
  onExit,
  focus = null,
  onStartFocus,
  onNavigate,
  onSessionCompleted,
  onRestartWithNext,
}: FlashcardReviewProps) {
  const focusSession = useFocusSession(focus);
  const {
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
    consecutiveCorrect,
    isIntroCard,
    canMarkKnown,
    checkingKnown,
    knownCheckFailed,
    startKnownCheck,
    finishKnownCheck,
    handleIntroDone,
    markIntroSaid,
    recallFirst,
    answerIsPractice,
    pretest,
    isPretestCard,
    pretestResult,
    handlePretestDone,
    exerciseCountsForSchedule,
    quizRightAfterIntro,
    celebration,
    lastPracticeReason,
    finishNow,
  } = useReviewSession({ wordsToReview, distractorPool, practiceMode, active, stopAfterCurrent: !!focus && focusSession.timeUp });

  // Distinct cards answered in this session (a card asked again after a miss counts once)
  const focusCards =
    sessionStats.firstTryCorrect + sessionStats.retryCorrect + sessionStats.revealedCount + sessionStats.skippedCount;
  const focusCounts = { cards: focusCards, firstTry: sessionStats.firstTryCorrect };
  // The review reached its summary: the focus session ends there (time up, no card left, or "Xong")
  useEffect(() => {
    if (focus && sessionCompleted) focusSession.complete(focusCounts);
  }, [sessionCompleted]);
  useEffect(() => {
    onSessionCompleted?.(sessionCompleted);
  }, [sessionCompleted, onSessionCompleted]);
  // Auto-advance after a passing answer, but wait when Again/missed so the learner has time to read the answer
  useEffect(() => {
    if (pendingRating !== null && pendingRating > Rating.Again) {
      const t = setTimeout(() => {
        confirmCorrectAnswer();
      }, 500);
      return () => clearTimeout(t);
    }
  }, [pendingRating, confirmCorrectAnswer]);

  const [confirmingExit, setConfirmingExit] = useState(false);
  // The letter tiles' "Kiểm tra", drawn in the bar under the card (where "Tiếp tục" comes)
  const [tilesAction, setTilesAction] = useState<LetterTilesAction | null>(null);
  const confirmingExitRef = useRef(false);
  confirmingExitRef.current = confirmingExit;

  useEffect(() => {
    if (focus) return;
    const onKey = (e: KeyboardEvent) => {
      if (confirmingExitRef.current) {
        e.stopPropagation();
        if (e.key === "Escape") {
          e.preventDefault();
          setConfirmingExit(false);
        }
        return;
      }
      if (e.key === "Escape" && active && !sessionCompleted && !document.querySelector('[aria-modal="true"]')) {
        e.preventDefault();
        e.stopPropagation();
        setConfirmingExit(true);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [focus, active, sessionCompleted]);

  // Android Back asks the same question as Esc and the "Thoát" button (a focus session's bar asks its own)
  useBackButton(active && !focus, () => {
    if (sessionCompleted) onFinish();
    else setConfirmingExit(!confirmingExitRef.current);
  });

  const leave = () => {
    if (sessionCompleted) {
      onFinish();
      return;
    }
    if (focus) {
      focusSession.abandon(focusCounts);
      onExit();
      return;
    }
    setConfirmingExit(true);
  };
  const words = useWordsStore((s) => s.words);
  const nextReview = useMemo(() => (sessionCompleted ? nextReviewPeek(words) : null), [sessionCompleted, words]);

  // The rank before this session: the end screen shows what the session's XP changed
  useEffect(() => {
    useStandingStore.getState().captureBaseline();
  }, []);

  const synonyms = useMemo(() => (currentWord ? parseTerms(currentWord.synonyms) : []), [currentWord]);

  // Cloze sentence: the example for this review (rotated, the learner's own sentence first). Only
  // sentences that contain the word are used; without one the cloze falls back to spelling.
  const clozeExample = useMemo(() => (currentWord ? pickExample(currentWord) : undefined), [currentWord]);
  const originalSentence = clozeExample?.sentence_en ?? "";

  // Mask the word (escaped, with inflections) so terms like "c++" or ".net" can't break the regex
  // (every occurrence is masked, otherwise a second occurrence would reveal the answer)
  const wordPattern = useMemo(
    () => (currentWord ? new RegExp(wordFormsPattern(currentWord.word), "gi") : null),
    [currentWord]
  );
  const clozeDisplaySentence = useMemo(
    () => (wordPattern ? originalSentence.replace(wordPattern, "____[ ? ]____") : originalSentence),
    [currentWord, originalSentence, wordPattern]
  );
  const clozeAnswerForm = useMemo(
    () => (currentWord ? (formInSentence(originalSentence, currentWord.word) ?? currentWord.word) : ""),
    [currentWord, originalSentence]
  );
  // Words still to come in this session: never shown inside another card's exercise
  const upcomingIds = useMemo(() => new Set(queue.slice(currentIndex + 1).map((c) => c.id)), [queue, currentIndex]);

  // A new card slides in from the right, like the step-in-right of the other sessions (enter only, transform and
  // opacity). Played on the card's area rather than by remounting it: the exercises mount as before, the intro card's
  // reveal is untouched, a flip or an answer on the same card does not play it, and the learner never waits for it.
  const stepIn = useRef<HTMLDivElement>(null);
  const cardKey = currentWord ? `${currentWord.id}-${currentIndex}` : "";
  useLayoutEffect(() => {
    const el = stepIn.current;
    if (!el || !cardKey || typeof el.animate !== "function" || prefersReducedMotion()) return;
    el.getAnimations?.().forEach((a) => a.cancel());
    el.animate([{ opacity: 0, transform: "translateX(12px)" }, { opacity: 1, transform: "translateX(0)" }], {
      duration: MOTION.base,
      easing: EASE.outSoft,
    });
  }, [cardKey]);

  // Hidden behind another tab: the exercises are unmounted so their window key listeners stop
  if (!active) return null;

  // Session Completed view with Learning Evaluation Metrics
  if (sessionCompleted) {
    return (
      <SessionSummary
        wordsToReview={wordsToReview}
        sessionStats={sessionStats}
        reviewCount={reviewCount}
        xpState={xpState}
        lastResult={lastResult}
        onFinish={onFinish}
        onRestartWithNext={onRestartWithNext}
        bonusXp={focusSession.result?.xp ?? 0}
        // A focus session's own summary already says when the next review is
        nextReview={focusSession.result ? undefined : nextReview}
        header={
          focusSession.result ? (
            <FocusSummary
              result={focusSession.result}
              next={nextReview}
              onExtend={() => onStartFocus?.(5)}
              onNavigate={(tab) => onNavigate?.(tab)}
            />
          ) : !focus && !practiceMode && onStartFocus ? (
            <FocusTip onStart={onStartFocus} />
          ) : null
        }
      />
    );
  }

  if (!currentWord) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
        <div aria-hidden="true" className="w-20 h-20 rounded-full bg-teal-50 dark:bg-teal-400/10 flex items-center justify-center text-4xl">
          ☕
        </div>
        <p className="text-slate-700 dark:text-zinc-300 text-base font-semibold">Không có thẻ nào cần ôn tập hôm nay.</p>
        <button onClick={leave} className="min-h-12 px-6 rounded-2xl border border-teal-700/30 bg-white text-teal-800 hover:bg-teal-50 dark:border-teal-400/40 dark:bg-transparent dark:text-teal-300 dark:hover:bg-teal-400/10 text-base font-semibold transition-colors">
          Quay lại
        </button>
      </div>
    );
  }

  // Once the answer / meaning is on screen it can be selected and copied (the rest of the frame stays unselectable)
  const answerShown = isIntroCard || hasCheckedAnswer || (effectiveExerciseType === "flip" && isFlipped);

  return (
    <FocusHoldContext.Provider value={focusSession.hold}>
    <div className="flex-1 min-h-0 flex flex-col items-center justify-between p-4 md:p-6 max-w-2xl mx-auto w-full select-none h-full">
      {focus && (
        <FocusBar
          remainingMs={focusSession.remainingMs}
          plannedMs={focusSession.plannedMs}
          paused={focusSession.paused}
          timeUp={focusSession.timeUp}
          cards={focusCards}
          canFinish={focusSession.canFinish}
          onExit={leave}
          onDone={() => {
            focusSession.markDone();
            finishNow();
          }}
          onConfirmChange={focusSession.hold}
        />
      )}

      {/* Top Bar with Mode Selector & Progress */}
      <ReviewTopBar
        onExit={leave}
        hideExit={!!focus}
        mode={mode}
        handleModeChange={handleModeChange}
        currentIndex={currentIndex}
        queue={queue}
        currentWord={currentWord}
        practiceMode={practiceMode}
        sessionKind={sessionKind}
        consecutiveCorrect={consecutiveCorrect}
      />

      {/* Floating Celebration Toast - Clean and never obscures CardBadges */}
      {celebration && (
        <div
          role="status"
          className={`w-full mb-2.5 px-4 py-2 rounded-2xl shadow-lg border text-left animate-in fade-in slide-in-from-top-2 duration-200 shrink-0 ${
            celebration.kind === "mastered"
              ? "bg-emerald-600/95 border-emerald-400 text-white shadow-emerald-500/20"
              : "bg-teal-600/95 border-teal-400 text-white shadow-teal-500/20"
          }`}
        >
          <div className="text-xs font-bold flex items-center gap-1.5">
            <span>{celebration.kind === "mastered" ? "🎉" : "🧠"}</span>
            <span>{celebration.title}</span>
          </div>
          <div className="text-[11px] opacity-90 pl-5">{celebration.detail}</div>
        </div>
      )}

      {/* FLASHCARD BODY CONTAINER: takes the height left between the top bar and the grading bar (so the grading
          bar is always on screen, even in a short window or with bigger text) and scrolls when the content is taller */}
      <div
        onClick={
          effectiveExerciseType === "flip" && !isIntroCard
            ? () => {
                // Selecting text (to copy the meaning) must not flip the card back
                if (window.getSelection?.()?.toString()) return;
                // Front to back only: a tap on the answer side must not hide it ("Lật lại" is the way back)
                setIsFlipped(true);
              }
            : undefined
        }
        className={`w-full flex-1 min-h-0 md:max-h-[620px] my-2 overflow-y-auto overflow-x-hidden rounded-2xl border bg-white dark:bg-zinc-900 p-4 md:p-6 shadow-[0_4px_12px_rgba(15,23,42,0.06)] flex flex-col justify-between transition-colors duration-150 relative ${
          answerShown ? "select-text" : ""
        } ${
          effectiveExerciseType === "flip" ? "cursor-pointer hover:border-slate-400 dark:hover:border-zinc-700/80" : ""
        } ${
          hasCheckedAnswer
            ? isCorrect
              ? "border-green-600/60"
              : "border-red-600/60"
            : "border-slate-200 dark:border-zinc-800"
        }`}
      >
        {/* Top Badges */}
        <CardBadges
          currentWord={currentWord}
          showXPPopup={showXPPopup}
          lastXPReward={lastXPReward}
          effectiveExerciseType={effectiveExerciseType}
          mode={mode}
          isIntro={isIntroCard}
          canMarkKnown={canMarkKnown && !knownCheckFailed}
          onMarkKnown={startKnownCheck}
        />
        {isPretestCard ? null : checkingKnown ? (
          <div className="mt-1 text-center text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            Kiểm tra nhanh: chọn đúng nghĩa ngay lần đầu thì app ghi là bạn đã biết từ này.
          </div>
        ) : isIntroCard ? (
          (pretestResult || knownCheckFailed) ? (
            <div className="mt-1 space-y-1">
              {pretestResult && <PretestFeedback result={pretestResult} />}
              {knownCheckFailed && (
                <div className="text-center text-xs text-amber-700 dark:text-amber-300">
                  Chưa chắc lắm rồi: mình học từ này như từ mới nhé.
                </div>
              )}
            </div>
          ) : null
        ) : quizRightAfterIntro ? (
          <div className="mt-1 text-center text-[11px] text-cyan-700 dark:text-cyan-300">
            Vừa học từ này xong nên câu này để luyện, chưa tính vào lịch ôn. Lần ôn sau mới tính.
          </div>
        ) : !practiceMode && !exerciseCountsForSchedule ? (
          <div className="mt-1 text-center text-[11px] text-amber-700 dark:text-amber-300">
            Dạng bài này không kiểm tra {currentWord.direction === "production" ? "khả năng tự nhớ ra từ" : "việc hiểu nghĩa"} của thẻ này — chỉ tính là luyện thêm, lịch ôn không đổi.
          </div>
        ) : null}
        {/* The previous answer was downgraded: that card had been graded since this session was built */}
        {lastPracticeReason === "not_due" && !isPretestCard && (
          <div className="mt-1 text-center text-[11px] text-amber-700 dark:text-amber-300">
            Câu vừa rồi chỉ tính là luyện thêm: thẻ đó đã được chấm ở thẻ nhắc hoặc lần ôn trước, lịch ôn không đổi.
          </div>
        )}

        {/* Each new card comes in from the right (M5, see stepIn above). Same flex role as the exercise it holds,
            so no height jump; not keyed, so the cards mount exactly as before (the flip card keeps its own reveal) */}
        <div ref={stepIn} className="flex-1 min-h-0 flex flex-col">
        {/* ----------------- MODE: MULTIPLE CHOICE ----------------- */}
        {effectiveExerciseType === "multiple_choice" && (
          <div className="flex-1 min-h-0 flex flex-col py-2 overflow-y-auto [&>*]:my-auto">
            <MultipleChoiceExercise
              key={`${currentWord.id}-${currentIndex}`}
              word={currentWord}
              allWords={distractorPool && distractorPool.length >= 4 ? distractorPool : wordsToReview}
              onComplete={(_isCorrect, attempts, rating) => {
                // The "Đã biết" check is not an answer: it only decides whether the word is learned
                if (checkingKnown) finishKnownCheck(attempts === 0 && rating !== Rating.Again);
                else holdExerciseAnswer(gradeExercise("multiple_choice", attempts, rating), "multiple_choice", attempts);
              }}
              onSpeak={(t) => handleSpeak(t)}
              recallFirst={recallFirst || checkingKnown}
            />
          </div>
        )}

        {/* ----------------- MODE: LETTER TILES (first step of typed recall) ----------------- */}
        {effectiveExerciseType === "letter_tiles" && (
          <div className="flex-1 min-h-0 flex flex-col py-2 overflow-y-auto [&>*]:my-auto">
            <LetterTilesExercise
              key={`${currentWord.id}-${currentIndex}`}
              word={currentWord}
              onComplete={(_isCorrect, attempts, rating) => {
                holdExerciseAnswer(gradeExercise("letter_tiles", attempts, rating), "letter_tiles", attempts);
              }}
              onSpeak={(t) => handleSpeak(t)}
              onAction={setTilesAction}
            />
          </div>
        )}

        {/* ----------------- MODE: SENTENCE BUILDER ----------------- */}
        {effectiveExerciseType === "sentence_builder" && (
          <div className="flex-1 min-h-0 flex flex-col py-2 overflow-y-auto [&>*]:my-auto">
            <SentenceBuilderExercise
              key={`${currentWord.id}-${currentIndex}`}
              word={currentWord}
              onComplete={(_isCorrect, attempts, rating) => {
                holdExerciseAnswer(gradeExercise("sentence_builder", attempts, rating), "sentence_builder", attempts);
              }}
              onSpeak={(t) => handleSpeak(t)}
              onFallback={() => setFallbackMode("flip")}
            />
          </div>
        )}

        {/* ----------------- MODE: CONTEXT MATCH ----------------- */}
        {effectiveExerciseType === "context_match" && (
          <div className="flex-1 min-h-0 flex flex-col py-2 overflow-y-auto [&>*]:my-auto">
            <ContextMatchExercise
              key={`${currentWord.id}-${currentIndex}`}
              word={currentWord}
              allWords={distractorPool && distractorPool.length >= 4 ? distractorPool : wordsToReview}
              excludeIds={upcomingIds}
              onComplete={(_isCorrect, attempts, rating) => {
                holdExerciseAnswer(gradeExercise("context_match", attempts, rating), "context_match", attempts);
              }}
              onSpeak={(t) => handleSpeak(t)}
              onFallback={() => setFallbackMode("multiple_choice")}
            />
          </div>
        )}

        {/* ----------------- MODE: MEANING MATCH (MINI-GAME) ----------------- */}
        {effectiveExerciseType === "meaning_match" && (
          <div className="flex-1 min-h-0 flex flex-col py-2 overflow-y-auto [&>*]:my-auto">
            <MeaningMatchExercise
              key={`${currentWord.id}-${currentIndex}`}
              word={currentWord}
              allWords={distractorPool && distractorPool.length >= 4 ? distractorPool : wordsToReview}
              excludeIds={upcomingIds}
              pairCount={batchMatchWords ? NEW_WORDS_BATCH_SIZE : MEANING_MATCH_PAIRS}
              preferWords={batchMatchWords ?? undefined}
              onComplete={(_isCorrect, attempts, rating) => {
                holdExerciseAnswer(gradeExercise("meaning_match", attempts, rating), "meaning_match", attempts);
              }}
              onSpeak={(t) => handleSpeak(t)}
              onFallback={() => setFallbackMode("multiple_choice")}
            />
          </div>
        )}

        {/* ----------------- MODE: LISTENING DICTATION ----------------- */}
        {effectiveExerciseType === "listening" && (
          <div className="flex-1 min-h-0 flex flex-col py-2 overflow-y-auto [&>*]:my-auto">
            <ListeningDictationExercise
              key={`${currentWord.id}-${currentIndex}`}
              word={currentWord}
              allWords={distractorPool && distractorPool.length >= 4 ? distractorPool : wordsToReview}
              onComplete={(_isCorrect, attempts, rating) => {
                holdExerciseAnswer(gradeExercise("listening", attempts, rating), "listening", attempts);
              }}
              onSpeak={(t, rate) => handleSpeak(t, rate)}
            />
          </div>
        )}

        {/* ----------------- MODE: FREE WRITING (AI-graded own sentence) ----------------- */}
        {effectiveExerciseType === "free_writing" && (
          <div className="flex-1 min-h-0 flex flex-col py-2 overflow-y-auto [&>*]:my-auto">
            <FreeWritingExercise
              key={`${currentWord.id}-${currentIndex}`}
              word={currentWord}
              level={getUserOverrideLevel() ?? undefined}
              onComplete={(_isCorrect, attempts, rating) => {
                holdExerciseAnswer(rating, "free_writing", attempts);
              }}
              onSpeak={(t) => handleSpeak(t)}
              onFallback={() => setFallbackMode("spelling")}
            />
          </div>
        )}

        {/* ----------------- MODE: REVERSE CLOZE ----------------- */}
        {effectiveExerciseType === "reverse_cloze" && (
          <div className="flex-1 min-h-0 flex flex-col py-2 overflow-y-auto [&>*]:my-auto">
            <ReverseClozeExercise
              key={`${currentWord.id}-${currentIndex}`}
              word={currentWord}
              allWords={distractorPool && distractorPool.length >= 4 ? distractorPool : wordsToReview}
              onComplete={(_isCorrect, attempts, rating) => {
                holdExerciseAnswer(gradeExercise("reverse_cloze", attempts, rating), "reverse_cloze", attempts);
              }}
              onSpeak={(t) => handleSpeak(t)}
              onFallback={() => setFallbackMode("flip")}
            />
          </div>
        )}

        {/* ----------------- MODE 1: STANDARD FLIP ----------------- */}
        {effectiveExerciseType === "flip" &&
          (isPretestCard && pretest ? (
            <div className="flex-1 min-h-0 flex flex-col py-2 overflow-y-auto [&>*]:my-auto">
              <PretestCard question={pretest} phonetic={currentWord.phonetic} onDone={handlePretestDone} />
            </div>
          ) : (
            <FlipCard
              currentWord={currentWord}
              synonyms={synonyms}
              // Introduction cards always show the answer side, even if a card reset un-flipped it
              isFlipped={isFlipped || isIntroCard}
              setIsFlipped={setIsFlipped}
              isIntro={isIntroCard}
              introPrompt={
                isIntroCard ? (
                  <SayAloudPrompt
                    key={currentWord.id}
                    word={currentWord.word}
                    wordId={currentWord.id}
                    onPassed={markIntroSaid}
                  />
                ) : null
              }
            />
          ))}

        {/* ----------------- MODE 2: CLOZE DELETION ----------------- */}
        {effectiveExerciseType === "cloze" && (
          <ClozeCard
            currentWord={currentWord}
            hasCheckedAnswer={hasCheckedAnswer}
            inputRef={inputRef}
            userInput={userInput}
            setUserInput={setUserInput}
            feedbackMessage={feedbackMessage}
            setFeedbackMessage={setFeedbackMessage}
            isAdvancing={isAdvancing}
            isCorrect={isCorrect}
            isShaking={isShaking}
            wrongAttempts={wrongAttempts}
            showHint={showHint}
            setShowHint={setShowHint}
            handleSkip={handleSkip}
            handleShowAnswer={handleShowAnswer}
            originalSentence={originalSentence}
            clozeDisplaySentence={clozeDisplaySentence}
            answerForm={clozeAnswerForm}
            clozeExample={clozeExample}
          />
        )}

        {/* ----------------- MODE 3: SPELLING PRACTICE ----------------- */}
        {effectiveExerciseType === "spelling" && (
          <SpellingCard
            currentWord={currentWord}
            hasCheckedAnswer={hasCheckedAnswer}
            inputRef={inputRef}
            userInput={userInput}
            setUserInput={setUserInput}
            feedbackMessage={feedbackMessage}
            setFeedbackMessage={setFeedbackMessage}
            isAdvancing={isAdvancing}
            isCorrect={isCorrect}
            isShaking={isShaking}
            wrongAttempts={wrongAttempts}
            showHint={showHint}
            setShowHint={setShowHint}
            handleSkip={handleSkip}
            handleShowAnswer={handleShowAnswer}
          />
        )}
        </div>

      </div>

      {/* BOTTOM ACTION BAR - Always present with fixed height (h-14) so card NEVER jumps */}
      {isPretestCard || checkingKnown ? <div className="w-full mt-3 h-14 shrink-0" /> : <GradingBar
        effectiveExerciseType={effectiveExerciseType}
        handleGrade={handleGrade}
        isAdvancing={isAdvancing}
        isFlipped={isFlipped}
        setIsFlipped={setIsFlipped}
        hasCheckedAnswer={hasCheckedAnswer}
        isCorrect={isCorrect}
        intervalPreviews={intervalPreviews}
        handleCheckAnswer={handleCheckAnswer}
        userInput={userInput}
        onlyAgain={revealedWithoutRecall}
        allowEasy={currentWord.direction === "production"}
        pendingRating={pendingRating}
        onContinue={confirmCorrectAnswer}
        introMode={isIntroCard}
        onIntroDone={handleIntroDone}
        isPractice={answerIsPractice}
        onGiveUp={handleSkip}
        tilesAction={effectiveExerciseType === "letter_tiles" ? tilesAction : null}
      />}

      {confirmingExit && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Thoát bài đang học"
          className="popup-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
          onClick={() => setConfirmingExit(false)}
        >
          <div
            className="popup-card-enter w-full max-w-sm rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-5 space-y-3 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-sm font-bold text-slate-900 dark:text-white">Thoát bài đang học?</p>
            <p className="text-sm text-slate-600 dark:text-zinc-300">
              Bạn có muốn thoát phiên học đang diễn ra không? Các câu đã trả lời vẫn được lưu.
            </p>
            <div className="flex gap-2 justify-end">
              <button
                autoFocus
                onClick={() => setConfirmingExit(false)}
                className="px-4 h-12 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-700 text-white text-sm font-semibold transition-colors"
              >
                Học tiếp
              </button>
              <button
                onClick={() => {
                  setConfirmingExit(false);
                  onExit();
                }}
                className="px-4 h-12 rounded-xl border border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
              >
                Thoát
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    </FocusHoldContext.Provider>
  );
}
