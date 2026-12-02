import { ArrowRight, CheckCircle2, RotateCcw, SkipForward } from "lucide-react";
import { Rating, type IntervalPreviews } from "@/services/srs";
import type { ExerciseType } from "@/services/smartReview";
import { isSimpleMode } from "@/services/learnerProfile";
import { EXERCISE_LABEL_VN } from "./exerciseLabels";
import GiveUpButton from "./GiveUpButton";
import type { LetterTilesAction } from "../exercises/LetterTilesExercise";

interface GradingBarProps {
  effectiveExerciseType: ExerciseType;
  handleGrade: (rating: Rating, overrideExerciseType?: ExerciseType, attempts?: number) => void;
  isAdvancing: boolean;
  isFlipped: boolean;
  setIsFlipped: (value: boolean) => void;
  hasCheckedAnswer: boolean;
  isCorrect: boolean | null;
  intervalPreviews: IntervalPreviews;
  handleCheckAnswer: () => void;
  userInput: string;
  /** After "Xem đáp án" the word was not recalled: only Again is a truthful grade */
  onlyAgain: boolean;
  /** Easy is offered only for production (recall) cards; recognition is capped at Good */
  allowEasy: boolean;
  /** Grade of a correct typed answer waiting for the user to continue */
  pendingRating: Rating | null;
  onContinue: () => void;
  /** A new word's introduction card: one "continue" button, nothing is graded */
  introMode?: boolean;
  onIntroDone?: () => void;
  /** "Chưa nhớ từ này" on an exercise: recorded as forgotten, the answer shown before moving on */
  onGiveUp?: () => void;
  /** The answer does not move the FSRS schedule (practice session, or an answer recorded as practice) */
  isPractice?: boolean;
  /** The letter tiles' check, shown here instead of on the card */
  tilesAction?: LetterTilesAction | null;
}

/** BOTTOM ACTION BAR - at least h-14 in every state (it only grows for the grades and their caption) */
export default function GradingBar({
  effectiveExerciseType,
  handleGrade,
  isAdvancing,
  isFlipped,
  setIsFlipped,
  hasCheckedAnswer,
  isCorrect,
  intervalPreviews,
  handleCheckAnswer,
  userInput,
  onlyAgain,
  allowEasy,
  pendingRating,
  onContinue,
  introMode = false,
  onIntroDone,
  onGiveUp,
  isPractice = false,
  tilesAction = null,
}: GradingBarProps) {
  // Simple mode: Vietnamese labels only (no Again/Hard/Good/Easy, no exercise code names)
  const simple = isSimpleMode();
  // Only the grades that can be used are shown: after "show answer" just Quên, on recognition cards no Dễ
  const grades = [
    {
      rating: Rating.Again,
      label: "Quên",
      key: 1,
      keyLabel: "Again (1)",
      highlight: !isCorrect && effectiveExerciseType !== "flip",
      activeCls: "border-red-600 bg-red-100 text-red-900 ring-2 ring-red-600/20 dark:border-red-500 dark:bg-red-500/20 dark:text-red-100",
      idleCls: "border-red-200 bg-red-50 text-red-800 hover:bg-red-100 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200",
      badgeCls: "text-red-700 dark:text-red-300",
    },
    {
      rating: Rating.Hard,
      label: "Khó",
      key: 2,
      keyLabel: "Hard (2)",
      highlight: false,
      activeCls: "",
      idleCls: "border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200",
      badgeCls: "text-amber-700 dark:text-amber-300",
    },
    {
      rating: Rating.Good,
      label: "Nhớ",
      key: 3,
      keyLabel: "Good (3)",
      highlight: !!isCorrect,
      activeCls: "border-teal-800 bg-teal-700 text-white ring-2 ring-teal-700/25 dark:bg-teal-700",
      idleCls: "border-teal-700 bg-teal-700 text-white hover:bg-teal-800 dark:border-teal-700 dark:bg-teal-700 dark:hover:bg-teal-800",
      badgeCls: "text-teal-50",
    },
    {
      rating: Rating.Easy,
      label: "Dễ",
      key: 4,
      keyLabel: "Easy (4)",
      highlight: false,
      activeCls: "",
      idleCls: "border-green-200 bg-green-50 text-green-800 hover:bg-green-100 dark:border-green-500/30 dark:bg-green-500/10 dark:text-green-200",
      badgeCls: "text-green-700 dark:text-green-300",
    },
  ].filter((g) => (onlyAgain ? g.rating === Rating.Again : g.rating !== Rating.Easy || allowEasy));

  return (
    <div className="w-full mt-3 min-h-14 shrink-0 flex items-center justify-center">
      {introMode ? (
        <button
          onClick={onIntroDone}
          disabled={isAdvancing}
          autoFocus
          className="w-full h-14 px-4 rounded-2xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-800 text-white text-base font-semibold leading-tight flex items-center justify-center gap-2 transition-all shadow-sm active:scale-98"
        >
          <span>Học tiếp (gặp lại sau vài thẻ)</span>
          <kbd className="px-2 py-0.5 rounded bg-white/20 text-[11px] font-mono">Enter ↵</kbd>
        </button>
      ) : pendingRating !== null ? (
        <button
          type="button"
          onClick={onContinue}
          className={`w-full h-14 px-4 rounded-2xl border text-sm font-semibold flex items-center justify-between gap-2 transition-colors ${
            pendingRating === Rating.Again
              ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200"
              : "border-teal-300 bg-teal-50 text-teal-900 hover:bg-teal-100 dark:border-teal-500/40 dark:bg-teal-500/10 dark:text-teal-200"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {pendingRating === Rating.Again ? <RotateCcw className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span>
              {pendingRating === Rating.Again
                ? "Từ này sẽ quay lại sau vài thẻ · đọc lại rồi bấm Tiếp tục"
                : "Đã ghi nhận · đang sang thẻ tiếp…"}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold opacity-90 shrink-0">
            {pendingRating === Rating.Again ? "Tiếp tục" : "Tiếp"}
            {pendingRating === Rating.Again && (
              <kbd className="px-1.5 py-0.5 rounded bg-amber-900/10 dark:bg-amber-200/15 text-[10px] font-mono">Enter ↵</kbd>
            )}
            <ArrowRight className="w-3.5 h-3.5" />
          </span>
        </button>
      ) : effectiveExerciseType === "letter_tiles" && tilesAction ? (
        // The exercise has its own "Không nhớ, xem đáp án" (it asks twice): keep the check button here cleanly
        <button
          type="button"
          onClick={tilesAction.check}
          disabled={!tilesAction.canCheck || isAdvancing}
          className="w-full h-14 rounded-2xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-500 disabled:cursor-not-allowed text-white text-base font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm"
        >
          <span>Kiểm tra</span>
          <kbd className="px-2 py-0.5 rounded bg-white/20 text-[11px] font-mono">Enter ↵</kbd>
        </button>
      ) : ["multiple_choice", "sentence_builder", "context_match", "meaning_match", "listening", "reverse_cloze", "free_writing", "letter_tiles"].includes(
        effectiveExerciseType
      ) ? (
        <div className="w-full flex items-center justify-between px-3">
          {effectiveExerciseType === "letter_tiles" ? (
            // The exercise has its own "Không nhớ, xem đáp án" (it asks twice): a second one-tap way to fail the word, down
            // here by the bottom of the screen, was only a mis-tap waiting to happen
            <span />
          ) : (
            <GiveUpButton
              onConfirm={() => (onGiveUp ? onGiveUp() : handleGrade(Rating.Again, effectiveExerciseType))}
              disabled={isAdvancing}
              label="Chưa nhớ từ này"
              icon={<SkipForward className="w-3.5 h-3.5" />}
            />
          )}
          <div className="text-xs text-slate-600 dark:text-zinc-400">
            {EXERCISE_LABEL_VN[effectiveExerciseType]}
          </div>
        </div>
      ) : (effectiveExerciseType === "flip" ? isFlipped : hasCheckedAnswer) ? (
        <div className="w-full flex flex-col gap-1.5 animate-in slide-in-from-bottom-2 duration-150">
          <div
            className={`w-full grid gap-2 ${grades.length === 1 ? "grid-cols-1" : grades.length === 3 ? "grid-cols-3" : "grid-cols-4"}`}
          >
            {grades.map((g) => (
              <button
                key={g.rating}
                onClick={() => handleGrade(g.rating)}
                disabled={isAdvancing}
                className={`min-h-16 px-1 py-2 rounded-2xl border flex flex-col items-center justify-center gap-0.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                  g.highlight ? `${g.activeCls} font-bold` : `${g.idleCls} font-medium`
                }`}
              >
                <span className="text-base font-bold leading-tight">{g.label}</span>
                {!isPractice && (
                  <span className={`text-xs leading-tight font-medium ${g.badgeCls}`}>
                    {intervalPreviews[g.rating as keyof IntervalPreviews]}
                  </span>
                )}
                <span className="desktop-only text-[11px] font-mono opacity-80">{simple ? `phím ${g.key}` : g.keyLabel}</span>
              </button>
            ))}
          </div>
          <p className="text-xs leading-snug text-center text-slate-600 dark:text-zinc-400">
            {isPractice
              ? "Luyện thêm: câu trả lời này không làm thay đổi lịch ôn tập."
              : onlyAgain
                ? "Bạn đã xem đáp án nên chỉ chấm Quên."
                : `Quên: không nhớ ra · Khó: nhớ chậm, còn lúng túng · Nhớ: nhớ đúng${
                    allowEasy ? " · Dễ: nhớ ngay, không cần nghĩ" : ""
                  }. Số dưới mỗi nút: bao lâu nữa từ này hiện lại.`}
          </p>
        </div>
      ) : effectiveExerciseType === "flip" ? (
        <button
          onClick={() => setIsFlipped(true)}
          className="w-full h-14 rounded-2xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-800 text-white text-base font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm"
        >
          <span>Lật thẻ xem đáp án</span>
          <kbd className="px-2 py-0.5 rounded bg-white/20 text-[11px] font-mono">
            Space
          </kbd>
        </button>
      ) : effectiveExerciseType === "cloze" ? (
        <button
          onClick={handleCheckAnswer}
          disabled={!userInput.trim() || isAdvancing}
          className="w-full h-14 rounded-2xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-800 disabled:opacity-40 text-white text-base font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm"
        >
          <span>Kiểm tra đáp án</span>
          <kbd className="px-2 py-0.5 rounded bg-white/20 text-[11px] font-mono">
            Enter ↵
          </kbd>
        </button>
      ) : (
        <button
          onClick={handleCheckAnswer}
          disabled={!userInput.trim() || isAdvancing}
          className="w-full h-14 rounded-2xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-800 disabled:opacity-40 text-white text-base font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm"
        >
          <span>Kiểm tra chính tả</span>
          <kbd className="px-2 py-0.5 rounded bg-white/20 text-[11px] font-mono">
            Enter ↵
          </kbd>
        </button>
      )}
    </div>
  );
}
