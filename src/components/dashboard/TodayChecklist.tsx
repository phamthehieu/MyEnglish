import { useEffect, useState } from "react";
import { AlarmClock, ArrowRight, AudioLines, BookOpen, Check, Flame, Footprints, GraduationCap, RotateCcw, Target, Zap } from "lucide-react";
import { getLocalDateString } from "@/services/streak";
import { Button, Card, Badge, ProgressBar } from "../ui/kit";
import { CountUp, DrawCheck } from "../ui/Motion";
import { useSimpleMode } from "../Jargon";
import type { TodayTask, TodayTaskId } from "./todayPlan";

/**
 * sessionStorage (this app session only, never localStorage): the things of the day this list last showed as not
 * done. One of them shown done later "just turned done": its check draws, its row lights up and the count climbs,
 * once. A thing already done the first time the list is seen (or loaded later already done) is not celebrated.
 */
const OPEN_TASKS_KEY = "myenglish_today_open_tasks";

function readOpenTasks(day: string): string[] {
  try {
    const raw = sessionStorage.getItem(OPEN_TASKS_KEY);
    const saved = raw ? (JSON.parse(raw) as { day?: unknown; ids?: unknown }) : null;
    return saved?.day === day && Array.isArray(saved.ids) ? saved.ids.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function saveOpenTasks(day: string, ids: string[]) {
  try {
    sessionStorage.setItem(OPEN_TASKS_KEY, JSON.stringify({ day, ids }));
  } catch {}
}

const idsOf = (key: string) => (key ? key.split("|") : []);

const TASK_ICON: Record<TodayTaskId, typeof BookOpen> = {
  speaking: Footprints,
  talkReview: RotateCcw,
  vocab: BookOpen,
  vocabReview: BookOpen,
  vocabNew: BookOpen,
  weakGrammar: Target,
  grammar: GraduationCap,
  pronunciation: AudioLines,
  reflex: Zap,
};

const TASK_SKILL_COLOR: Record<TodayTaskId, string> = {
  speaking: "bg-skill-speak-soft text-skill-speak-fg",
  talkReview: "bg-skill-speak-soft text-skill-speak-fg",
  vocab: "bg-skill-vocab-soft text-skill-vocab-fg",
  vocabReview: "bg-skill-vocab-soft text-skill-vocab-fg",
  vocabNew: "bg-skill-vocab-soft text-skill-vocab-fg",
  weakGrammar: "bg-skill-grammar-soft text-skill-grammar-fg",
  grammar: "bg-skill-grammar-soft text-skill-grammar-fg",
  pronunciation: "bg-skill-sound-soft text-skill-sound-fg",
  reflex: "bg-streak-soft text-streak-fg",
};

/** What the main button says for the first thing not done yet */
function primaryLabel(task: TodayTask, first: boolean): string {
  if (task.id === "vocab") return `Học hôm nay (~${task.minutes} phút)`;
  if (task.id === "vocabReview") return `${first ? "Bắt đầu" : "Tiếp"}: ôn từ đến hạn (~${task.minutes} phút)`;
  if (task.id === "vocabNew") return `${first ? "Bắt đầu" : "Tiếp"}: học từ mới (~${task.minutes} phút)`;
  if (task.id === "speaking") return `${first ? "Bắt đầu" : "Tiếp"}: lộ trình nói (~${task.minutes} phút)`;
  const what =
    task.id === "grammar"
      ? "1 bài ngữ pháp"
      : task.id === "pronunciation"
        ? "Phát âm"
        : task.id === "talkReview"
          ? task.title || "Ôn câu hội thoại"
          : task.id === "weakGrammar"
            ? "Ngữ pháp hay sai"
            : "Luyện phản xạ";
  return `${first ? "" : "Tiếp: "}${what} (~${task.minutes} phút)`;
}

interface TodayChecklistProps {
  tasks: TodayTask[];
  primary: TodayTask;
  /** Line above the list (e.g. the comeback plan) */
  heading: string;
  onRun: (task: TodayTask) => void;
  quickMode: "hidden" | "normal" | "urgent";
  onQuickStart: () => void;
  streak: number;
  /** Starts everything not done as one flow (the main button, when more than one thing is left) */
  onStartFlow?: () => void;
  /** A timed focus session on the words */
  onFocus?: () => void;
  focusMinutes?: number;
  /** The daily goal is reached: what is left on the list is extra, and the learner may stop */
  goalReached?: boolean;
  /** "Lượt ôn tới: 14:30, khoảng 6 thẻ" */
  nextReviewLine?: string;
  /** The day the list is for (local date): what was seen open is remembered for this day only */
  day?: string;
}

/**
 * Today as a short list, each thing with its status, its minutes and a way straight into it, then how much is done
 * and ONE main button (everything left, one after the other). "Chỉ 1 phút" (3 cards) keeps the streak on a busy day;
 * in the evening, with nothing studied yet, it comes up top as a warning.
 */
export default function TodayChecklist({
  tasks,
  primary,
  heading,
  onRun,
  quickMode,
  onQuickStart,
  streak,
  onStartFlow,
  onFocus,
  focusMinutes,
  goalReached = false,
  nextReviewLine,
  day = getLocalDateString(),
}: TodayChecklistProps) {
  const simple = useSimpleMode();
  // The day's progress counts the day's own things; the extras beyond the minutes chosen are listed apart
  const core = tasks.filter((t) => !t.optional);
  const extra = tasks.filter((t) => t.optional);
  const left = core.filter((t) => !t.done);
  const doneCount = core.length - left.length;
  const minutesLeft = left.reduce((sum, t) => sum + t.minutes, 0);
  const flow = !!onStartFlow && left.length > 1;
  // "You may stop" only once the words are done: a goal met with grammar or speaking leaves due cards to pile up
  const wordsLeft = tasks.some((t) => (t.id === "vocab" || t.id === "vocabReview" || t.id === "vocabNew") && !t.done);
  const mayStop = goalReached && !wordsLeft;
  const label = flow ? (doneCount > 0 ? "Tiếp tục hôm nay" : "Bắt đầu hôm nay") : primaryLabel(primary, tasks.indexOf(primary) === 0);

  // What turned done since the list last showed it open (M9): stays marked while the list is on screen
  const listed = [...core, ...extra];
  const doneKey = listed.filter((t) => t.done).map((t) => t.id).join("|");
  const openKey = listed.filter((t) => !t.done).map((t) => t.id).join("|");
  const [fresh, setFresh] = useState<ReadonlySet<string>>(() => {
    const open = new Set(readOpenTasks(day));
    return new Set(idsOf(doneKey).filter((id) => open.has(id)));
  });
  useEffect(() => {
    const open = new Set(readOpenTasks(day));
    const done = idsOf(doneKey);
    const turned = done.filter((id) => open.has(id));
    if (turned.length > 0) setFresh((prev) => (turned.every((id) => prev.has(id)) ? prev : new Set([...prev, ...turned])));
    // A thing not listed yet (its data still loading) stays remembered as open until it is seen done
    for (const id of done) open.delete(id);
    for (const id of idsOf(openKey)) open.add(id);
    saveOpenTasks(day, [...open]);
  }, [day, doneKey, openKey]);
  // The first frame still counts the things just done as open; then the count climbs and the bar fills to now
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (typeof requestAnimationFrame === "undefined") return setSettled(true);
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setSettled(true));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, []);
  const freshCore = core.filter((t) => fresh.has(t.id)).length;
  const doneShown = settled ? doneCount : Math.max(0, doneCount - freshCore);
  const percent = core.length ? Math.round((doneShown / core.length) * 100) : 0;

  return (
    <Card className="space-y-4">
      {quickMode === "urgent" && (
        <div className="-mx-1 flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 dark:border-amber-500/30 dark:bg-amber-500/10">
          <Flame className="h-5 w-5 shrink-0 text-amber-600" />
          <p className="min-w-0 flex-1 text-sm font-semibold text-amber-900 dark:text-amber-100">
            {streak > 0 ? `Sắp mất chuỗi ${streak} ngày, chỉ cần 1 phút` : "Tối rồi, 1 phút là đủ bắt đầu chuỗi ngày học"}
          </p>
          <Button size="sm" onClick={onQuickStart} className="bg-amber-700 hover:bg-amber-800 dark:bg-amber-700 dark:hover:bg-amber-800">
            Học 1 phút
          </Button>
        </div>
      )}

      {mayStop && (
        <div className="-mx-1 flex items-center gap-3 rounded-xl bg-green-50 px-3 py-2.5 dark:bg-green-500/10" data-testid="goal-reached">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-green-600 text-white">
            <Check className="h-5 w-5" strokeWidth={3} />
          </span>
          <span className="min-w-0 flex-1 text-sm">
            <span className="block font-bold text-green-800 dark:text-green-200">Đạt mục tiêu hôm nay. Dừng ở đây cũng được.</span>
            <span className="block text-green-700 dark:text-green-300">
              {left.length > 0 ? "Phần còn lại bên dưới là thêm nếu bạn muốn. " : null}
              {nextReviewLine && (
                <span className="inline-flex items-center gap-1">
                  <AlarmClock className="h-3.5 w-3.5" /> {nextReviewLine}
                </span>
              )}
            </span>
          </span>
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">{heading}</h2>
        <Badge tone="teal" className="shrink-0">
          <CountUp value={doneShown} disabled={simple} />/{core.length} việc
        </Badge>
      </div>

      <Button size="lg" block onClick={() => (flow ? onStartFlow!() : onRun(primary))}>
        {label}
        <ArrowRight className="h-5 w-5" />
      </Button>

      <ol className="space-y-2">
        {[...core, ...extra].map((task, i) => {
          const Icon = TASK_ICON[task.id];
          const isPrimary = task === primary;
          const justDone = task.done && fresh.has(task.id);
          const body = (
            <>
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                  task.done ? "bg-slate-100 text-slate-400 dark:bg-zinc-800 dark:text-zinc-400" : TASK_SKILL_COLOR[task.id]
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={`block font-semibold leading-snug ${
                    task.done ? "text-slate-500 line-through decoration-slate-300 dark:text-zinc-400 dark:decoration-zinc-600" : "text-slate-900 dark:text-zinc-100"
                  }`}
                >
                  {task.title}
                </span>
                <span className="block text-sm text-slate-500 dark:text-zinc-400">
                  {task.done ? "Đã xong" : [task.detail, `~${task.minutes} phút`].filter(Boolean).join(" · ")}
                </span>
              </span>
              {task.done ? (
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-700 text-white dark:bg-teal-700">
                  {justDone ? <DrawCheck className="h-4 w-4" /> : <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" />}
                </span>
              ) : (
                <span className={`h-7 w-7 shrink-0 rounded-full border-2 ${isPrimary ? "border-teal-600" : "border-slate-300 dark:border-zinc-600"}`} />
              )}
            </>
          );
          return (
            <li key={task.id}>
              {i === core.length && (
                <p className="px-1 pb-2 pt-1 text-sm font-semibold text-slate-500 dark:text-zinc-400">Thêm nếu muốn</p>
              )}
              {task.done ? (
                <div className="relative isolate flex min-h-16 items-center gap-3 rounded-xl bg-slate-50 px-3 py-2 dark:bg-zinc-800/40">
                  {/* Just done: the row's background eases to the success colour (opacity of a layer behind it) */}
                  {justDone && (
                    <span aria-hidden="true" className="absolute inset-0 -z-10 rounded-xl bg-success-soft animate-in fade-in duration-slow ease-out-soft" />
                  )}
                  {body}
                </div>
              ) : (
                <button
                  onClick={() => onRun(task)}
                  className={`motion-lift flex min-h-16 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors ${
                    isPrimary
                      ? "border-teal-600/50 bg-teal-50/35 dark:border-teal-500/50 dark:bg-teal-950/20"
                      : "border-transparent bg-slate-50/80 hover:bg-slate-100/90 dark:bg-zinc-800/40 dark:hover:bg-zinc-800/75"
                  }`}
                >
                  {body}
                </button>
              )}
            </li>
          );
        })}
      </ol>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-slate-600 dark:text-zinc-400">
            <CountUp value={doneShown} disabled={simple} />/{core.length} việc · còn ~{minutesLeft} phút
          </span>
        </div>
        <ProgressBar value={percent} />
      </div>

      {(quickMode !== "hidden" || onFocus) && (
        <div className="flex flex-wrap items-center justify-center gap-x-1 gap-y-1 pt-1 border-t border-slate-100 dark:border-zinc-800/80 text-xs text-slate-500 dark:text-zinc-400">
          <span>Ít thời gian?</span>
          {quickMode !== "hidden" && (
            <button
              type="button"
              onClick={onQuickStart}
              className={`inline-flex min-h-11 items-center px-2 font-semibold underline-offset-2 hover:underline ${
                quickMode === "urgent"
                  ? "text-amber-700 dark:text-amber-300"
                  : "text-teal-700 dark:text-teal-300"
              }`}
            >
              Học nhanh 1 phút (Giữ chuỗi)
            </button>
          )}
          {quickMode !== "hidden" && onFocus && <span aria-hidden="true">·</span>}
          {onFocus && (
            <button
              type="button"
              onClick={onFocus}
              className="inline-flex min-h-11 items-center px-2 font-semibold text-teal-700 dark:text-teal-300 underline-offset-2 hover:underline"
            >
              Tập trung {focusMinutes ?? 10} phút
            </button>
          )}
        </div>
      )}
    </Card>
  );
}
