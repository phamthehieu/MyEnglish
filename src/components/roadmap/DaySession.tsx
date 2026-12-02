import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, GraduationCap, PartyPopper } from "lucide-react";
import { tipForStage } from "@/data/grammarTips";
import { getPattern } from "@/data/patterns";
import { getSituation } from "@/data/situations";
import type { Pattern } from "@/types/pattern";
import { getLearningTrack } from "@/services/learnerProfile";
import { getPatternState, STEPS } from "@/services/patterns/progress";
import { buildCompactDayOneTasks, buildRapidMix, buildStepTasks, type Task } from "@/services/patterns/session";
import { getSituationProgress } from "@/services/talk/progress";
import type { DayPlan } from "@/services/roadmap/plan";
import { TEST_PASS } from "@/services/roadmap/plan";
import { MINUTES, patternsPerDayForMinutes, type Stage } from "@/services/roadmap/stages";
import { getRoadmap, markConversed, markDone, markTested, markTipSeen } from "@/services/roadmap/state";
import {
  buildCompactDayOneSituation,
  DAY_ONE_CANDO_STATEMENT,
  DAY_ONE_PATTERN_IDS,
  markDayOneQuickWinDone,
  shouldRunFastDayOne,
} from "@/services/roadmap/words";
import GrammarTipCard from "@/components/grammar/GrammarTipCard";
import PatternRunner from "@/components/patterns/PatternRunner";
import TranslateRound from "@/components/patterns/TranslateRound";
import Conversation from "@/components/talk/Conversation";
import { DayFlowNext, useDayFlow } from "@/components/dashboard/DayFlowContext";
import { DayDoneIllustration } from "@/components/ui/illustrations";
import { triggerConfetti } from "@/utils/confetti";
import { StepIn } from "@/components/ui/Motion";

/** One screen of the day: a part of a task (a task with two steps is two screens) */
type Screen =
  | { kind: "tip" }
  | { kind: "review"; patternIds: string[] }
  | { kind: "step"; patternId: string; step: number }
  | { kind: "test" }
  | { kind: "conversation"; situationId: string; compactDayOne?: boolean };

function screensOf(plan: DayPlan): Screen[] {
  return plan.tasks.flatMap<Screen>((t) => {
    if (t.kind === "review") return [{ kind: "review", patternIds: t.patternIds }];
    if (t.kind === "step") return t.steps.map((step) => ({ kind: "step" as const, patternId: t.patternId, step }));
    if (t.kind === "test") return [{ kind: "test" }];
    return [{ kind: "conversation", situationId: t.situationId }];
  });
}

/** Today's work on the path, one screen after the other, then what it came to */
export default function DaySession({
  stage,
  plan,
  budgetMinutes = 0,
  stageWordsNotice,
  onOpenGrammarLesson,
  onExit,
}: {
  stage: Stage;
  plan: DayPlan;
  budgetMinutes?: number;
  stageWordsNotice?: string | null;
  onOpenGrammarLesson?: (lessonId: string) => void;
  onExit: () => void;
}) {
  const [dayOne] = useState(() =>
    shouldRunFastDayOne(stage.id, getLearningTrack(), getSituationProgress("introduce-yourself").runs)
  );
  // The first day of a stage opens with its grammar tip (decided once; skipped in Day-1 quick win for <=15m finish)
  const [withTip] = useState(() => !dayOne && !!tipForStage(stage.id) && !getRoadmap().tipSeen.includes(stage.id));
  const [extraScreens, setExtraScreens] = useState<Screen[]>([]);
  // Day-1 patterns still to learn (decided once): coming back after "Để sau" goes straight to what is left
  const [dayOnePatternIds] = useState(() =>
    DAY_ONE_PATTERN_IDS.filter((id) => !!getPattern(id) && getPatternState(id).step < 2)
  );
  const baseScreens = useMemo<Screen[]>(() => {
    if (dayOne) {
      return [
        ...dayOnePatternIds.map((patternId) => ({
          kind: "step" as const,
          patternId,
          step: 2,
        })),
        { kind: "conversation" as const, situationId: "introduce-yourself", compactDayOne: true },
      ];
    }
    return [...(withTip ? [{ kind: "tip" as const }] : []), ...screensOf(plan)];
  }, [dayOne, dayOnePatternIds, plan, withTip]);
  const screens = useMemo<Screen[]>(() => [...baseScreens, ...extraScreens], [baseScreens, extraScreens]);
  const [index, setIndex] = useState(0);
  const prepared = useRef(new Map<number, Task[]>());
  const talkRunsBefore = useRef(0);
  // Day-1: the win counts only when the short introduction talk was played to its end (leaving it halfway does not)
  const [dayOneTalked, setDayOneTalked] = useState(false);
  const [dayOneCelebrated, setDayOneCelebrated] = useState(false);
  const screen = screens[index];
  const finished = index >= screens.length;
  const next = () => setIndex((i) => i + 1);

  /** When daily speaking minutes cover test + conversation right after finishing step 4, unlock them in the same session */
  const unlockNextIfEligible = () => {
    if (dayOne) return;
    const perDay = patternsPerDayForMinutes(budgetMinutes);
    if (budgetMinutes < perDay * MINUTES.rapid + MINUTES.test + MINUTES.conversation) return;
    const road = getRoadmap();
    const allLearned = stage.patterns.every((p) => getPatternState(p.id).step >= STEPS);
    if (!allLearned) return;
    setExtraScreens((prev) => {
      const existing = [...baseScreens, ...prev];
      if (!road.tested.includes(stage.id)) {
        return existing.some((s) => s.kind === "test") ? prev : [...prev, { kind: "test" }];
      }
      if (
        stage.conversationId &&
        !road.conversed.includes(stage.id) &&
        !existing.some((s) => s.kind === "conversation")
      ) {
        return [...prev, { kind: "conversation", situationId: stage.conversationId }];
      }
      return prev;
    });
  };
  // Opened by the day's flow: the end leads to the next thing of the day, the path itself becomes the quiet way out
  const inFlow = useDayFlow().current === "speaking";

  // A step that cannot be done (the one before it did not pass) is skipped
  const blocked = !dayOne && screen?.kind === "step" && getPatternState(screen.patternId).step < screen.step - 1;
  useEffect(() => {
    if (blocked) next();
  }, [blocked, index]);

  // The talk has no end of its own: it counts as played when its number of runs went up
  useEffect(() => {
    if (screen?.kind === "conversation") talkRunsBefore.current = getSituationProgress(screen.situationId).runs;
  }, [screen]);

  const tasksFor = (i: number, make: () => Task[]) => {
    if (!prepared.current.has(i)) prepared.current.set(i, make());
    return prepared.current.get(i)!;
  };

  // When the last screen is done: the stage is finished if all its parts are (or record Day-1 quick win)
  const [stageDone, setStageDone] = useState(false);
  const stageCelebrated = useRef(false);
  useEffect(() => {
    if (!finished) return;
    if (dayOne) {
      if (dayOneTalked && !dayOneCelebrated) {
        setDayOneCelebrated(true);
        markDayOneQuickWinDone();
        // A big moment: short confetti (M10)
        triggerConfetti(1200);
      }
      return;
    }
    const road = getRoadmap();
    const allLearned = stage.patterns.every((p) => getPatternState(p.id).step >= STEPS);
    const talked = !stage.conversationId || road.conversed.includes(stage.id);
    if (allLearned && road.tested.includes(stage.id) && talked) {
      // A stage finished just now (not one done before) is a big moment: short confetti, once (M10)
      const firstTime = !road.done.includes(stage.id);
      markDone(stage.id);
      setStageDone(true);
      if (firstTime && !stageCelebrated.current) {
        stageCelebrated.current = true;
        triggerConfetti(1200);
      }
    }
  }, [finished, stage, dayOne, dayOneTalked, dayOneCelebrated]);

  if (finished) {
    if (dayOne && !dayOneTalked) {
      const talkIndex = screens.findIndex((s) => s.kind === "conversation");
      return (
        <div className="space-y-4 animate-step-in-right">
          <div className="rounded-2xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/30 p-5 text-center space-y-2">
            <h2 className="text-lg font-bold text-teal-950 dark:text-teal-100">Bạn đã học xong 3 mẫu câu tự giới thiệu</h2>
            <p className="text-sm text-teal-900 dark:text-teal-200">
              Còn một bước: nói trọn đoạn hội thoại ngắn (3 lượt) để hoàn thành buổi đầu tiên.
            </p>
          </div>
          {talkIndex >= 0 && (
            <button
              onClick={() => setIndex(talkIndex)}
              className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
            >
              Nói hội thoại tự giới thiệu
            </button>
          )}
          <button onClick={onExit} className="w-full min-h-11 text-sm font-semibold text-slate-600 hover:underline dark:text-zinc-400">
            Để sau
          </button>
        </div>
      );
    }
    if (dayOne) {
      return (
        <div className="space-y-4">
          {/* The celebration pops in, its "Tôi có thể…" line comes just after it (M10) */}
          <div className="rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 p-5 text-center space-y-3 animate-celebrate-pop">
            <DayDoneIllustration className="mx-auto h-24 w-24" />
            <h2 className="text-xl font-extrabold text-emerald-950 dark:text-emerald-100">
              Bạn vừa tự giới thiệu bằng tiếng Anh!
            </h2>
            <p className="text-sm text-emerald-900 dark:text-emerald-200">
              Chỉ trong buổi đầu tiên, bạn đã ghép xong tên, quê quán và nghề nghiệp để nói chuyện với người đối diện.
            </p>
            <div
              className="inline-flex items-center gap-2 rounded-full border border-emerald-300 bg-white px-3.5 py-2 text-sm font-semibold text-emerald-900 animate-rise-in dark:border-emerald-700 dark:bg-zinc-900 dark:text-emerald-200"
              style={{ animationDelay: "120ms" }}
            >
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>{DAY_ONE_CANDO_STATEMENT}</span>
            </div>
          </div>
          <DayFlowNext task="speaking" />
          {inFlow ? (
            <button onClick={onExit} className="w-full min-h-11 text-sm font-semibold text-emerald-800 hover:underline dark:text-emerald-300">
              Xem lộ trình nói
            </button>
          ) : (
            <button onClick={onExit} className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold">
              Xong
            </button>
          )}
        </div>
      );
    }
    return (
      <div className="space-y-4">
        {/* The end of the day pops in; a finished stage's "Bạn đã nói được" comes just after it (M10) */}
        <div className="rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 p-4 space-y-2 animate-celebrate-pop">
          <p className="font-bold text-emerald-900 dark:text-emerald-200 inline-flex items-center gap-2">
            <PartyPopper className="w-5 h-5" aria-hidden="true" /> {stageDone ? `Xong chặng "${stage.title}"!` : "Xong phần hôm nay!"}
          </p>
          {stageDone ? (
            <div className="space-y-2 animate-rise-in" style={{ animationDelay: "120ms" }}>
              <p className="text-sm text-emerald-900 dark:text-emerald-100">Bạn đã nói được:</p>
              <ul className="text-sm text-emerald-900 dark:text-emerald-100 list-disc pl-5">
                {stage.patterns.map((p: Pattern) => (
                  <li key={p.id}>{p.frame_en}</li>
                ))}
              </ul>
              <p className="text-sm text-emerald-900 dark:text-emerald-100">Chặng tiếp theo đã mở.</p>
            </div>
          ) : (
            <p className="text-sm text-emerald-900 dark:text-emerald-100">Bấm Xong để xem phần tiếp theo của chặng. Các bước của một mẫu câu cách nhau một ngày để nhớ lâu hơn.</p>
          )}
        </div>
        <DayFlowNext task="speaking" />
        {inFlow ? (
          <button onClick={onExit} className="w-full min-h-11 text-sm font-semibold text-emerald-800 hover:underline dark:text-emerald-300">
            Xem lộ trình nói
          </button>
        ) : (
          <button onClick={onExit} className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold">
            Xong
          </button>
        )}
      </div>
    );
  }

  const label = `Chặng: ${stage.title} · phần ${Math.min(index + 1, screens.length)}/${screens.length}`;

  const noticeBanner = stageWordsNotice ? (
    <p
      role="status"
      className="mb-3 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/30 text-teal-900 dark:text-teal-200 px-3 py-2.5 text-sm"
    >
      {stageWordsNotice}
    </p>
  ) : null;

  if (blocked) return <p className="text-sm text-slate-600 dark:text-zinc-400">Đang chuyển…</p>;

  const renderScreen = () => {
    if (screen.kind === "tip") {
      const tip = tipForStage(stage.id)!;
      return (
        <div className="space-y-3">
          <div className="rounded-2xl border border-cyan-300 dark:border-cyan-800 bg-white dark:bg-zinc-900 p-3.5 md:p-4 space-y-3">
            <p className="text-xs font-semibold text-cyan-800 dark:text-cyan-300 inline-flex items-center gap-1.5">
              <GraduationCap className="w-4 h-4" aria-hidden="true" /> Trước khi bắt đầu: ngữ pháp của chặng "{stage.title}"
            </p>
            <GrammarTipCard
              tip={tip}
              onOpenLesson={
                onOpenGrammarLesson
                  ? (lessonId) => {
                      markTipSeen(stage.id);
                      onOpenGrammarLesson(lessonId);
                    }
                  : undefined
              }
            />
          </div>
          <button
            onClick={() => {
              markTipSeen(stage.id);
              next();
            }}
            className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
          >
            Đã hiểu, học tiếp
          </button>
          <button onClick={next} className="w-full min-h-11 text-xs font-semibold underline underline-offset-2 text-slate-600 dark:text-zinc-400">
            Để sau, vào học luôn
          </button>
        </div>
      );
    }

    if (screen.kind === "review") {
      const patterns = screen.patternIds.map(getPattern).filter((p): p is Pattern => !!p);
      return (
        <PatternRunner
          key={index}
          title="Ôn lại"
          kind="rapid-mix"
          pattern={null}
          step={STEPS}
          tasks={tasksFor(index, () => buildRapidMix(patterns, 4))}
          onExit={onExit}
          onDone={next}
        />
      );
    }

    if (screen.kind === "step") {
      const pattern = getPattern(screen.patternId)!;
      return (
        <PatternRunner
          key={index}
          title={pattern.frame_en}
          kind="ladder"
          pattern={pattern}
          step={screen.step}
          // Day-1 sittings teach steps 1 and 2 together: both are recorded so day 2 goes on from step 3
          fromStep={dayOne ? 1 : undefined}
          tasks={tasksFor(index, () => (dayOne ? buildCompactDayOneTasks(pattern) : buildStepTasks(pattern, screen.step)))}
          onExit={onExit}
          onDone={() => {
            unlockNextIfEligible();
            next();
          }}
        />
      );
    }

    if (screen.kind === "test") {
      return (
        <TranslateRound
          key={index}
          patterns={stage.patterns}
          title={`Thử thách: ${stage.title}`}
          passMark={TEST_PASS}
          studied
          forceFullHints={stage.level === "A1" || stage.level === "A2"}
          onExit={onExit}
          onDone={next}
          onFinish={(results) => {
            if (results.filter((r) => r.ok).length >= TEST_PASS) {
              markTested(stage.id);
              unlockNextIfEligible();
            }
          }}
        />
      );
    }

    const rawSituation = getSituation(screen.situationId);
    if (!rawSituation) return null;
    const situation = screen.compactDayOne ? buildCompactDayOneSituation(rawSituation) : rawSituation;
    return (
      <div className="space-y-2">
        <p className="text-xs text-slate-600 dark:text-zinc-400">{label}</p>
        <div className="flex flex-col h-[calc(100dvh-13.5rem)] min-h-[24rem] rounded-2xl border border-slate-200 dark:border-zinc-800 overflow-hidden">
          <Conversation
            key={index}
            situation={situation}
            backLabel="Tiếp tục"
            onBack={() => {
              if (screen.compactDayOne) {
                if (getSituationProgress(rawSituation.id).runs > talkRunsBefore.current) setDayOneTalked(true);
              } else if (getSituationProgress(rawSituation.id).runs > talkRunsBefore.current) {
                markConversed(stage.id);
              }
              next();
            }}
          />
        </div>
      </div>
    );
  };

  return (
    <>
      {noticeBanner}
      {/* Each screen of the day comes in from the right (M5); enter only, so heights never jump */}
      <StepIn stepKey={index}>{renderScreen()}</StepIn>
    </>
  );
}
