import { useEffect, useState } from "react";
import { useAuthStore } from "@/stores/authStore";
import AccountSettings from "./dashboard/AccountSettings";
import { ArrowLeft, Bell, Check, ChevronDown, ChevronRight, ClipboardCheck, Loader2 } from "lucide-react";
import { isDesktopApp } from "@/lib/platform";
import type { StudyLevel } from "@/services/vocabCatalog";
import { defaultStudyLevelsFor, setStudyLevels, topUpNewWords } from "@/services/vocabFeed";
import { markVocabDeckMigrated } from "@/services/vocabReset";
import {
  applyDailyPlan,
  applyLevelChoice,
  DAILY_PLANS,
  defaultDailyMinutesForTrack,
  defaultLearningTrackForLevel,
  isOnboardingDone,
  markOnboardingDone,
  type DailyMinutes,
  type LevelChoice,
} from "@/services/onboarding";
import { setLearningTrack, type LearningTrack } from "@/services/learnerProfile";
import { anchorTimesOf, type ReminderAnchor } from "@/services/reminderMoments";
import StudyTimesField from "./dashboard/StudyTimesField";
import type { ReminderTrigger } from "@/services/reminderSettings";
import { DEFAULT_INITIAL_TENSE_IDS, initialTensesForLevel, saveInitialTenses } from "@/services/grammarPath";
import { GOALS, GOAL_HINT, GOAL_LABEL, type RoadmapGoal } from "@/services/roadmap/stages";
import { setGoal as setRoadmapGoal } from "@/services/roadmap/state";
import PlacementTest from "./PlacementTest";
import { LevelPicker, mixDescription } from "./dashboard/VocabTab";
import { Button, ProgressBar } from "./ui/kit";
import { useBackHandler } from "@/lib/backNavigation";

const TRIGGER_OPTIONS: Array<{ value: ReminderTrigger; title: string; desc: string }> = [
  { value: "due_only", title: "Chỉ từ đến hạn ôn", desc: "Hết từ thì dừng nhắc" },
  { value: "due_then_random", title: "Từ đến hạn trước", desc: "Hết thì ôn thêm từ khác" },
  { value: "all_words", title: "Luôn nhắc", desc: "Hỏi ngẫu nhiên để giữ phản xạ" },
];

const LEVELS: Array<{ level: LevelChoice; label: string; hint: string }> = [
  { level: "A0", label: "Mất gốc", hint: "Quên gần hết, muốn lấy lại gốc từ đầu cho người đi làm" },
  { level: "A1", label: "Mới bắt đầu", hint: "Nhớ vài từ cơ bản nhưng chưa ghép câu tự nhiên" },
  { level: "A2", label: "Cơ bản", hint: "Hiểu câu ngắn trong giao tiếp & công việc quen thuộc" },
  { level: "B1", label: "Trung cấp", hint: "Đọc được tài liệu đơn giản" },
  { level: "B2", label: "Khá", hint: "Đọc tài liệu tiếng Anh mà ít phải tra từ" },
  { level: "C1", label: "Thành thạo", hint: "Đọc, viết, họp khá tự nhiên" },
];

/**
 * "Đã có tài khoản?" on the first screen: sign in and get the account's progress back instead of setting up again
 * (signing out clears the machine). The app starts again once the account's data is here.
 */
function AccountRestore() {
  const configured = useAuthStore((s) => s.configured);
  const user = useAuthStore((s) => s.user);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"idle" | "loading" | "empty" | "failed">("idle");

  useEffect(() => {
    if (!open || !user) return;
    let alive = true;
    setState("loading");
    void (async () => {
      const { runSync } = await import("@/services/sync/manager");
      await runSync();
      if (!alive) return;
      const { sync } = useAuthStore.getState();
      if (sync.status === "error") setState("failed");
      else if (isOnboardingDone() || (sync.lastReport?.applied ?? 0) > 0) window.location.reload();
      else setState("empty"); // a new account: the setup goes on
    })();
    return () => {
      alive = false;
    };
  }, [open, user]);

  if (!configured) return null;
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-11 text-sm font-semibold text-teal-700 hover:underline dark:text-teal-300"
      >
        Đã có tài khoản? Đăng nhập để lấy lại tiến trình
      </button>
    );
  }
  return (
    <div className="space-y-2">
      {state === "loading" ? (
        <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-zinc-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Đang tải dữ liệu học từ tài khoản...
        </p>
      ) : state === "empty" ? (
        <p className="text-sm text-slate-600 dark:text-zinc-400">Tài khoản này chưa có dữ liệu học. Bạn chọn trình độ bên dưới để bắt đầu nhé.</p>
      ) : state === "failed" ? (
        <p className="text-sm text-red-700 dark:text-red-300">Chưa tải được dữ liệu (có thể do mất mạng). App sẽ tự thử lại; bạn cũng có thể vào Cài đặt sau.</p>
      ) : (
        <AccountSettings />
      )}
    </div>
  );
}

/** A large selectable card: white, or teal-tinted with a teal border when chosen */
const choiceCard = (on: boolean) =>
  `w-full rounded-2xl border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/40 ${
    on
      ? "border-teal-700 bg-teal-50 dark:border-teal-400 dark:bg-teal-400/10"
      : "border-slate-200 bg-white hover:border-slate-300 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-700"
  }`;

/** The round tick on the right of a choice card */
function CheckDot({ on, small = false }: { on: boolean; small?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full transition-colors ${small ? "h-5 w-5" : "h-6 w-6"} ${
        on ? "bg-teal-700 text-white dark:bg-teal-500 dark:text-zinc-950" : "border-2 border-slate-200 dark:border-zinc-700"
      }`}
    >
      {on && <Check className={small ? "h-3 w-3" : "h-3.5 w-3.5"} strokeWidth={3} />}
    </span>
  );
}

interface OnboardingFlowProps {
  /** startNow = open the first session right after the words are added */
  onFinish: (startNow: boolean) => void;
}

/**
 * First run, in the order a teacher would ask:
 *  1. level (quick adaptive test, or pick one; "mất gốc" = A0)
 *  2. vocabulary levels: the Oxford deck from A1, mixed with the next levels up to the learner's own. Skipped on the
 *     12-week track, which learns the words of its stages (the default levels for the learner's level are kept)
 *  3. what English is for (the speaking path's goal; grammar starts at Present Simple and follows the book)
 *  4. minutes per day and WHEN to study
 * then the first session right away.
 */
export default function OnboardingFlow({ onFinish }: OnboardingFlowProps) {
  const [step, setStep] = useState(1);
  const [studyLevels, setStudyLevelsState] = useState<StudyLevel[]>(["A1"]);
  const [level, setLevel] = useState<LevelChoice | null>(null);
  const [placementOpen, setPlacementOpen] = useState(false);
  const [placementDone, setPlacementDone] = useState(false);
  // Default goal for working adult learners is "work" (practical communication), customizable in Step 3 (#23)
  const [goal, setGoal] = useState<RoadmapGoal>("work");
  const [track, setTrack] = useState<LearningTrack>("fast");
  const [trackTouched, setTrackTouched] = useState(false);
  const TOTAL_STEPS = 4;
  // The steps shown: a beginner on the fast track is not asked about Oxford levels
  const steps = track === "fast" ? [1, 3, 4] : [1, 2, 3, 4];
  const stepPos = Math.max(0, steps.indexOf(step));
  const nextStep = () => setStep(steps[Math.min(steps.length - 1, stepPos + 1)]);
  const prevStep = () => setStep(steps[Math.max(0, stepPos - 1)]);
  const [minutes, setMinutes] = useState<DailyMinutes>(20);
  const [minutesTouched, setMinutesTouched] = useState(false);
  const [reminders, setReminders] = useState(true);
  const [triggerCondition, setTriggerCondition] = useState<ReminderTrigger>("due_only");
  // Study times as "HH:MM", chosen freely as in Settings (13:15, after lunch, until the learner picks)
  const [anchors, setAnchors] = useState<ReminderAnchor[]>(() => anchorTimesOf(["after_lunch"]));
  const [transitions, setTransitions] = useState(true);
  const [showMore, setShowMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectLevel = (chosen: LevelChoice) => {
    setLevel(chosen);
    const suggested = defaultLearningTrackForLevel(chosen);
    if (!trackTouched) {
      setTrack(suggested);
      if (!minutesTouched) setMinutes(defaultDailyMinutesForTrack(suggested));
    }
  };

  const selectTrack = (nextTrack: LearningTrack) => {
    setTrack(nextTrack);
    setTrackTouched(true);
    if (!minutesTouched) setMinutes(defaultDailyMinutesForTrack(nextTrack));
  };

  useBackHandler(() => {
    if (placementOpen) {
      setPlacementOpen(false);
      return true;
    }
    if (step > 1) {
      prevStep();
      return true;
    }
    return false;
  }, placementOpen || step > 1);

  const goToLevels = () => {
    // Up to the learner's own level (A0 = A1): words they may know are skipped with "Đã biết"
    setStudyLevelsState(defaultStudyLevelsFor(level === "A0" ? "A1" : level));
    nextStep();
  };

  const finish = async (startNow: boolean) => {
    setBusy(true);
    setError(null);
    try {
      if (level) applyLevelChoice(level);
      setLearningTrack(track);
      applyDailyPlan(minutes, reminders, { anchors, transitions }, triggerCondition);
      setStudyLevels(studyLevels);
      await markVocabDeckMigrated();
      // One level for every part: grammar starts at the tenses of the level chosen
      saveInitialTenses(await initialTensesForLevel(!level || level === "A0" ? "A1" : level));
      setRoadmapGoal(goal);
      await topUpNewWords();
      markOnboardingDone();
      onFinish(startNow);
    } catch (err) {
      setError(`Không chuẩn bị được từ vựng: ${err}`);
      setBusy(false);
    }
  };

  const skipAll = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const fallbackTrack = defaultLearningTrackForLevel(level ?? "A1");
      const fallbackMinutes = defaultDailyMinutesForTrack(fallbackTrack);
      // Defaults: A1 words, fast track for A0/A1 (or unset), Present Simple tense
      setStudyLevels(["A1"]);
      setLearningTrack(fallbackTrack);
      await markVocabDeckMigrated();
      applyDailyPlan(fallbackMinutes, reminders, { anchors, transitions });
      saveInitialTenses([...DEFAULT_INITIAL_TENSE_IDS]);
      setRoadmapGoal("work");
      await topUpNewWords().catch(() => {});
      markOnboardingDone();
      onFinish(false);
    } catch {
      setError("Chưa lưu được thiết lập. Bạn thử lại nhé.");
      setBusy(false);
    }
  };

  return (
    <div className="popup-backdrop-enter fixed inset-0 z-50 overflow-y-auto bg-[#F7F8FA] dark:bg-zinc-950">
      <div className="mx-auto flex min-h-full w-full max-w-xl flex-col px-4">
        {/* Top: back, "Bước n/4", skip, one progress bar */}
        <div className="sticky top-0 z-10 -mx-4 bg-[#F7F8FA]/95 px-4 pb-3 pt-[calc(env(safe-area-inset-top)+0.5rem)] backdrop-blur dark:bg-zinc-950/95">
          <div className="grid min-h-12 grid-cols-[1fr_auto_1fr] items-center gap-2">
            <div>
              {step > 1 && (
                <button
                  type="button"
                  aria-label="Quay lại"
                  onClick={prevStep}
                  disabled={step === TOTAL_STEPS && busy}
                  className="-ml-2 inline-flex h-12 w-12 items-center justify-center rounded-full text-slate-700 hover:bg-slate-200/60 disabled:opacity-50 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
              )}
            </div>
            <span className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-zinc-400">Bước {stepPos + 1}/{steps.length}</span>
            <div className="flex justify-end">
              <button
                onClick={skipAll}
                disabled={busy}
                className="-mr-2 inline-flex min-h-12 items-center gap-1.5 rounded-xl px-2 text-right text-sm font-medium leading-tight text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              >
                {busy && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />}
                Bỏ qua phần thiết lập
              </button>
            </div>
          </div>
          <ProgressBar value={Math.round(((stepPos + 1) / steps.length) * 100)} className="mt-2 h-1.5" />
        </div>

        <div className="flex-1 space-y-6 pb-6 pt-3">
          {error && step !== TOTAL_STEPS && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

          {step === 1 && (
            <>
              <div className="space-y-2">
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Tiếng Anh của bạn đang ở mức nào?</h1>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
                  Không sao nếu bạn đã quên gần hết: app sẽ bắt đầu từ những từ và mẫu câu cơ bản nhất, đi chậm mà chắc.
                </p>
              </div>
              <AccountRestore />
              <div className="space-y-3">
                {LEVELS.map((l) => {
                  const on = level === l.level;
                  return (
                    <button
                      key={l.level}
                      aria-pressed={on}
                      onClick={() => {
                        selectLevel(l.level);
                        setPlacementDone(false);
                      }}
                      className={`${choiceCard(on)} flex min-h-16 items-center gap-4 p-4`}
                    >
                      <span
                        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-lg font-bold ${
                          on ? "bg-teal-700 text-white dark:bg-teal-500 dark:text-zinc-950" : "bg-teal-50 text-teal-800 dark:bg-teal-400/10 dark:text-teal-300"
                        }`}
                      >
                        {l.level}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block text-base font-semibold ${on ? "text-teal-800 dark:text-teal-200" : "text-slate-900 dark:text-white"}`}>{l.label}</span>
                        <span className="mt-0.5 block text-sm leading-snug text-slate-600 dark:text-zinc-400">{l.hint}</span>
                      </span>
                      <CheckDot on={on} />
                    </button>
                  );
                })}
              </div>
              <button
                onClick={() => setPlacementOpen(true)}
                className="flex min-h-16 w-full items-center gap-4 rounded-2xl border border-teal-700/20 bg-teal-50 p-4 text-left transition-colors hover:bg-teal-100/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/40 dark:border-teal-400/20 dark:bg-teal-400/10 dark:hover:bg-teal-400/15"
              >
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white text-teal-700 dark:bg-zinc-900 dark:text-teal-300">
                  <ClipboardCheck className="h-6 w-6" />
                </span>
                <span className="min-w-0 flex-1 space-y-0.5">
                  <span className="block text-base font-semibold text-teal-900 dark:text-teal-100">
                    {placementDone && level ? `Kết quả kiểm tra: ${level} · làm lại` : "Kiểm tra nhanh (2–4 phút)"}
                  </span>
                  <span className="block text-sm leading-snug text-teal-800/80 dark:text-teal-200/80">
                    Từ vựng, ngữ pháp và nghe; câu hỏi tự dễ hơn hoặc khó hơn theo câu trả lời của bạn.
                  </span>
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 text-teal-700 dark:text-teal-300" />
              </button>
            </>
          )}

          {step === 2 && (
            <>
              <div className="space-y-2">
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Bạn muốn học từ vựng cấp nào?</h1>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
                  5.004 từ Oxford 3000 và 5000, có nghĩa tiếng Việt, câu ví dụ và phát âm. Việc học luôn bắt đầu từ A1; chọn thêm cấp cao hơn để trộn vào. Từ nào bạn đã biết thì bấm "Đã biết" là bỏ qua được.
                </p>
              </div>
              <LevelPicker value={studyLevels} onChange={setStudyLevelsState} />
              <p className="text-sm text-slate-600 dark:text-zinc-400">{mixDescription(studyLevels)}</p>
            </>
          )}

          {step === 3 && (
            <>
              <div className="space-y-2">
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Bạn học tiếng Anh để làm gì?</h1>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
                  Lộ trình mẫu câu và hội thoại sẽ ưu tiên đúng tình huống bạn cần dùng nhất (vẫn có thể đổi sau).
                </p>
              </div>
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-zinc-400">
                  Nhịp độ lộ trình
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {(
                    [
                      {
                        id: "fast" as LearningTrack,
                        title: "Giao tiếp được nhanh nhất (12 tuần)",
                        hint: "Ưu tiên nghe, nói và ôn câu trong tình huống quen thuộc (≥75% thời gian).",
                        recommended: !level || level === "A0" || level === "A1",
                      },
                      {
                        id: "full" as LearningTrack,
                        title: "Học toàn diện",
                        hint: "Cân bằng từ vựng Oxford, ngữ pháp chi tiết, đọc và phát âm.",
                        recommended: level === "A2" || level === "B1" || level === "B2" || level === "C1",
                      },
                    ] as const
                  ).map((item) => {
                    const on = track === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => selectTrack(item.id)}
                        className={`${choiceCard(on)} flex min-h-16 items-start gap-3 p-3.5`}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className={`text-sm font-semibold ${on ? "text-teal-800 dark:text-teal-200" : "text-slate-900 dark:text-white"}`}>
                              {item.title}
                            </span>
                            {item.recommended && (
                              <span className="whitespace-nowrap rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800 dark:bg-teal-400/15 dark:text-teal-300">
                                Khuyên dùng
                              </span>
                            )}
                          </span>
                          <span className="mt-0.5 block text-xs leading-snug text-slate-600 dark:text-zinc-400">{item.hint}</span>
                        </span>
                        <CheckDot on={on} small />
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="space-y-2.5">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-zinc-400">
                  Chủ đề ưu tiên
                </div>
                {([...GOALS, "all"] as RoadmapGoal[]).map((g) => {
                  const on = goal === g;
                  return (
                    <button
                      key={g}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setGoal(g)}
                      className={`${choiceCard(on)} flex min-h-16 items-center gap-4 p-4`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className={`block text-base font-semibold ${on ? "text-teal-800 dark:text-teal-200" : "text-slate-900 dark:text-white"}`}>
                          {GOAL_LABEL[g]}
                        </span>
                        <span className="mt-0.5 block text-sm leading-snug text-slate-600 dark:text-zinc-400">
                          {GOAL_HINT[g] || "Kết hợp đủ 4 chủ đề giao tiếp cốt lõi"}
                        </span>
                      </span>
                      <CheckDot on={on} />
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {step === 4 && (
            <>
              <div className="space-y-2">
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Mỗi ngày bạn học bao lâu, vào lúc nào?</h1>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
                  Ít mà đều đặn nhớ lâu hơn học dồn. Gắn việc học vào một lúc cố định trong ngày giúp tạo thói quen nhanh nhất.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {([5, 10, 15, 20, 30] as DailyMinutes[]).map((m) => {
                  const p = DAILY_PLANS[m];
                  const on = minutes === m;
                  const sub =
                    track === "fast"
                      ? m === 20
                        ? "Mặc định · nghe nói nhiều"
                        : m === 30
                          ? "24 tình huống trong ~12 tuần"
                          : `${p.newCardsPerDay} từ mới/ngày`
                      : `${p.newCardsPerDay} từ mới/ngày`;
                  return (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setMinutes(m);
                        setMinutesTouched(true);
                      }}
                      className={`${choiceCard(on)} min-h-20 p-3.5 sm:p-4`}
                    >
                      <span className="flex items-start justify-between gap-1">
                        <span className={`block text-lg font-bold ${on ? "text-teal-800 dark:text-teal-200" : "text-slate-900 dark:text-white"}`}>{m} phút</span>
                        <CheckDot on={on} small />
                      </span>
                      <span className="mt-1 block text-xs leading-snug text-slate-600 dark:text-zinc-400">{sub}</span>
                    </button>
                  );
                })}
              </div>
              {track === "fast" && (
                <p className="rounded-xl border border-teal-700/20 bg-teal-50 px-3.5 py-2.5 text-sm font-medium text-teal-900 dark:border-teal-400/20 dark:bg-teal-400/10 dark:text-teal-100">
                  30 phút/ngày → xong 24 tình huống trong ~12 tuần (giao tiếp được trong tình huống quen thuộc).
                </p>
              )}

              <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
                <label className="flex min-h-12 cursor-pointer items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-400/10 dark:text-teal-300">
                    <Bell className="h-5 w-5" />
                  </span>
                  <span className="flex-1 text-base font-semibold text-slate-900 dark:text-zinc-100">Nhắc tôi học mỗi ngày</span>
                  <input type="checkbox" checked={reminders} onChange={(e) => setReminders(e.target.checked)} className="peer sr-only" />
                  <span
                    aria-hidden="true"
                    className="relative h-7 w-12 shrink-0 rounded-full bg-slate-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-6 after:w-6 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-teal-700 peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-teal-600/40 dark:bg-zinc-700 dark:peer-checked:bg-teal-500"
                  />
                </label>
                {reminders && (
                  <div className="mt-3 space-y-3 border-t border-slate-100 pt-2 dark:border-zinc-800">
                    <button
                      type="button"
                      onClick={() => setShowMore((v) => !v)}
                      aria-expanded={showMore}
                      className="-ml-2 inline-flex min-h-12 items-center gap-1 rounded-xl px-2 text-sm font-semibold text-teal-700 hover:bg-teal-50 dark:text-teal-300 dark:hover:bg-teal-400/10"
                    >
                      {showMore ? "Ẩn bớt" : "Tùy chỉnh thêm"}
                      <ChevronDown className={`h-4 w-4 transition-transform ${showMore ? "rotate-180" : ""}`} />
                    </button>
                    {showMore && (
                      <div className="space-y-4">
                        <div className="space-y-2">
                          <span className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-zinc-400">Nhắc vào lúc nào?</span>
                          {/* The same choice of times as Settings: suggested times in one tap, or any hour and minute */}
                          <StudyTimesField bare anchors={anchors} active nightQuiet onChange={setAnchors} />
                          {isDesktopApp() && (
                            <label
                              className={`${choiceCard(transitions)} flex min-h-12 cursor-pointer items-center gap-3 px-3.5 py-2.5 text-sm font-medium text-slate-800 focus-within:ring-2 focus-within:ring-teal-600/40 dark:text-zinc-200`}
                            >
                              <input type="checkbox" checked={transitions} onChange={(e) => setTransitions(e.target.checked)} className="sr-only" />
                              <span className="flex-1">Lúc mở máy buổi sáng, hoặc vừa xong cuộc họp</span>
                              <CheckDot on={transitions} small />
                            </label>
                          )}
                        </div>

                        <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-zinc-800">
                          <span className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-zinc-400">Nhắc những từ nào?</span>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            {TRIGGER_OPTIONS.map((o) => {
                              const on = triggerCondition === o.value;
                              return (
                                <button
                                  key={o.value}
                                  type="button"
                                  onClick={() => setTriggerCondition(o.value)}
                                  aria-pressed={on}
                                  className={`${choiceCard(on)} flex min-h-12 flex-col gap-0.5 p-3`}
                                >
                                  <span className={`text-sm font-semibold ${on ? "text-teal-800 dark:text-teal-200" : "text-slate-900 dark:text-zinc-100"}`}>{o.title}</span>
                                  <span className="text-sm leading-snug text-slate-600 dark:text-zinc-400">{o.desc}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {isDesktopApp() && (
                          <p className="text-sm text-slate-600 dark:text-zinc-400">Một thẻ nhỏ ở góc màn hình, không chiếm bàn phím. Không nhắc ban đêm.</p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
              {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
            </>
          )}
        </div>

        {/* The main action, fixed at the bottom */}
        <div className="sticky bottom-0 z-10 -mx-4 space-y-1 border-t border-slate-200 bg-[#F7F8FA] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 dark:border-zinc-800 dark:bg-zinc-950">
          {step === 1 && (
            <>
              <Button size="lg" block onClick={goToLevels} disabled={!level}>
                Tiếp
              </Button>
              {!level && (
                <Button variant="ghost" block onClick={goToLevels}>
                  Chưa rõ, bỏ qua
                </Button>
              )}
            </>
          )}
          {step === 2 && (
            <Button size="lg" block onClick={nextStep}>
              Tiếp
            </Button>
          )}
          {step === 3 && (
            <Button size="lg" block onClick={nextStep}>
              Tiếp
            </Button>
          )}
          {step === 4 && (
            <>
              <Button size="lg" block onClick={() => finish(true)} disabled={busy}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {busy
                  ? "Đang chuẩn bị lộ trình…"
                  : track === "fast"
                    ? "Bắt đầu buổi nói đầu tiên ngay"
                    : `Học ${DAILY_PLANS[minutes].newCardsPerDay} từ đầu tiên ngay`}
              </Button>
              <Button variant="ghost" block onClick={() => finish(false)} disabled={busy}>
                Để sau
              </Button>
            </>
          )}
        </div>
      </div>

      {placementOpen && (
        <PlacementTest
          onClose={() => setPlacementOpen(false)}
          onDone={(choice) => {
            setPlacementOpen(false);
            selectLevel(choice);
            setPlacementDone(true);
          }}
        />
      )}
    </div>
  );
}
