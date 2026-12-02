import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, ChevronDown, CircleHelp, Clock, Eraser, EyeOff, Flag, Lightbulb, Loader2, Mic, RotateCcw, Snail, Sparkles, Undo2, Volume2, XCircle } from "lucide-react";
import {
  availableFormats,
  buildTask,
  checkTask,
  FORMAT_LABELS,
  wrongBlanks,
  type GrammarFormat,
  type GrammarTask,
  type TaskCheck,
  type TaskResponse,
} from "@/services/grammarItems";
import { lessonFormulaText, recordGrammarAnswer, type GrammarSessionMode, type SessionEntry } from "@/services/grammarSession";
import { getBookLesson, hideItem, unhideItem } from "@/services/grammarBook";
import { getLessonNextReview, GRAMMAR_PASS_SCORE } from "@/services/grammarService";
import type { GrammarBookLesson } from "@/types/grammarBook";
import { handleSpeak, SLOW_RATE } from "@/components/review/speech";
import { setMainSessionActive } from "@/services/activeSession";
import { asrAvailable, cancelListening, finishListening, prepareListening, startListening } from "@/services/pronunciationCheck";
import { playSound } from "@/services/sound";
import { DayFlowNext, useDayFlow } from "@/components/dashboard/DayFlowContext";
import { TILE_SHAPE, useBoxHeight } from "@/components/ui/WordTileBoard";
import { useFlip } from "@/lib/motion";
import type { TodayTaskId } from "@/components/dashboard/todayPlan";

interface GrammarPlayerProps {
  entries: SessionEntry[];
  mode: GrammarSessionMode;
  title: string;
  /** e.g. the exercise-set instruction */
  subtitle?: string;
  /** Called once when the run ends: after the last question, or early (`early`) from "Kết thúc sớm". Answers the learner marked "tự công nhận" are left out. */
  onFinish: (results: Array<{ entry: SessionEntry; correct: boolean }>, info: { early: boolean }) => void | Promise<void>;
  onExit: () => void;
  /** Opens a lesson's handbook ("Xem lại bài"); without it the link is not shown */
  onOpenLesson?: (lessonId: string) => void;
}

interface RunResult {
  entry: SessionEntry;
  /** Correct and without a hint */
  correct: boolean;
  hinted: boolean;
  /** "Mình thấy đúng": shown as right, but not counted in the score nor sent to onFinish */
  selfAccepted?: boolean;
}

/** What a question reports when the learner moves on */
interface NextResult {
  correct: boolean;
  given: string;
  skipped?: boolean;
  selfAccepted?: boolean;
}

type Outcome = TaskCheck & { skipped?: boolean; selfAccepted?: boolean };
type Tone = "idle" | "ok" | "bad";

/** Formats that are easier than typing or spotting, in the order a hint prefers them */
const EASIER_FORMATS: GrammarFormat[] = ["choice", "pick_sentence", "order"];
const COMBO_SEPARATOR = " … ";
/** "Tính là đúng" is offered only when the typed answer is this close to an accepted one */
const NEAR_MISS_EDITS = 2;

// ---------------------------------------------------------------------------------------------------------
// Small helpers

const LINK_BTN =
  "min-h-11 px-3.5 rounded-full border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-semibold text-slate-600 dark:text-zinc-400 hover:bg-slate-50 hover:text-slate-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 transition-colors flex items-center gap-1.5 disabled:opacity-50";
/** The one big teal action at the bottom of the screen (as in the review session) */
const PRIMARY_BTN =
  "w-full min-h-14 px-6 rounded-2xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-800 text-white text-[17px] font-semibold shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2";
const SECONDARY_BTN =
  "min-h-12 px-5 rounded-2xl border border-teal-700/30 dark:border-teal-400/40 bg-white dark:bg-transparent text-teal-800 dark:text-teal-300 text-base font-semibold hover:bg-teal-50 dark:hover:bg-teal-400/10 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2";
const CARD =
  "rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-3.5 md:p-5 space-y-4";
const LABEL = "text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400";

const TONE_BOX: Record<Tone, string> = {
  idle: "border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900",
  ok: "border-green-500 dark:border-green-500/50 bg-green-50 dark:bg-green-500/10",
  bad: "border-red-400 dark:border-red-500/50 bg-red-50 dark:bg-red-500/10",
};

function startingText(given?: string): string {
  const base = (given ?? "").replace(/[\s.…]+$/, "");
  return base ? `${base} ` : "";
}

function initialValues(task: GrammarTask): string[] {
  if (task.format !== "type") return [];
  return task.blanks > 0 ? Array.from({ length: task.blanks }, () => "") : [startingText(task.given)];
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The expected answer as one line, the way the feedback shows it (blanks joined, or the whole sentence) */
function expectedAnswerText(task: GrammarTask): string {
  return task.blanks > 0 ? task.answers.map((a) => a[0] ?? "").join(COMBO_SEPARATOR) : task.full;
}

/** Plain edit distance (insert, delete, replace); the inputs are single answers, so the table stays small */
function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur: number[] = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** Typed text within a few letters of an accepted answer (case and spaces at the ends ignored); empty never is */
function isNearMiss(typed: string, accepted: string[]): boolean {
  const text = typed.trim().toLowerCase();
  if (!text) return false;
  return accepted.some((a) => {
    const option = a.trim().toLowerCase();
    return option !== "" && editDistance(text, option) <= NEAR_MISS_EDITS;
  });
}

/** A piece of the prompt, with the book's underlined part marked */
function Seg({ text, underline }: { text: string; underline?: string }) {
  if (!underline?.trim()) return <>{text}</>;
  const m = new RegExp(`(^|[^\\w])(${escapeRegExp(underline)})(?![\\w])`).exec(text);
  if (!m) return <>{text}</>;
  const start = m.index + m[1].length;
  return (
    <>
      {text.slice(0, start)}
      <span className="underline decoration-2 underline-offset-4 decoration-teal-600">{underline}</span>
      {text.slice(start + underline.length)}
    </>
  );
}

/** The prompt text with a custom element in place of each blank; cues after a blank stay as text */
function PromptText({ prompt, underline, renderBlank }: { prompt: string; underline?: string; renderBlank: (index: number) => ReactNode }) {
  const parts = prompt.split(/_{3,}/);
  return (
    <>
      {parts.map((part, i) => (
        <Fragment key={i}>
          <Seg text={part} underline={underline} />
          {i < parts.length - 1 && renderBlank(i)}
        </Fragment>
      ))}
    </>
  );
}

const SLOT_TONE: Record<Tone, string> = {
  idle: "border-teal-600 bg-teal-50 dark:bg-teal-400/10 text-teal-800 dark:text-teal-300",
  ok: "border-green-600 bg-green-50 dark:bg-green-500/10 text-green-800 dark:text-green-300",
  bad: "border-red-500 bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300",
};

function Slot({ tone = "idle", children }: { tone?: Tone; children?: ReactNode }) {
  return (
    <span className={`inline-flex flex-wrap items-center justify-center gap-1 align-middle min-w-[3.5rem] mx-0.5 px-2 py-0.5 rounded-md border-b-2 text-center ${SLOT_TONE[tone]}`}>
      {children ?? "____"}
    </span>
  );
}

function PlayerHeader({
  title,
  subtitle,
  onExit,
  progress,
  badge,
}: {
  title: string;
  subtitle?: string;
  onExit: () => void;
  progress?: { index: number; total: number };
  badge?: string;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <button
          type="button"
          data-own-enter
          onClick={onExit}
          title="Quay lại"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100 truncate" title={title}>
            {title}
          </h2>
          {subtitle && (
            <p className="text-sm text-slate-500 dark:text-zinc-400 mt-0.5 line-clamp-3 break-words" title={subtitle}>
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {progress && (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold">
            {badge ? <span className="min-w-0 truncate text-slate-500 dark:text-zinc-400">{badge}</span> : <span />}
            <span className="shrink-0 text-teal-800 dark:text-teal-300">
              Câu {progress.index + 1}/{progress.total}
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-teal-700 dark:bg-teal-500 transition-[width] duration-300"
              style={{ width: `${Math.round(((progress.index + 1) / Math.max(1, progress.total)) * 100)}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Feedback

function FeedbackRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-0.5">
      <div className="text-xs font-bold uppercase tracking-wide opacity-80">{label}</div>
      <div className="text-sm leading-relaxed whitespace-pre-line break-words">{children}</div>
    </div>
  );
}

const GIVEN_LABELS: Partial<Record<GrammarFormat, string>> = {
  type: "Bạn viết",
  choice: "Bạn chọn",
  pick_sentence: "Bạn chọn",
  order: "Bạn ghép",
  translate: "Bạn ghép",
  error: "Bạn chạm",
};

function SentenceOralPractice({ sentence, onContinue }: { sentence: string; onContinue?: () => void }) {
  const [phase, setPhase] = useState<"idle" | "preparing" | "listening" | "checking" | "success" | "retry">("idle");
  const [heard, setHeard] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const timerRef = useRef<number | undefined>(undefined);
  const aliveRef = useRef(true);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const hasAsr = asrAvailable();

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      window.clearTimeout(timerRef.current);
      cancelListening();
    };
  }, []);

  const tokens = useMemo(() => {
    return sentence
      .toLowerCase()
      .replace(/[^a-z0-9' ]+/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
  }, [sentence]);

  const finish = async () => {
    window.clearTimeout(timerRef.current);
    if (phaseRef.current !== "listening") return;
    phaseRef.current = "checking";
    setPhase("checking");
    try {
      const res = await finishListening(tokens);
      if (!aliveRef.current) return;
      if (res.ok || (res.words && res.words.length > 0)) {
        phaseRef.current = "success";
        setPhase("success");
        setHeard(res.text || res.free || null);
        playSound("correct");
      } else {
        phaseRef.current = "retry";
        setPhase("retry");
        setHeard(res.free || null);
        setMsg("Chưa bắt rõ âm. Bạn hãy thử đọc lại to và rõ ràng hơn nhé.");
      }
    } catch {
      if (!aliveRef.current) return;
      phaseRef.current = "idle";
      setPhase("idle");
    }
  };

  const toggleMic = async () => {
    if (phaseRef.current === "listening") {
      await finish();
      return;
    }
    if (phaseRef.current === "preparing" || phaseRef.current === "checking") return;

    setMsg(null);
    setHeard(null);
    phaseRef.current = "preparing";
    setPhase("preparing");

    const failure = await prepareListening({ automatic: false });
    if (!aliveRef.current) return;
    if (failure) {
      phaseRef.current = "retry";
      setPhase("retry");
      setMsg("Chưa bật được micro lúc này. Bạn có thể tự đọc to rồi bấm 'Tự đọc to xong' nhé!");
      return;
    }

    const started = startListening(() => void finish(), { sentence: true });
    if (!started) {
      phaseRef.current = "retry";
      setPhase("retry");
      setMsg("Không thể bật micro lúc này. Bạn hãy tự đọc to câu nhé!");
      return;
    }

    phaseRef.current = "listening";
    setPhase("listening");
    timerRef.current = window.setTimeout(() => void finish(), 5500);
  };

  const selfConfirm = () => {
    window.clearTimeout(timerRef.current);
    cancelListening();
    phaseRef.current = "success";
    setPhase("success");
    playSound("correct");
  };

  return (
    <div className="rounded-2xl border border-teal-500/30 bg-teal-50/60 dark:bg-teal-950/20 p-3.5 md:p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-teal-800 dark:text-teal-300 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
          <span>Luyện phản xạ cơ miệng · Đọc to câu chuẩn</span>
        </span>
        {phase === "success" && (
          <span className="inline-flex items-center gap-1 text-xs font-bold text-green-700 dark:text-green-400 bg-green-100 dark:bg-green-950/60 px-2.5 py-0.5 rounded-full">
            <CheckCircle2 className="w-3.5 h-3.5" /> Đã đọc chuẩn!
          </span>
        )}
      </div>

      <div className="text-base font-bold text-slate-900 dark:text-zinc-100 leading-snug break-words">
        {sentence}
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          data-own-enter
          onClick={() => handleSpeak(sentence, 0.95)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs font-semibold text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition active:scale-95 shadow-2xs"
          title="Nghe chuẩn"
        >
          <Volume2 className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
          <span>Nghe chuẩn</span>
        </button>

        <button
          type="button"
          data-own-enter
          onClick={() => handleSpeak(sentence, SLOW_RATE)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs font-semibold text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition active:scale-95 shadow-2xs"
          title="Nghe chậm để bắt rõ từng từ"
        >
          <Snail className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          <span>Nghe chậm</span>
        </button>

        {hasAsr ? (
          <button
            type="button"
            data-own-enter
            onClick={toggleMic}
            disabled={phase === "preparing" || phase === "checking"}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition active:scale-95 shadow-2xs ${
              phase === "listening"
                ? "bg-red-500 text-white animate-pulse"
                : phase === "preparing" || phase === "checking"
                  ? "bg-slate-500 text-white opacity-80"
                  : phase === "success"
                    ? "bg-green-600 text-white hover:bg-green-700"
                    : "bg-teal-700 hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-800 text-white"
            }`}
          >
            {phase === "listening" ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Đang nghe... (bấm để chấm)</span>
              </>
            ) : phase === "preparing" || phase === "checking" ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{phase === "preparing" ? "Đang bật mic..." : "Đang chấm..."}</span>
              </>
            ) : (
              <>
                <Mic className="w-3.5 h-3.5" />
                <span>{phase === "success" ? "Đọc lại lần nữa" : "Đọc cho máy nghe"}</span>
              </>
            )}
          </button>
        ) : null}

        {phase !== "success" && (
          <button
            type="button"
            data-own-enter
            onClick={selfConfirm}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-zinc-900 border border-teal-600/30 dark:border-teal-400/30 text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-900/30 text-xs font-semibold transition active:scale-95 shadow-2xs"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
            <span>Tự đọc to xong</span>
          </button>
        )}

        {phase === "success" && onContinue && (
          <button
            type="button"
            data-own-enter
            onClick={onContinue}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-teal-700 hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-800 text-white text-xs font-bold transition active:scale-95 shadow-2xs"
          >
            <span>Câu tiếp theo</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {msg && <p className="text-xs text-amber-800 dark:text-amber-300 pt-0.5">{msg}</p>}
      {heard && (
        <p className="text-xs text-slate-500 dark:text-zinc-400">
          Máy nghe được: <span className="italic font-semibold text-slate-700 dark:text-zinc-200">"{heard}"</span>
        </p>
      )}
    </div>
  );
}

function Feedback({
  task,
  outcome,
  hinted,
  canAccept,
  onAccept,
  onContinue,
  innerRef,
  lesson,
  onOpenLesson,
}: {
  task: GrammarTask;
  outcome: Outcome;
  hinted: boolean;
  canAccept: boolean;
  onAccept: () => void;
  onContinue?: () => void;
  innerRef: RefObject<HTMLDivElement>;
  /** The lesson of the question: its formulas are shown on a wrong answer */
  lesson: GrammarBookLesson | null;
  onOpenLesson?: (lessonId: string) => void;
}) {
  const ok = outcome.correct;
  const givenLabel = GIVEN_LABELS[task.format];
  const formula = lesson ? lessonFormulaText(lesson) : "";
  const lessonName = lesson ? lesson.titleVn || lesson.title : "";
  return (
    <div
      ref={innerRef}
      className={`rounded-2xl border p-4 md:p-5 space-y-3.5 ${
        ok
          ? "bg-green-50/70 dark:bg-green-500/10 border-green-200 dark:border-green-500/30 text-green-900 dark:text-green-100"
          : "bg-red-50/70 dark:bg-red-500/10 border-red-200 dark:border-red-500/30 text-red-900 dark:text-red-100"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-base font-bold">
          {ok ? <CheckCircle2 className="w-5 h-5 text-green-700 dark:text-green-400" /> : <XCircle className="w-5 h-5 text-red-600 dark:text-red-400" />}
          {outcome.selfAccepted
            ? "Mình thấy đúng (không tính điểm)"
            : ok
              ? "Chính xác!"
              : outcome.skipped
                ? "Bạn chưa biết câu này"
                : "Chưa đúng"}
        </span>
        {canAccept && (
          <button
            type="button"
            data-own-enter
            onClick={onAccept}
            className="min-h-11 rounded-full px-3 text-xs font-semibold text-teal-800 dark:text-teal-300 hover:bg-white/70 dark:hover:bg-black/20 flex items-center gap-1 transition-colors"
            title="Câu trả lời của bạn gần đúng. Ghi nhận là tự công nhận: không tính điểm và không ảnh hưởng lịch ôn. Xem hoặc xoá ở phần Ngữ pháp, mục công cụ."
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Mình thấy đúng (không tính điểm)
          </button>
        )}
      </div>

      {hinted && <p className="text-xs opacity-80">Bạn đã dùng gợi ý nên câu này sẽ được ôn lại.</p>}

      {!ok && task.format !== "self" && (
        <div className="space-y-1.5 text-sm break-words bg-white/80 dark:bg-black/25 rounded-xl p-3 border border-red-200/50 dark:border-red-900/30">
          {outcome.expected && (
            <p>
              <span className="font-bold text-green-700 dark:text-green-400">{task.format === "error" ? "Phần sai" : "Đáp án đúng"}:</span>{" "}
              <span className="font-semibold underline underline-offset-2">{outcome.expected}</span>
            </p>
          )}
          {givenLabel && outcome.given.trim() && (
            <p className="opacity-80">
              <span className="font-medium">{givenLabel}:</span> {outcome.given}
            </p>
          )}
        </div>
      )}

      {/* Formula & Rule Box */}
      {!ok && (formula || (lesson && onOpenLesson)) && (
        <div className="space-y-2 rounded-xl bg-white/80 dark:bg-black/30 p-3.5 border border-amber-200/60 dark:border-amber-900/40">
          {formula && (
            <div className="space-y-1">
              <div className="text-xs font-bold uppercase tracking-wide text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>Công thức cần nhớ{lessonName ? ` · ${lessonName}` : ""}</span>
              </div>
              <p className="text-sm font-mono font-medium leading-relaxed whitespace-pre-line break-words text-slate-800 dark:text-zinc-200">{formula}</p>
            </div>
          )}
          {lesson && onOpenLesson && (
            <button
              type="button"
              data-own-enter
              onClick={() => onOpenLesson(lesson.id)}
              className="min-h-10 text-xs font-bold text-teal-800 dark:text-teal-300 hover:underline flex items-center gap-1.5"
            >
              <BookOpen className="w-3.5 h-3.5" />
              Xem lại toàn bộ bài học & ví dụ →
            </button>
          )}
        </div>
      )}

      {/* Oral sentence practice area: Full Sentence with Audio & Mic */}
      {task.full && <SentenceOralPractice sentence={task.full} onContinue={onContinue} />}

      {/* Self graded answer */}
      {task.format === "self" && task.item.keyRaw && (
        <div className="rounded-xl bg-white/70 dark:bg-black/25 p-3">
          <FeedbackRow label="Đáp án sách">{task.item.keyRaw}</FeedbackRow>
        </div>
      )}

      {/* Vietnamese Meaning Box */}
      {task.vi && (
        <div className="rounded-xl bg-teal-50/70 dark:bg-teal-950/20 p-3 border border-teal-200/60 dark:border-teal-800/40 text-teal-950 dark:text-teal-200 space-y-0.5">
          <div className="text-xs font-bold uppercase tracking-wider text-teal-800 dark:text-teal-300 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
            <span>Nghĩa câu tiếng Việt</span>
          </div>
          <div className="text-sm leading-relaxed">{task.vi}</div>
        </div>
      )}

      {/* Pedagogical Explanation Box */}
      {task.explain && (
        <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/20 p-3 border border-amber-200/70 dark:border-amber-900/50 text-amber-950 dark:text-amber-200 space-y-0.5">
          <div className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
            <Lightbulb className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>Mẹo giáo viên & Giải thích ngữ pháp</span>
          </div>
          <div className="text-sm leading-relaxed whitespace-pre-line">{task.explain}</div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------
// One question

/** The set's instruction, word bank and passage above the question (read from the entry: a hint rebuilds the task) */
function QuestionContext({ entry }: { entry: SessionEntry }) {
  const words = entry.wordBank ?? [];
  if (!entry.instruction && words.length === 0 && !entry.passage) return null;
  return (
    <div className="space-y-3">
      {entry.instruction && (
        <p className="rounded-2xl bg-teal-50 dark:bg-teal-400/10 px-4 py-3 text-sm font-semibold text-teal-900 dark:text-teal-200 break-words">{entry.instruction}</p>
      )}
      {entry.passage && <Passage text={entry.passage} />}
      {words.length > 0 && (
        <div className="space-y-1.5">
          <div className={LABEL}>Từ cho sẵn</div>
          <div className="flex flex-wrap gap-1.5">
            {words.map((word, i) => (
              <span
                key={`${word}-${i}`}
                className="px-3 py-1 rounded-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-sm font-semibold text-slate-800 dark:text-zinc-100 break-words"
              >
                {word}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** The passage the questions are about; it can be folded away while the learner answers */
function Passage({ text }: { text: string }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
      <button
        type="button"
        data-own-enter
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full min-h-11 flex items-center justify-between gap-2 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400"
      >
        <span>Đoạn văn</span>
        <ChevronDown className={`w-4 h-4 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <p className="px-4 pb-4 text-sm leading-relaxed whitespace-pre-line break-words text-slate-800 dark:text-zinc-100">{text}</p>}
    </div>
  );
}

interface QuestionProps {
  entry: SessionEntry;
  task: GrammarTask;
  hinted: boolean;
  busy: boolean;
  onHint: (task: GrammarTask) => void;
  onNext: (result: NextResult) => void;
  onHide: () => void;
  onFinishEarly: () => void;
  onOpenLesson?: (lessonId: string) => void;
}

function Question({ entry, task, hinted, busy, onHint, onNext, onHide, onFinishEarly, onOpenLesson }: QuestionProps) {
  const [values, setValues] = useState<string[]>(() => initialValues(task));
  const [placed, setPlaced] = useState<number[]>([]);
  // The word bank keeps an empty slot for each word taken and the answer box is as tall as the bank: nothing moves
  const [bankRef, bankHeight] = useBoxHeight<HTMLDivElement>();
  // A tapped word glides between the bank and the answer (keys "t<i>": the answer side, "b<i>": the bank side, so
  // the bank's own button never takes the glide meant for the answer); the words after one taken out slide back
  const flip = useFlip();
  const [picked, setPicked] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [confirmHide, setConfirmHide] = useState(false);
  const [lesson, setLesson] = useState<GrammarBookLesson | null>(null);
  const firstField = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});

  const answered = outcome !== null;
  const tiles = task.tiles ?? [];
  const isTiles = task.format === "order" || task.format === "translate";
  const isOptions = task.format === "choice" || task.format === "pick_sentence";
  const tone: Tone = !outcome ? "idle" : outcome.correct ? "ok" : "bad";

  // The lesson's formulas and link, only when there is something to review (a wrong answer)
  const lessonId = entry.lessonIds[0] ?? "";
  const reviewing = !!outcome && !outcome.correct;
  useEffect(() => {
    if (!reviewing || !lessonId) return;
    let cancelled = false;
    getBookLesson(lessonId)
      .then((found) => {
        if (!cancelled) setLesson(found);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [reviewing, lessonId]);

  useEffect(() => {
    const el = firstField.current;
    if (!el) return;
    el.focus();
    const end = el.value.length;
    try {
      el.setSelectionRange(end, end);
    } catch {
      // some input types do not support selection
    }
  }, []);

  useEffect(() => {
    if (outcome) feedbackRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [outcome !== null]);

  const easierFormat = useMemo(() => {
    if (task.format !== "type" && task.format !== "error") return null;
    const available = availableFormats(task.item, task.setType);
    return EASIER_FORMATS.find((f) => available.includes(f)) ?? null;
  }, [task]);
  const canHint = !answered && !hinted && easierFormat !== null;

  const startText = task.blanks === 0 ? startingText(task.given) : "";
  const emptyAccepted = task.blanks > 0 && task.answers.some((a) => a.some((x) => !x.trim()));
  const typedSomething =
    task.blanks > 0 ? values.some((v) => v.trim()) : !!values[0]?.trim() && values[0].trim() !== startText.trim();
  const canCheck = task.format === "type" ? typedSomething || emptyAccepted : isTiles ? placed.length > 0 : false;

  // Typed blanks that are wrong; after "Mình chưa biết" every blank counts as wrong
  const wrongTyped =
    task.format === "type" && outcome ? (outcome.skipped ? task.answers.map((_, i) => i) : wrongBlanks(task, values)) : [];
  // Offered only for a wrong typed answer that is close to an accepted one, every wrong blank filled in
  const canAccept =
    !!outcome &&
    !outcome.correct &&
    !outcome.skipped &&
    task.format === "type" &&
    wrongTyped.length > 0 &&
    wrongTyped.every((i) => isNearMiss(values[i] ?? "", task.answers[i] ?? []));
  const canGiveUp = !answered && task.format === "type";

  const answerWith = (response: TaskResponse) => {
    if (outcome) return;
    setOutcome(checkTask(task, response));
  };

  const check = () => {
    if (outcome || !canCheck) return;
    if (task.format === "type") answerWith({ kind: "typed", values });
    else if (isTiles) answerWith({ kind: "tiles", tiles: placed.map((i) => tiles[i] ?? "") });
  };

  /** "Mình chưa biết": a miss with the answer shown, whatever is typed */
  const giveUp = () => {
    if (outcome || task.format !== "type") return;
    setConfirmHide(false);
    setOutcome({ correct: false, given: "", expected: expectedAnswerText(task), skipped: true });
  };

  /**
   * "Mình thấy đúng": shown as right for this answer only, not counted (see Run) and not saved as an accepted
   * answer, so the same slip is not graded right next time
   */
  const acceptAsCorrect = () => {
    if (!outcome || !canAccept) return;
    setOutcome({ ...outcome, correct: true, selfAccepted: true });
  };

  const useHint = () => {
    if (!easierFormat) return;
    onHint(buildTask(task.item, task.setType, easierFormat));
  };

  const next = () => {
    if (!outcome || busy) return;
    onNext({ correct: outcome.correct, given: outcome.given, skipped: outcome.skipped, selfAccepted: outcome.selfAccepted });
  };

  // Auto-advance for multiple-choice grammar questions when correct so the user doesn't have to tap "Tiếp tục"
  useEffect(() => {
    if (outcome?.correct && (task.format === "choice" || task.format === "pick_sentence") && !busy) {
      const t = setTimeout(() => {
        onNext({ correct: outcome.correct, given: outcome.given, skipped: outcome.skipped, selfAccepted: outcome.selfAccepted });
      }, 850);
      return () => clearTimeout(t);
    }
  }, [outcome, task.format, busy, onNext]);

  const pickOption = (index: number) => {
    if (outcome) return;
    setPicked(index);
    answerWith({ kind: "option", index });
  };

  const pickToken = (index: number) => {
    if (outcome) return;
    setPicked(index);
    answerWith({ kind: "token", index });
  };

  // Always the latest closure, so the window listener is registered once
  keyHandler.current = (e: KeyboardEvent) => {
    if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.target instanceof HTMLElement ? e.target : null;
    const inText = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA");

    if (e.key === "Enter") {
      if (e.repeat || el?.closest("[data-own-enter]")) return;
      if (e.shiftKey && inText) return;
      if (answered) {
        e.preventDefault();
        next();
      } else if (task.format === "self" && !revealed) {
        e.preventDefault();
        setRevealed(true);
      } else if (canCheck) {
        e.preventDefault();
        check();
      }
      return;
    }

    if (!answered && isOptions && !inText && /^[1-9]$/.test(e.key)) {
      const index = Number(e.key) - 1;
      if (index < (task.options?.length ?? 0)) {
        e.preventDefault();
        pickOption(index);
      }
    }
  };

  useEffect(() => {
    const listener = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  // --- Pieces -----------------------------------------------------------------------------------------

  const promptClass = "text-lg font-semibold leading-9 text-slate-900 dark:text-zinc-100 whitespace-pre-line break-words";

  const givenLine = task.given && !(task.format === "type" && task.blanks === 0) && task.format !== "translate" && task.format !== "error" && (
    <p className="text-sm text-slate-500 dark:text-zinc-400">
      Bắt đầu bằng: <span className="font-semibold">{task.given}</span>
    </p>
  );

  // "box": in the answer box, the size of the bank's tiles (a word does not shrink when it moves); "inline": in the
  // blank of the sentence
  const chip = (tile: string, key: string | number, tileIndex: number, onClick: () => void, size: "box" | "inline") => (
    <button
      key={key}
      ref={flip.land(`t${tileIndex}`)}
      data-flip={tileIndex}
      type="button"
      disabled={answered}
      onClick={(e) => {
        e.currentTarget.parentElement
          ?.querySelectorAll<HTMLElement>("[data-flip]")
          .forEach((el) => flip.capture(`t${el.dataset.flip}`, el));
        flip.capture(`b${tileIndex}`, e.currentTarget);
        onClick();
      }}
      className={`${TILE_SHAPE} ${
        size === "box" ? "min-h-11 px-3.5 py-2 rounded-xl border border-teal-200 dark:border-teal-800 text-base" : "min-h-9 px-3 py-1 rounded-full text-sm"
      } bg-teal-50 dark:bg-teal-400/10 text-teal-800 dark:text-teal-200 font-semibold hover:bg-red-50 dark:hover:bg-red-500/10 disabled:hover:bg-teal-50 dark:disabled:hover:bg-teal-400/10 transition-colors`}
      title={answered ? undefined : "Bấm để bỏ từ này"}
    >
      {tile}
    </button>
  );

  const placedChips = (size: "box" | "inline") =>
    placed.map((ti, pos) => chip(tiles[ti] ?? "", `${pos}-${ti}`, ti, () => setPlaced((prev) => prev.filter((_, p) => p !== pos)), size));

  const renderOptionsBody = () => {
    const options = task.options ?? [];
    const short = task.format === "choice" && options.every((o) => o.length <= 24);
    const optionSlot = (i: number) => {
      if (!outcome) return <Slot>____</Slot>;
      const parts = task.blanks === 1 ? [outcome.given] : outcome.given.split(COMBO_SEPARATOR);
      return <Slot tone={tone}>{parts.length === task.blanks && parts[i] ? parts[i] : "____"}</Slot>;
    };
    return (
      <>
        <p className={promptClass}>
          <PromptText prompt={task.prompt} underline={task.underline} renderBlank={optionSlot} />
        </p>
        {givenLine}
        <div className={`grid gap-2.5 ${short ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
          {options.map((option, i) => {
            const isCorrect = i === task.correctOption;
            const isPicked = i === picked;
            let style = "border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-800 dark:text-zinc-100 hover:border-teal-600 dark:hover:border-teal-500 hover:bg-teal-50/50 dark:hover:bg-teal-400/10";
            if (answered) {
              if (isCorrect) style = "border-green-600 bg-green-50 dark:bg-green-500/10 text-green-900 dark:text-green-100";
              else if (isPicked) style = "border-red-500 bg-red-50 dark:bg-red-500/10 text-red-900 dark:text-red-100";
              else style = "border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-400 dark:text-zinc-400";
            }
            return (
              <button
                key={i}
                type="button"
                disabled={answered}
                onClick={() => pickOption(i)}
                className={`min-h-14 px-4 py-3 rounded-2xl border-2 text-base font-semibold text-left flex items-start gap-3 transition-colors ${style}`}
              >
                <span className="shrink-0 mt-0.5 w-6 h-6 rounded-full bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400 text-xs font-bold flex items-center justify-center">
                  {i + 1}
                </span>
                <span className="min-w-0 break-words leading-6">{option}</span>
              </button>
            );
          })}
        </div>
      </>
    );
  };

  const renderTypeBody = () => {
    if (task.blanks > 0) {
      return (
        <>
          <p className={promptClass}>
            <PromptText
              prompt={task.prompt}
              underline={task.underline}
              renderBlank={(i) => {
                const state: Tone = !outcome ? "idle" : outcome.selfAccepted || !wrongTyped.includes(i) ? "ok" : "bad";
                const value = values[i] ?? "";
                return (
                  <input
                    type="text"
                    ref={i === 0 ? (firstField as RefObject<HTMLInputElement>) : undefined}
                    readOnly={answered}
                    value={value}
                    onChange={(e) => setValues((prev) => prev.map((v, k) => (k === i ? e.target.value : v)))}
                    autoComplete="off"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    data-gramm="false"
                    data-enable-grammarly="false"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    data-form-type="other"
                    aria-label={`Ô trống ${i + 1}`}
                    style={{ width: `${Math.min(40, Math.max(10, value.length + 3))}ch`, maxWidth: "100%" }}
                    className={`inline-block align-middle h-10 mx-1 px-2 rounded-xl border-2 text-base font-semibold text-center text-slate-900 dark:text-zinc-100 bg-white dark:bg-zinc-950 focus:outline-none ${
                      state === "idle"
                        ? "border-slate-300 dark:border-zinc-700 focus:border-teal-600 dark:focus:border-teal-500"
                        : state === "ok"
                          ? "border-green-500"
                          : "border-red-500"
                    }`}
                  />
                );
              }}
            />
          </p>
          {givenLine}
        </>
      );
    }
    return (
      <>
        <p className={promptClass}>
          <Seg text={task.prompt} underline={task.underline} />
        </p>
        <textarea
          ref={firstField as RefObject<HTMLTextAreaElement>}
          readOnly={answered}
          rows={3}
          value={values[0] ?? ""}
          onChange={(e) => setValues([e.target.value])}
          placeholder="Gõ cả câu vào đây..."
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          data-gramm="false"
          data-enable-grammarly="false"
          data-lpignore="true"
          data-1p-ignore="true"
          data-form-type="other"
          aria-label="Câu trả lời"
          className={`w-full px-4 py-3 rounded-2xl border-2 text-base font-semibold leading-relaxed text-slate-900 dark:text-zinc-100 bg-white dark:bg-zinc-950 focus:outline-none resize-none ${
            tone === "idle" ? "border-slate-300 dark:border-zinc-700 focus:border-teal-600 dark:focus:border-teal-500" : tone === "ok" ? "border-green-500" : "border-red-500"
          }`}
        />
        <p className="desktop-only text-xs text-slate-500 dark:text-zinc-400">Enter để kiểm tra · Shift+Enter để xuống dòng</p>
      </>
    );
  };

  const renderTilesBody = () => {
    const intoBlank = !!task.tilesIntoBlank;
    const placedSet = new Set(placed);
    return (
      <>
        {task.format === "translate" && <div className={LABEL}>Dịch sang tiếng Anh</div>}
        {task.format === "order" && <div className={LABEL}>{intoBlank ? "Ghép các từ vào chỗ trống" : "Sắp xếp các từ thành câu đúng"}</div>}
        <p className={promptClass}>
          <PromptText
            prompt={task.prompt}
            underline={task.underline}
            renderBlank={() => (intoBlank ? <Slot tone={tone}>{placed.length > 0 ? placedChips("inline") : "____"}</Slot> : <Slot>____</Slot>)}
          />
        </p>
        {givenLine}
        {!intoBlank && (
          <div
            style={bankHeight ? { minHeight: bankHeight } : undefined}
            className={`min-h-14 p-2.5 rounded-2xl border-2 border-dashed flex flex-wrap items-center content-start gap-1.5 ${TONE_BOX[tone]}`}
          >
            {placed.length === 0 ? (
              <span className="text-sm text-slate-500 dark:text-zinc-400">Chạm vào các từ bên dưới để ghép câu...</span>
            ) : (
              placedChips("box")
            )}
          </div>
        )}
        <div
          ref={bankRef}
          className="flex flex-wrap gap-1.5 justify-center p-2.5 rounded-2xl bg-slate-50 dark:bg-zinc-950/40 border-2 border-slate-100 dark:border-zinc-800"
        >
          {tiles.map((tile, i) => (
            <button
              key={i}
              ref={flip.land(`b${i}`)}
              type="button"
              disabled={answered || placedSet.has(i)}
              onClick={(e) => {
                flip.capture(`t${i}`, e.currentTarget);
                setPlaced((prev) => (prev.includes(i) ? prev : [...prev, i]));
              }}
              className={`${TILE_SHAPE} min-h-11 px-3.5 py-2 rounded-xl border text-base font-semibold shadow-sm transition-colors ${
                placedSet.has(i)
                  ? "border-dashed border-slate-200 dark:border-zinc-800 bg-transparent text-transparent select-none shadow-none"
                  : "border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-800 dark:text-zinc-100 hover:border-teal-600 hover:bg-teal-50/50 dark:hover:bg-teal-400/10"
              }`}
            >
              {tile}
            </button>
          ))}
        </div>
        <div className="flex justify-end">
          <button type="button" disabled={answered || placed.length === 0} onClick={() => setPlaced([])} className={LINK_BTN}>
            <Eraser className="w-3.5 h-3.5" />
            Xoá
          </button>
        </div>
      </>
    );
  };

  const renderErrorBody = () => {
    const [from, to] = task.errorSpan ?? [-1, -1];
    return (
      <>
        <div className={LABEL}>Chạm vào phần sai trong câu</div>
        <div className="flex flex-wrap gap-1.5">
          {(task.errorTokens ?? []).map((token, i) => {
            const inSpan = i >= from && i <= to;
            let style = "border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-800 dark:text-zinc-100 hover:border-teal-600 hover:bg-teal-50/50 dark:hover:bg-teal-400/10";
            if (answered) {
              style = inSpan
                ? "border-red-500 bg-red-50 dark:bg-red-500/10 text-red-800 dark:text-red-200"
                : "border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-500 dark:text-zinc-400";
              if (picked === i && !inSpan) style += " ring-2 ring-amber-400";
            }
            return (
              <button
                key={i}
                type="button"
                disabled={answered}
                onClick={() => pickToken(i)}
                className={`min-h-11 px-3 py-2 rounded-xl border text-base font-semibold transition-colors break-words ${style}`}
              >
                {token}
              </button>
            );
          })}
        </div>
        {answered && task.errorFix && (
          <p className="text-sm text-slate-700 dark:text-zinc-200">
            Sửa thành: <span className="font-bold text-green-700 dark:text-green-400">{task.errorFix}</span>
          </p>
        )}
      </>
    );
  };

  const renderSelfBody = () => (
    <>
      <p className={promptClass}>
        <PromptText prompt={task.prompt} underline={task.underline} renderBlank={() => <Slot>____</Slot>} />
      </p>
      {givenLine}
      {!answered && (
        <>
          <p className="text-sm text-slate-500 dark:text-zinc-400">Tự làm câu này, rồi xem đáp án và tự chấm.</p>
          {!revealed ? (
            <button type="button" onClick={() => setRevealed(true)} className={SECONDARY_BTN}>
              Xem đáp án
            </button>
          ) : (
            <div className="space-y-3">
              <div className="rounded-2xl border border-teal-200 dark:border-teal-400/20 bg-teal-50 dark:bg-teal-400/10 p-4 space-y-1.5">
                {task.full ? (
                  <p className="text-sm font-semibold text-slate-900 dark:text-white break-words">{task.full}</p>
                ) : (
                  !task.item.keyRaw && <p className="text-sm text-slate-500 dark:text-zinc-400">Sách không có đáp án mẫu cho câu này.</p>
                )}
                {task.item.keyRaw && (
                  <p className="text-sm text-slate-700 dark:text-zinc-300 break-words whitespace-pre-line">
                    <span className="font-semibold">Đáp án sách:</span> {task.item.keyRaw}
                  </p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => answerWith({ kind: "self", correct: true })}
                  className="min-h-12 px-4 rounded-2xl border-2 border-green-600 text-green-800 dark:text-green-300 bg-green-50 dark:bg-green-500/10 text-base font-semibold hover:bg-green-100 dark:hover:bg-green-500/20 transition-colors"
                >
                  Mình làm đúng
                </button>
                <button
                  type="button"
                  onClick={() => answerWith({ kind: "self", correct: false })}
                  className="min-h-12 px-4 rounded-2xl border-2 border-red-500 text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-500/10 text-base font-semibold hover:bg-red-100 dark:hover:bg-red-500/20 transition-colors"
                >
                  Mình làm sai
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </>
  );

  let body: ReactNode;
  if (isOptions) body = renderOptionsBody();
  else if (task.format === "type") body = renderTypeBody();
  else if (isTiles) body = renderTilesBody();
  else if (task.format === "error") body = renderErrorBody();
  else body = renderSelfBody();

  const showCheck = !answered && (task.format === "type" || isTiles);

  return (
    <div className="space-y-4">
      <QuestionContext entry={entry} />
      <div className={CARD}>{body}</div>

      {outcome && (
        <Feedback
          task={task}
          outcome={outcome}
          hinted={hinted}
          canAccept={canAccept}
          onAccept={acceptAsCorrect}
          onContinue={next}
          innerRef={feedbackRef}
          lesson={lesson}
          onOpenLesson={onOpenLesson}
        />
      )}

      {confirmHide && !answered && (
        <div role="group" aria-label="Xác nhận ẩn câu" className="flex flex-col gap-3 rounded-2xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-red-900 dark:text-red-200">Câu này bị lỗi? Mình sẽ ẩn nó khỏi bài tập và ôn tập. Bạn có thể hoàn tác ngay sau đó.</p>
          <div className="flex shrink-0 gap-2">
            <button type="button" data-own-enter disabled={busy} onClick={onHide} className="min-h-11 px-4 rounded-2xl border border-red-200 dark:border-red-500/40 bg-white dark:bg-transparent text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-500/10 text-sm font-semibold transition-colors disabled:opacity-50">
              Ẩn câu này
            </button>
            <button type="button" data-own-enter onClick={() => setConfirmHide(false)} className={SECONDARY_BTN + " !min-h-11 !text-sm"}>
              Thôi
            </button>
          </div>
        </div>
      )}

      <div className="space-y-3">
        {answered ? (
          outcome?.correct && (task.format === "choice" || task.format === "pick_sentence") ? null : (
            <button type="button" disabled={busy} onClick={next} className={PRIMARY_BTN}>
              <span>Tiếp tục</span>
              <span className="text-sm opacity-90 font-normal">
                {outcome?.correct ? "(đã ghi nhận tiến độ)" : "(gặp lại ở cuối bài)"}
              </span>
              <span className="desktop-only font-mono text-xs">↵</span>
            </button>
          )
        ) : showCheck ? (
          <button type="button" disabled={!canCheck} onClick={check} className={PRIMARY_BTN}>
            Kiểm tra
          </button>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          {canHint && (
            <button
              type="button"
              data-own-enter
              onClick={useHint}
              className="min-h-11 px-4 rounded-full border border-amber-300 dark:border-amber-500/50 bg-amber-50/90 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-900/50 text-amber-900 dark:text-amber-200 text-xs font-bold transition-all active:scale-98 flex items-center gap-1.5 shadow-2xs"
              title="Chuyển sang dạng xếp thẻ từ hoặc trắc nghiệm (không cần gõ bàn phím)"
            >
              <Lightbulb className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>{task.format === "type" ? "Đổi sang xếp thẻ từ" : "Gợi ý dạng dễ hơn"}</span>
            </button>
          )}
          {canGiveUp && (
            <button
              type="button"
              data-own-enter
              disabled={busy}
              onClick={giveUp}
              className="min-h-11 px-3.5 rounded-full border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors flex items-center gap-1.5 disabled:opacity-50"
              title="Xem đáp án của câu này (tính là sai)"
            >
              <CircleHelp className="w-3.5 h-3.5" />
              Mình chưa biết — xem đáp án
            </button>
          )}
          {!confirmHide && (
            <button
              type="button"
              data-own-enter
              disabled={busy}
              onClick={() => setConfirmHide(true)}
              className={LINK_BTN}
              title="Câu này sai hoặc khó hiểu? Ẩn nó khỏi bài tập và ôn tập"
            >
              <EyeOff className="w-3.5 h-3.5" />
              Báo câu này bị lỗi
            </button>
          )}
          <button type="button" data-own-enter disabled={busy} onClick={onFinishEarly} className={LINK_BTN} title="Dừng ở đây và xem kết quả các câu đã làm">
            <Flag className="w-3.5 h-3.5" />
            Kết thúc sớm
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------
// A run through a list of entries

interface RunProps {
  entries: SessionEntry[];
  mode: GrammarSessionMode;
  title: string;
  subtitle?: string;
  onExit: () => void;
  onComplete: (results: RunResult[], early: boolean) => void | Promise<void>;
  onOpenLesson?: (lessonId: string) => void;
}

function Run({ entries, mode, title, subtitle, onExit, onComplete, onOpenLesson }: RunProps) {
  // Hidden questions leave the queue at once; "Hoàn tác" puts the last one back right after the current question
  const [queue, setQueue] = useState<SessionEntry[]>(entries);
  const [index, setIndex] = useState(0);
  // Bumped whenever the question changes, so the question's own state (typed text, feedback) starts fresh
  const [step, setStep] = useState(0);
  const [hintTask, setHintTask] = useState<GrammarTask | null>(null);
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState<SessionEntry | null>(null);
  const busyRef = useRef(false);
  const resultsRef = useRef<RunResult[]>([]);
  // The reminder popup must not open over this run and ask the same lessons (the flashcard sessions' flag;
  // refreshed on each answer, it goes stale by itself if the window is left)
  useEffect(() => {
    setMainSessionActive(true);
    return () => setMainSessionActive(false);
  }, []);

  const entry = queue[index];
  // Never reached in practice (the run ends before the index passes the queue); kept so a render cannot crash
  if (!entry) return null;
  const task = hintTask ?? entry.task;

  const guarded = async (work: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await work();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const finish = async (early: boolean) => {
    await onComplete([...resultsRef.current], early);
  };

  const advance = async () => {
    if (index + 1 >= queue.length) {
      await finish(false);
      return;
    }
    setHintTask(null);
    setUndo(null);
    setStep((s) => s + 1);
    setIndex(index + 1);
  };

  const handleNext = ({ correct, given, skipped, selfAccepted }: NextResult) =>
    guarded(async () => {
      const hinted = hintTask !== null;
      setMainSessionActive(true);
      try {
        await recordGrammarAnswer({ ...entry, task }, correct, { mode, hinted, given, skipped, selfAccepted });
      } catch (err) {
        console.warn("[GrammarPlayer] could not record the answer", err);
      }
      // A right answer after a hint is right: only the question's own ladder treats it as a miss (it comes back sooner)
      resultsRef.current.push({ entry, correct, hinted, selfAccepted });
      await advance();
    });

  const handleHide = () =>
    guarded(async () => {
      const hidden = entry;
      hideItem(hidden.task.itemKey);
      const rest = queue.filter((_, k) => k !== index);
      // Hiding the last question ends the run: the queue stays as it is until the summary replaces this screen
      if (index >= rest.length) {
        await finish(false);
        return;
      }
      setQueue(rest);
      setHintTask(null);
      setUndo(hidden);
      setStep((s) => s + 1);
    });

  const undoHide = () => {
    if (!undo) return;
    unhideItem(undo.task.itemKey);
    setQueue((q) => [...q.slice(0, index + 1), undo, ...q.slice(index + 1)]);
    setUndo(null);
  };

  const finishEarly = () => {
    if (busyRef.current) return;
    // Nothing answered yet: there is no result to show, just leave
    if (resultsRef.current.length === 0) {
      onExit();
      return;
    }
    void guarded(async () => {
      await finish(true);
    });
  };

  return (
    <div className="max-w-2xl mx-auto w-full space-y-4 pb-6">
      <PlayerHeader
        title={title}
        subtitle={subtitle}
        onExit={onExit}
        progress={{ index, total: queue.length }}
        badge={FORMAT_LABELS[task.format]}
      />
      {undo && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-4 py-1">
          <span className="text-sm text-slate-600 dark:text-zinc-300">Đã ẩn câu trước. Hoàn tác nếu bạn ẩn nhầm.</span>
          <button
            type="button"
            data-own-enter
            onClick={undoHide}
            className="min-h-11 flex items-center gap-1 px-2 text-sm font-semibold text-teal-700 dark:text-teal-300 hover:underline"
          >
            <Undo2 className="w-3.5 h-3.5" />
            Hoàn tác
          </button>
        </div>
      )}
      <Question
        key={`${step}:${hintTask ? "hint" : "plain"}`}
        entry={entry}
        task={task}
        hinted={hintTask !== null}
        busy={busy}
        onHint={setHintTask}
        onNext={handleNext}
        onHide={handleHide}
        onFinishEarly={finishEarly}
        onOpenLesson={onOpenLesson}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Summary and empty state

function EmptyState({ title, subtitle, onExit }: { title: string; subtitle?: string; onExit: () => void }) {
  return (
    <div className="max-w-2xl mx-auto w-full space-y-4">
      <PlayerHeader title={title} subtitle={subtitle} onExit={onExit} />
      <div className={`${CARD} text-center`}>
        <p className="text-base font-semibold text-slate-700 dark:text-zinc-200">Chưa có câu nào phù hợp</p>
        <button type="button" onClick={onExit} className={PRIMARY_BTN}>
          Đóng
        </button>
      </div>
    </div>
  );
}

/** The things of the day a grammar run belongs to */
const FLOW_TASKS: readonly TodayTaskId[] = ["grammar", "weakGrammar"];

function Summary({
  results,
  title,
  retry,
  early,
  onRetry,
  onExit,
  onOpenLesson,
}: {
  results: RunResult[];
  title: string;
  retry: boolean;
  early: boolean;
  onRetry: () => void;
  onExit: () => void;
  onOpenLesson?: (lessonId: string) => void;
}) {
  const flowCurrent = useDayFlow().current;
  const inFlow = !!flowCurrent && FLOW_TASKS.includes(flowCurrent);
  // Answers the learner marked "tự công nhận" are noted but never counted
  const scored = results.filter((r) => !r.selfAccepted);
  const selfCount = results.length - scored.length;
  const correctCount = scored.filter((r) => r.correct).length;
  const percent = scored.length > 0 ? Math.round((correctCount / scored.length) * 100) : null;
  const missed = scored.filter((r) => !r.correct);
  const scoreColor =
    percent === null
      ? "text-slate-400 dark:text-zinc-400"
      : percent >= 80
        ? "text-green-700 dark:text-green-400"
        : percent >= 50
          ? "text-amber-700 dark:text-amber-400"
          : "text-red-600 dark:text-red-400";

  // The soonest review among the lessons this run used ("Ôn lại sau X ngày")
  const lessonIds = [...new Set(results.flatMap((r) => r.entry.lessonIds))];
  const reviews = lessonIds.map((id) => getLessonNextReview(id)).filter((r): r is { date: Date; days: number } => r !== null);
  const soonestDays = reviews.length > 0 ? Math.min(...reviews.map((r) => r.days)) : null;
  // The lesson to read again: the first one with a missed answer
  const focusLesson = missed[0]?.entry.lessonIds[0] ?? lessonIds[0];

  return (
    <div className="max-w-2xl mx-auto w-full space-y-4 pb-6">
      <PlayerHeader title={retry ? `${title} · Làm lại câu sai` : title} onExit={onExit} />
      <div className={`${CARD} text-center`}>
        <div className={`text-5xl font-extrabold tabular-nums ${scoreColor}`}>{percent === null ? "—" : `${percent}%`}</div>
        <p className="text-sm text-slate-600 dark:text-zinc-300">
          {percent === null ? "Chưa có câu nào được tính điểm" : `${correctCount}/${scored.length} câu đúng`}
        </p>
        {early && <p className="text-xs text-slate-500 dark:text-zinc-400">Bạn đã kết thúc sớm, nên chưa làm hết các câu.</p>}
        {selfCount > 0 && <p className="text-xs text-slate-500 dark:text-zinc-400">{selfCount} câu bạn tự công nhận, không tính điểm.</p>}
        {soonestDays !== null && (
          <p className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-teal-700 dark:text-teal-300">
            <Clock className="w-3.5 h-3.5" />
            {soonestDays <= 0 ? "Ôn lại hôm nay" : `Ôn lại sau ${soonestDays} ngày`}
          </p>
        )}
      </div>

      {percent !== null && percent < GRAMMAR_PASS_SCORE && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-amber-900 dark:text-amber-200">Nên đọc lại phần lý thuyết trước khi làm tiếp.</p>
          {onOpenLesson && focusLesson && (
            <button type="button" onClick={() => onOpenLesson(focusLesson)} className={`${SECONDARY_BTN} sm:w-auto shrink-0`}>
              <BookOpen className="w-4 h-4" />
              Đọc lại bài
            </button>
          )}
        </div>
      )}

      {missed.length > 0 && (
        <div className={CARD}>
          <div className={LABEL}>Câu cần xem lại ({missed.length})</div>
          <ul className="space-y-2">
            {missed.map((r, i) => (
              <li
                key={`${r.entry.task.itemKey}-${i}`}
                className="rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-3 py-2.5 text-sm text-slate-800 dark:text-zinc-100 break-words"
              >
                {r.entry.task.full || r.entry.task.prompt}
                {r.hinted && <span className="ml-2 text-xs text-amber-700 dark:text-amber-400">(dùng gợi ý)</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-3">
        {/* In the day's flow: straight on to the next thing of the day (nothing when the run was cut short) */}
        {!early && !retry && <DayFlowNext task={FLOW_TASKS} />}
        {missed.length > 0 && (
          <button type="button" onClick={onRetry} className={`${SECONDARY_BTN} w-full`}>
            <RotateCcw className="w-4 h-4" />
            Làm lại câu sai
          </button>
        )}
        <button type="button" onClick={onExit} className={inFlow && !early && !retry ? `${SECONDARY_BTN} w-full` : PRIMARY_BTN}>
          Đóng
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------

export default function GrammarPlayer({ entries, mode, title, subtitle, onFinish, onExit, onOpenLesson }: GrammarPlayerProps) {
  const [run, setRun] = useState<{ id: number; entries: SessionEntry[]; retry: boolean }>({ id: 0, entries, retry: false });
  const [summary, setSummary] = useState<{ results: RunResult[]; early: boolean } | null>(null);
  const finishedRef = useRef(false);

  // Start over only when the parent really hands over different questions, not on a new array identity
  const signature = useMemo(() => entries.map((e) => `${e.task.itemKey}:${e.task.format}`).join("|"), [entries]);
  const lastSignature = useRef(signature);
  useEffect(() => {
    if (lastSignature.current === signature) return;
    lastSignature.current = signature;
    finishedRef.current = false;
    setSummary(null);
    setRun((prev) => ({ id: prev.id + 1, entries, retry: false }));
  }, [signature, entries]);

  const handleComplete = async (results: RunResult[], early: boolean) => {
    if (!run.retry && !finishedRef.current) {
      finishedRef.current = true;
      try {
        // Answers the learner marked "tự công nhận" never reach the caller
        await onFinish(
          results.filter((r) => !r.selfAccepted).map(({ entry, correct }) => ({ entry, correct })),
          { early }
        );
      } catch (err) {
        console.warn("[GrammarPlayer] onFinish failed", err);
      }
    }
    setSummary({ results, early });
  };

  const retryMissed = () => {
    if (!summary) return;
    const missed = summary.results
      .filter((r) => !r.correct)
      .map(({ entry }) => ({ ...entry, task: buildTask(entry.task.item, entry.task.setType, entry.task.format) }));
    if (missed.length === 0) return;
    setSummary(null);
    setRun((prev) => ({ id: prev.id + 1, entries: missed, retry: true }));
  };

  if (run.entries.length === 0 || (summary && summary.results.length === 0)) {
    return <EmptyState title={title} subtitle={subtitle} onExit={onExit} />;
  }

  if (summary) {
    return (
      <Summary
        results={summary.results}
        early={summary.early}
        title={title}
        retry={run.retry}
        onRetry={retryMissed}
        onExit={onExit}
        onOpenLesson={onOpenLesson}
      />
    );
  }

  return (
    <Run
      key={run.id}
      entries={run.entries}
      mode={run.retry ? "retry" : mode}
      title={run.retry ? `${title} · Làm lại câu sai` : title}
      subtitle={subtitle}
      onExit={onExit}
      onComplete={handleComplete}
      onOpenLesson={onOpenLesson}
    />
  );
}
