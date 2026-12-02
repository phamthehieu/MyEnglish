import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, BookOpen, Check, ChevronDown, Clock, CircleAlert, Eye, Layers, Loader2, RefreshCw, RotateCcw, Sparkles, Trash2, Upload, Wrench } from "lucide-react";
import { Button, EXIT_MOTION } from "@/components/ui/kit";
import { usePresence } from "@/lib/motion";
import { SHOW_DEV_TOOLS } from "@/lib/devTools";
import type { GrammarBookFile } from "@/types/grammarBook";
import {
  ensureGrammarBookSeeded,
  getAllBookChapters,
  getBookLoadError,
  getHiddenItemKeys,
  listUserAcceptedAnswers,
  removeUserAcceptedAnswer,
  unhideItem,
} from "@/services/grammarBook";
import { getTodayGrammarPlan, type TodayGrammarPlan } from "@/services/grammarPath";
import { getGrammarSummaryStats, initGrammarStorage } from "@/services/grammarService";
import { buildPracticeSession, buildReviewSession, type SessionEntry } from "@/services/grammarSession";
import PathPicker, { type PathPickerMode } from "./PathPicker";
import GrammarLessonView, { type GrammarLessonTab } from "./GrammarLessonView";
import GrammarImportDialog from "./GrammarImportDialog";
import GrammarTipCard from "./GrammarTipCard";
import { tipForStage } from "@/data/grammarTips";
import { SHOW_TIP_EVENT, SHOW_TIP_KEY } from "@/services/weakPoints";
import GrammarExerciseImportModal from "./GrammarExerciseImportModal";
import GrammarPlayer from "./GrammarPlayer";
import SpeakingGrammar from "./SpeakingGrammar";
import { PAGE_CONTAINER } from "../dashboard/shared";
import { GRAMMAR_AUTOSTART_KEY, takeAutostart } from "../dashboard/runTask";
import { useBackHandler } from "@/lib/backNavigation";

interface GrammarHubProps {
  initialLessonId?: string | null;
  resetKey?: number;
}

type Stats = ReturnType<typeof getGrammarSummaryStats>;

/** What the learner has hidden or marked as accepted, kept here so each can be undone */
interface ManagedItems {
  hidden: string[];
  accepted: Array<{ itemKey: string; blankIndex: number; answer: string }>;
}

function readManagedItems(): ManagedItems {
  return { hidden: getHiddenItemKeys(), accepted: listUserAcceptedAnswers() };
}

interface PlayerState {
  entries: SessionEntry[];
  mode: "review" | "practice";
  title: string;
  subtitle?: string;
}

export default function GrammarHub({ initialLessonId = null, resetKey }: GrammarHubProps) {
  const [chapters, setChapters] = useState<GrammarBookFile[]>([]);
  const [plan, setPlan] = useState<TodayGrammarPlan | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  // The data could not be read (as opposed to: the book is simply not imported yet)
  const [loadError, setLoadError] = useState(false);
  const [managed, setManaged] = useState<ManagedItems>(() => readManagedItems());
  const [activeLesson, setActiveLesson] = useState<{ chapterId: string; lessonId: string; tab: GrammarLessonTab } | null>(null);
  const [player, setPlayer] = useState<PlayerState | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [exerciseImportOpen, setExerciseImportOpen] = useState(false);
  const [pickerMode, setPickerMode] = useState<PathPickerMode>("path");
  const [starting, setStarting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // The notice fades away when its time is up instead of vanishing
  const noticeShown = usePresence(notice);
  // The tip Today asked to show: the grammar of a stage the learner keeps missing
  const [tipStage, setTipStage] = useState<string | null>(null);
  useEffect(() => {
    const read = () => {
      try {
        const stage = sessionStorage.getItem(SHOW_TIP_KEY);
        if (stage) {
          sessionStorage.removeItem(SHOW_TIP_KEY);
          setTipStage(stage);
        }
      } catch {
        /* no tip */
      }
    };
    read();
    window.addEventListener(SHOW_TIP_EVENT, read);
    return () => window.removeEventListener(SHOW_TIP_EVENT, read);
  }, []);
  const weakTip = tipStage ? tipForStage(tipStage) : undefined;

  const loadSeq = useRef(0);
  const initialHandled = useRef(false);
  const prevResetKey = useRef(resetKey);
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const timers = useRef<number[]>([]);
  const noticeTimer = useRef<number | null>(null);

  useEffect(() => {
    const list = timers.current;
    return () => {
      list.forEach((t) => window.clearTimeout(t));
      if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
    };
  }, []);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  const showNotice = (text: string) => {
    setNotice(text);
    if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 4000);
  };

  const loadData = useCallback(async () => {
    const seq = ++loadSeq.current;
    try {
      await initGrammarStorage();
      let chs = await getAllBookChapters();
      // Only an empty book is worth asking the seeding about (it counts rows in SQL)
      if (chs.length === 0) {
        await ensureGrammarBookSeeded().catch(() => {});
        chs = await getAllBookChapters();
      }
      const nextPlan = await getTodayGrammarPlan();
      if (seq !== loadSeq.current) return;
      setChapters(chs);
      setPlan(nextPlan);
      setStats(getGrammarSummaryStats());
      setManaged(readManagedItems());
      // The book loader reports a failed read as an empty book: ask it why
      setLoadError(getBookLoadError() !== null);

      // Open the requested lesson once (e.g. from the mistake notebook), not on every refresh
      if (initialLessonId && !initialHandled.current) {
        initialHandled.current = true;
        const ch = chs.find((c) => (c.lessons ?? []).some((l) => l.id === initialLessonId));
        if (ch) setActiveLesson({ chapterId: ch.chapterId, lessonId: initialLessonId, tab: "handbook" });
      }

      // Opened from Today's "1 bài ngữ pháp": straight into it (the reviews due, else the lesson to redo or to learn)
      if (!initialLessonId && takeAutostart(GRAMMAR_AUTOSTART_KEY)) {
        const due = getGrammarSummaryStats().dueCount;
        const entries = due > 0 ? await buildReviewSession().catch(() => []) : [];
        const lesson = nextPlan.relearn ?? (nextPlan.newLessonDoneToday ? null : nextPlan.nextLesson);
        const ch = lesson ? chs.find((c) => (c.lessons ?? []).some((l) => l.id === lesson.id)) : undefined;
        if (entries.length > 0) setPlayer({ entries, mode: "review", title: "Ôn tập ngữ pháp", subtitle: `${due} bài đến hạn` });
        else if (lesson && ch) setActiveLesson({ chapterId: ch.chapterId, lessonId: lesson.id, tab: "handbook" });
      }
    } catch (err) {
      console.warn("Failed to load the grammar hub:", err);
      if (seq === loadSeq.current) setLoadError(true);
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [initialLessonId]);

  // Every graded answer fires "myenglish-grammar-updated"; closing the player reloads the hub already
  const playerOpen = useRef(false);
  playerOpen.current = player !== null;

  useEffect(() => {
    void loadData();
    const onUpdate = (e: Event) => {
      // The book itself changed (import, undo, other window): the hub must reload even behind the player
      const bookChanged = !!(e as CustomEvent<{ book?: boolean } | undefined>).detail?.book;
      if (playerOpen.current && !bookChanged) return;
      void loadData();
    };
    window.addEventListener("myenglish-grammar-updated", onUpdate);
    return () => window.removeEventListener("myenglish-grammar-updated", onUpdate);
  }, [loadData]);

  useEffect(() => {
    if (prevResetKey.current === resetKey) return;
    prevResetKey.current = resetKey;
    setActiveLesson(null);
    setPlayer(null);
    setImportOpen(false);
    setExerciseImportOpen(false);
    setPickerMode("path");
    void loadData();
  }, [resetKey, loadData]);

  const retryLoad = () => {
    setLoading(true);
    setLoadError(false);
    void loadData();
  };

  const restoreHidden = (itemKey: string) => {
    unhideItem(itemKey);
    setManaged(readManagedItems());
  };

  const removeAccepted = (item: ManagedItems["accepted"][number]) => {
    removeUserAcceptedAnswer(item.itemKey, item.answer, item.blankIndex);
    setManaged(readManagedItems());
  };

  const openLesson = (lessonId: string, tab: GrammarLessonTab = "handbook") => {
    const ch = chapters.find((c) => (c.lessons ?? []).some((l) => l.id === lessonId));
    if (ch) setActiveLesson({ chapterId: ch.chapterId, lessonId, tab });
  };

  const startReview = async () => {
    if (starting) return;
    setStarting(true);
    try {
      const entries = await buildReviewSession();
      if (entries.length === 0) {
        showNotice("Chưa có câu ôn tập phù hợp cho các bài đến hạn");
        return;
      }
      setPlayer({ entries, mode: "review", title: "Ôn tập ngữ pháp", subtitle: `${stats?.dueCount ?? 0} bài đến hạn` });
    } catch (err) {
      console.warn("Failed to build the review:", err);
      showNotice("Không tạo được bài ôn tập");
    } finally {
      setStarting(false);
    }
  };

  const startPractice = async (lessonIds: string[]) => {
    if (starting) return;
    setStarting(true);
    try {
      const entries = await buildPracticeSession(lessonIds);
      if (entries.length === 0) {
        showNotice("Chưa có câu nào chỉ dùng các bài này");
        return;
      }
      setPickerMode("path");
      const names = chapters
        .flatMap((c) => c.lessons ?? [])
        .filter((l) => lessonIds.includes(l.id))
        .map((l) => l.titleVn || l.title);
      setPlayer({
        entries,
        mode: "practice",
        title: "Luyện theo thì",
        subtitle: names.length <= 3 ? names.join(" + ") : `${names.slice(0, 3).join(" + ")} và ${names.length - 3} bài khác`,
      });
    } catch (err) {
      console.warn("Failed to build the practice:", err);
      showNotice("Không tạo được bài luyện");
    } finally {
      setStarting(false);
    }
  };

  const openPractice = () => {
    setPickerMode("practice");
    later(() => pickerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  useBackHandler(() => {
    if (player) {
      setPlayer(null);
      void loadData();
      return true;
    }
    if (activeLesson) {
      setActiveLesson(null);
      void loadData();
      return true;
    }
    return false;
  }, !!(player || activeLesson));

  if (player) {
    return (
      <div className={PAGE_CONTAINER}>
        <GrammarPlayer
          entries={player.entries}
          mode={player.mode}
          title={player.title}
          subtitle={player.subtitle}
          onFinish={() => {}}
          onExit={() => {
            setPlayer(null);
            void loadData();
          }}
          onOpenLesson={(lessonId) => {
            setPlayer(null);
            openLesson(lessonId);
          }}
        />
      </div>
    );
  }

  if (activeLesson) {
    const lesson = chapters.flatMap((c) => c.lessons ?? []).find((l) => l.id === activeLesson.lessonId);
    if (lesson) {
      return (
        <div className={PAGE_CONTAINER}>
          <GrammarLessonView
            key={activeLesson.lessonId}
            lesson={lesson}
            chapterId={activeLesson.chapterId}
            initialTab={activeLesson.tab}
            onBack={() => {
              setActiveLesson(null);
              void loadData();
            }}
            onOpenLesson={(lessonId) => openLesson(lessonId)}
          />
        </div>
      );
    }
  }

  const hasBook = chapters.length > 0;

  return (
    <div className={PAGE_CONTAINER}>
      <div className="mx-auto max-w-5xl space-y-4 pb-6">
        {weakTip && (
          <section aria-label="Ngữ pháp hay sai" className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-zinc-900 p-3.5 md:p-5 space-y-3">
            <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">Điểm bạn hay sai gần đây:</p>
            <GrammarTipCard tip={weakTip} onOpenLesson={openLesson} />
            <button onClick={() => setTipStage(null)} className="min-h-11 text-sm font-semibold text-teal-700 hover:underline dark:text-teal-300">
              Đã hiểu
            </button>
          </section>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 text-sm text-slate-500 dark:text-zinc-400">
            Mỗi ngày học một bài mới, và ôn lại những bài sắp quên.
          </p>

          {/* Importing exercises is occasional: a quiet button, the learning actions stay the loud ones */}
          {SHOW_DEV_TOOLS && (
            <button
              type="button"
              onClick={() => setExerciseImportOpen(true)}
              className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 hover:text-teal-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-teal-300"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Nhập bài tập AI & Lịch sử</span>
            </button>
          )}
        </div>

        {/* Grammar for speaking needs no book: with no book it is all there is, so it opens; otherwise it sits folded under "Tiếp theo" */}
        {!hasBook && !loading && <SpeakingGrammar defaultOpen />}

        {loading && !hasBook ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500 dark:text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            Đang tải...
          </div>
        ) : loadError && !hasBook ? (
          <div className="space-y-4 rounded-2xl border border-red-200 bg-white p-6 text-center shadow-[0_1px_3px_rgba(15,23,42,0.05)] dark:border-red-500/30 dark:bg-zinc-900 sm:p-10">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-400">
              <CircleAlert className="h-7 w-7" />
            </span>
            <div className="mx-auto max-w-md space-y-1.5">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-zinc-100">Không tải được dữ liệu ngữ pháp</h2>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
                Có lỗi khi đọc dữ liệu trên máy này. Hãy thử lại. Nếu vẫn lỗi, hãy khởi động lại ứng dụng.
              </p>
            </div>
            <Button onClick={retryLoad} className="w-full sm:w-auto">
              <RefreshCw className="h-4 w-4" />
              Thử lại
            </Button>
          </div>
        ) : !hasBook ? (
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-[0_1px_3px_rgba(15,23,42,0.05)] dark:border-zinc-800 dark:bg-zinc-900 sm:p-10">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-teal-50 text-teal-700 dark:bg-teal-400/10 dark:text-teal-300">
              <BookOpen className="h-7 w-7" />
            </span>
            <div className="mx-auto max-w-md space-y-1.5">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-zinc-100">Chưa có dữ liệu sách ngữ pháp</h2>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
                {SHOW_DEV_TOOLS
                  ? "Dữ liệu lấy từ chính cuốn sách của bạn: nhờ AI chuyển từng chương sang file JSON bằng prompt có sẵn, rồi nhập các file vào đây."
                  : "Dữ liệu ngữ pháp chưa sẵn sàng. Hãy thử lại, hoặc khởi động lại ứng dụng."}
              </p>
            </div>
            <div className="flex flex-col items-stretch justify-center gap-2.5 sm:flex-row sm:items-center">
              {SHOW_DEV_TOOLS ? (
                <Button onClick={() => setExerciseImportOpen(true)}>
                  <Sparkles className="h-4 w-4" />
                  Nhập bài tập AI / Lịch sử
                </Button>
              ) : (
                <Button onClick={retryLoad}>
                  <RefreshCw className="h-4 w-4" />
                  Thử lại
                </Button>
              )}
            </div>
          </div>
        ) : (
          <>
            <TodayPanel
              stats={stats}
              plan={plan}
              starting={starting}
              onReview={startReview}
              onOpenLesson={openLesson}
              onPractice={openPractice}
            />

            <SpeakingGrammar onOpenLesson={openLesson} />

            <div ref={pickerRef} className="scroll-mt-2">
              <PathPicker
                chapters={chapters}
                onOpenLesson={openLesson}
                onPractice={startPractice}
                mode={pickerMode}
                onModeChange={setPickerMode}
              />
            </div>

            {SHOW_DEV_TOOLS && (
              <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 border-t border-slate-200 pt-4 text-xs dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  className="inline-flex min-h-10 items-center gap-1.5 text-slate-500 transition-colors hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-300"
                  title="Nhập dữ liệu gốc từ sách PDF"
                >
                  <Upload className="h-3 w-3" />
                  <span>Nhập dữ liệu sách</span>
                </button>
              </div>
            )}

            <ManagedItemsPanel managed={managed} onRestoreHidden={restoreHidden} onRemoveAccepted={removeAccepted} />
          </>
        )}
      </div>

      <GrammarImportDialog isOpen={importOpen} onClose={() => setImportOpen(false)} onImportComplete={() => void loadData()} />
      <GrammarExerciseImportModal isOpen={exerciseImportOpen} onClose={() => setExerciseImportOpen(false)} onImportComplete={() => void loadData()} />

      {noticeShown.value && (
        <div
          role="status"
          className={`fixed inset-x-3 top-[calc(env(safe-area-inset-top)+0.75rem)] z-50 mx-auto w-fit max-w-lg rounded-2xl bg-slate-900 px-4 py-3 text-center text-sm font-medium text-white shadow-md dark:bg-zinc-100 dark:text-zinc-900 ${
            noticeShown.exiting ? EXIT_MOTION.top : "animate-in fade-in slide-in-from-top-4 duration-300 motion-reduce:animate-none"
          }`}
        >
          {noticeShown.value}
        </div>
      )}
    </div>
  );
}

/** Hidden questions and self-accepted answers: folded away by default, only keys and answers are listed */
function ManagedItemsPanel({
  managed,
  onRestoreHidden,
  onRemoveAccepted,
}: {
  managed: ManagedItems;
  onRestoreHidden: (itemKey: string) => void;
  onRemoveAccepted: (item: ManagedItems["accepted"][number]) => void;
}) {
  return (
    <details className="group rounded-2xl border border-slate-200 bg-white px-3.5 py-1 text-xs shadow-[0_1px_3px_rgba(15,23,42,0.05)] dark:border-zinc-800 dark:bg-zinc-900 md:px-5">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 font-semibold text-slate-600 dark:text-zinc-300">
        <span className="flex min-w-0 items-center gap-1.5">
          <Wrench className="h-3.5 w-3.5" />
          Công cụ: câu đã ẩn và đáp án tự công nhận
        </span>
        <ChevronDown className="h-3.5 w-3.5 transition group-open:rotate-180" />
      </summary>

      <div className="mb-3 mt-2 space-y-4">
        <section className="space-y-1.5">
          <h3 className="font-semibold text-slate-700 dark:text-zinc-200">Câu đã ẩn ({managed.hidden.length})</h3>
          {managed.hidden.length === 0 ? (
            <p className="text-slate-500 dark:text-zinc-400">Chưa ẩn câu nào.</p>
          ) : (
            <ul className="space-y-1">
              {managed.hidden.map((itemKey) => (
                <li key={itemKey} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-0.5 dark:bg-zinc-800/60">
                  <span className="min-w-0 truncate font-mono text-slate-700 dark:text-zinc-300">{itemKey}</span>
                  <button
                    type="button"
                    onClick={() => onRestoreHidden(itemKey)}
                    className="inline-flex min-h-10 shrink-0 items-center gap-1 font-semibold text-teal-700 hover:underline dark:text-teal-300"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Hiện lại
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-1.5">
          <h3 className="font-semibold text-slate-700 dark:text-zinc-200">Đáp án mình tự công nhận ({managed.accepted.length})</h3>
          {managed.accepted.length === 0 ? (
            <p className="text-slate-500 dark:text-zinc-400">Chưa có đáp án nào.</p>
          ) : (
            <ul className="space-y-1">
              {managed.accepted.map((item) => (
                <li
                  key={`${item.itemKey}-${item.blankIndex}-${item.answer}`}
                  className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-0.5 dark:bg-zinc-800/60"
                >
                  <span className="min-w-0 truncate">
                    <span className="font-mono text-slate-500 dark:text-zinc-400">{item.itemKey}</span>
                    {item.blankIndex > 0 && <span className="text-slate-500 dark:text-zinc-400"> · ô {item.blankIndex + 1}</span>}
                    <span className="text-slate-700 dark:text-zinc-200">: {item.answer}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveAccepted(item)}
                    className="inline-flex min-h-10 shrink-0 items-center gap-1 font-semibold text-red-600 hover:underline dark:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Xoá
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </details>
  );
}

type TodayStep = {
  key: "review" | "lesson" | "practice";
  icon: ReactNode;
  label: string;
  /** What it is today ("2 bài đến hạn", the lesson's name) */
  detail: string;
  done: boolean;
  /** null: nothing to do (done, or the path is finished) */
  action: (() => void) | null;
  actionText: string;
};

/**
 * Today's grammar in one card: the one thing to do next, big, with the day's three steps beside it (review,
 * new lesson, practice) and the progress of the whole path underneath.
 */
function TodayPanel({
  stats,
  plan,
  starting,
  onReview,
  onOpenLesson,
  onPractice,
}: {
  stats: Stats | null;
  plan: TodayGrammarPlan | null;
  starting: boolean;
  onReview: () => void;
  onOpenLesson: (lessonId: string) => void;
  onPractice: () => void;
}) {
  const due = stats?.dueCount ?? 0;
  const total = stats?.totalLessons ?? 0;
  const mastered = stats?.masteredCount ?? 0;
  const learning = stats?.learningCount ?? 0;
  const pct = (n: number) => `${total > 0 ? Math.min(100, (n * 100) / total) : 0}%`;
  const lessonName = (l: { titleVn?: string; title: string }) => l.titleVn || l.title;

  const lessonStep: TodayStep = plan?.relearn
    ? {
        key: "lesson",
        icon: <RotateCcw className="h-4 w-4" />,
        label: "Học lại",
        detail: lessonName(plan.relearn),
        done: false,
        action: () => onOpenLesson(plan.relearn!.id),
        actionText: "Học lại bài này",
      }
    : plan?.nextLesson && !plan.newLessonDoneToday
      ? {
          key: "lesson",
          icon: <Sparkles className="h-4 w-4" />,
          label: "Bài mới",
          detail: lessonName(plan.nextLesson),
          done: false,
          action: () => onOpenLesson(plan.nextLesson!.id),
          actionText: "Học bài mới",
        }
      : {
          key: "lesson",
          icon: <Sparkles className="h-4 w-4" />,
          label: "Bài mới",
          detail: plan?.nextLesson ? "Đã học bài mới hôm nay" : "Đã đi hết lộ trình",
          done: true,
          // Wanting more is fine: the next lesson stays one click away
          action: plan?.nextLesson ? () => onOpenLesson(plan.nextLesson!.id) : null,
          actionText: plan?.nextLesson ? `Học tiếp: ${lessonName(plan.nextLesson)}` : "",
        };
  const steps: TodayStep[] = [
    {
      key: "review",
      icon: <Clock className="h-4 w-4" />,
      label: "Ôn lại",
      detail: due > 0 ? `${due} bài đến hạn` : "Không có bài đến hạn",
      done: due === 0,
      action: due > 0 ? onReview : null,
      actionText: `Ôn tập ${due} bài`,
    },
    lessonStep,
    {
      key: "practice",
      icon: <Layers className="h-4 w-4" />,
      label: "Luyện theo thì",
      detail: "Chọn thì muốn luyện, làm các câu chỉ dùng thì đó",
      done: false,
      action: onPractice,
      actionText: "Chọn thì để luyện",
    },
  ];
  // The next thing: due reviews first (they are about to be forgotten), then the lesson, then practice
  const primary = steps.find((s) => s.key !== "practice" && !s.done && s.action) ?? steps[2];
  const allDone = steps[0].done && lessonStep.done;

  return (
    <section aria-label="Hôm nay" className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      {/* The one thing to do next */}
      <div className="flex min-w-0 flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.05)] dark:border-zinc-800 dark:bg-zinc-900 md:p-5">
        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
            {primary.icon}
            {allDone ? "Hôm nay đã xong · muốn luyện thêm?" : `Tiếp theo · ${primary.label}`}
          </span>
          <p className="break-words text-xl font-semibold leading-snug text-slate-900 dark:text-zinc-100">
            {primary.key === "practice" ? "Luyện các thì bạn muốn chắc hơn" : primary.detail}
          </p>
          {primary.key === "lesson" && plan?.relearn && (
            <p className="text-sm text-slate-500 dark:text-zinc-400">Lần kiểm tra nhanh trước chưa đạt: xem lại bài rồi làm lại phần kiểm tra.</p>
          )}
          {primary.key === "review" && (
            <p className="text-sm text-slate-500 dark:text-zinc-400">Các bài này sắp quên: ôn trước rồi mới học bài mới.</p>
          )}
        </div>
        <div className="space-y-3">
          <Button
            size="lg"
            onClick={primary.action ?? undefined}
            disabled={starting && primary.key === "review"}
            className="w-full min-w-0 sm:w-auto"
          >
            {starting && primary.key === "review" ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : null}
            <span className="min-w-0 truncate">{primary.actionText}</span>
            <ArrowRight className="h-4 w-4 shrink-0" />
          </Button>
          {/* The whole path: remembered (green) and still learning (blue) */}
          <div className="space-y-1">
            <div className="flex h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800">
              <div className="h-full bg-green-600 transition-all duration-300" style={{ width: pct(mastered) }} />
              <div className="h-full bg-teal-700 transition-all duration-300 dark:bg-teal-500" style={{ width: pct(learning) }} />
            </div>
            {mastered + learning > 0 ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500 dark:text-zinc-400">
                <span>
                  <b className="font-semibold tabular-nums text-slate-900 dark:text-zinc-100">{mastered + learning}/{total}</b> bài đã học
                </span>
                <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-green-600" />{mastered} đã thuộc</span>
                <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-teal-700 dark:bg-teal-500" />{learning} đang học</span>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Gồm {total} bài ngữ pháp theo lộ trình từ cơ bản đến nâng cao.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* The day's steps */}
      <ol className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:grid-cols-1">
        {steps.map((step) => {
          const isPrimary = step === primary;
          const clickable = !!step.action && !isPrimary;
          const body = (
            <>
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                  step.done
                    ? "bg-green-50 text-green-700 dark:bg-green-500/10 dark:text-green-400"
                    : isPrimary
                      ? "bg-teal-700 text-white dark:bg-teal-700"
                      : "bg-slate-100 text-slate-500 dark:bg-zinc-800 dark:text-zinc-400"
                }`}
              >
                {step.done ? <Check className="h-4 w-4" /> : step.icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-slate-900 dark:text-zinc-100">{step.label}</span>
                <span className="block truncate text-xs text-slate-500 dark:text-zinc-400" title={step.detail}>
                  {step.done && step.action ? step.actionText : step.detail}
                </span>
              </span>
              {isPrimary ? (
                <span className="shrink-0 rounded-full bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800 dark:bg-teal-400/10 dark:text-teal-300">Tiếp theo</span>
              ) : clickable ? (
                <ArrowRight className="h-4 w-4 shrink-0 text-slate-500 dark:text-zinc-400" />
              ) : null}
            </>
          );
          const cls = `flex min-h-14 w-full items-center gap-3 rounded-2xl border px-3.5 py-3 text-left md:px-4 shadow-[0_1px_3px_rgba(15,23,42,0.05)] transition-colors ${
            isPrimary
              ? "border-teal-700/30 bg-teal-50 dark:border-teal-400/30 dark:bg-teal-400/10"
              : "border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
          } ${clickable ? "hover:bg-slate-50 dark:hover:bg-zinc-800" : ""}`;
          return (
            <li key={step.key} className="min-w-0">
              {clickable ? (
                <button type="button" onClick={step.action!} className={`${cls} h-full`}>
                  {body}
                </button>
              ) : (
                <div className={`${cls} h-full`}>{body}</div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
