import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, GraduationCap, Languages, Play, SkipForward, Zap } from "lucide-react";
import { getPattern, PATTERNS } from "@/data/patterns";
import { allSituations } from "@/data/situations";
import { getSituationProgress } from "@/services/talk/progress";
import { LOCAL_METRICS_EVENT, markBossWeekDone, pendingWeeklyBoss, type WeeklyBossChallenge } from "@/services/localMetrics";
import Conversation from "../talk/Conversation";
import { tipForStage } from "@/data/grammarTips";
import type { Pattern } from "@/types/pattern";
import { STEP_LABELS, STEPS, averageTime, masteredCount, rapidPool, type PatternState } from "@/services/patterns/progress";
import type { SentenceGameId } from "@/services/sentenceGames";
import SentenceGamesView from "../talk/SentenceGamesView";
import { buildRapidMix, buildStepTasks, type Task } from "@/services/patterns/session";
import { SKIP_PASS, type DayPlan } from "@/services/roadmap/plan";
import { GOAL_HINT, GOAL_LABEL, GOALS, type RoadmapGoal, type Stage } from "@/services/roadmap/stages";
import { isFinished, setFocus, setGoal, skipLevel, skipStage, unskipLevel, unskipStage } from "@/services/roadmap/state";
import { addStageWords } from "@/services/roadmap/words";
import { PAGE_CONTAINER } from "../dashboard/shared";
import { PATTERNS_AUTOSTART_KEY } from "../dashboard/runTask";
import InfoTip from "../ui/InfoTip";
import SpeechNoticeBanner from "../ui/SpeechNoticeBanner";
import GrammarTipCard from "../grammar/GrammarTipCard";
import Collapse from "../ui/Collapse";
import { Button, Card, ProgressBar } from "../ui/kit";
import DaySession from "../roadmap/DaySession";
import { useRoadmap } from "../roadmap/useRoadmap";
import PatternRunner from "./PatternRunner";
import TranslateRound from "./TranslateRound";
import { useBackHandler } from "@/lib/backNavigation";

/** Set by the Today screen: open the day's work at once */
export const AUTOSTART_KEY = PATTERNS_AUTOSTART_KEY;


interface Session {
  title: string;
  kind: "ladder" | "rapid-mix";
  pattern: Pattern | null;
  step: number;
  tasks: Task[];
}

const fresh: PatternState = { step: 0, due: "", box: 0, times: [], lastDay: "" };

function StepDots({ step }: { step: number }) {
  return (
    <span className="inline-flex gap-1" aria-label={`Đã xong ${step}/${STEPS} bước`}>
      {Array.from({ length: STEPS }, (_, i) => (
        <span key={i} className={`w-2 h-2 rounded-full ${i < step ? "bg-teal-700 dark:bg-teal-500" : "bg-slate-200 dark:bg-zinc-700"}`} />
      ))}
    </span>
  );
}

function GoalPicker({ current, onPick, onLater }: { current: RoadmapGoal | null; onPick: (g: RoadmapGoal) => void; onLater?: () => void }) {
  return (
    <Card className="space-y-3">
      <div>
        <p className="text-lg font-semibold text-slate-900 dark:text-zinc-100">Bạn muốn dùng tiếng Anh để làm gì?</p>
        <p className="text-sm text-slate-500 dark:text-zinc-400">App sắp xếp lộ trình nói theo mục tiêu này. Bạn đổi lại được bất cứ lúc nào.</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {GOALS.map((g) => (
          <button
            key={g}
            onClick={() => onPick(g)}
            className={`min-w-0 min-h-14 text-left rounded-xl border px-3 py-2.5 ${
              current === g
                ? "border-teal-700 bg-teal-50 text-teal-900 ring-1 ring-teal-700 dark:border-teal-500 dark:bg-teal-400/10 dark:text-teal-100 dark:ring-teal-500"
                : "border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 hover:border-teal-600/50"
            }`}
          >
            <span className="block text-sm font-semibold">{GOAL_LABEL[g]}</span>
            <span className="block text-xs text-slate-500 dark:text-zinc-400">{GOAL_HINT[g]}</span>
          </button>
        ))}
      </div>
      {onLater && (
        <button onClick={onLater} className="min-h-10 text-sm font-semibold text-teal-700 hover:underline dark:text-teal-300">
          Để sau (học theo thứ tự chung)
        </button>
      )}
    </Card>
  );
}

/** The grammar behind a stage's sentences, folded: one tap to see why they are built the way they are */
function StageGrammar({ stageId, onOpenLesson }: { stageId: string; onOpenLesson?: (lessonId: string) => void }) {
  const [shown, setShown] = useState(false);
  const tip = tipForStage(stageId);
  if (!tip) return null;
  return (
    <div className="rounded-xl bg-slate-50 dark:bg-zinc-800/50">
      <button onClick={() => setShown(!shown)} aria-expanded={shown} className="w-full min-h-11 flex items-center justify-between gap-2 px-3 py-2 text-left">
        <span className="flex items-center gap-2 min-w-0 text-sm font-semibold text-slate-700 dark:text-zinc-300">
          <GraduationCap className="w-4 h-4 shrink-0 text-teal-700 dark:text-teal-300" />
          <span className="truncate">Vì sao nói vậy? {tip.title}</span>
        </span>
        <ChevronDown className={`w-4 h-4 shrink-0 text-slate-500 transition-transform ${shown ? "rotate-180" : ""}`} />
      </button>
      <Collapse open={shown}>
        <div className="px-3 pb-3">
          <GrammarTipCard tip={tip} onOpenLesson={onOpenLesson} />
        </div>
      </Collapse>
    </div>
  );
}

/** Mẫu câu: the path of stages (one topic each), and the library of patterns under it */
export default function PatternsTab({ resetKey, onOpenGrammarLesson }: { resetKey?: number; onOpenGrammarLesson?: (lessonId: string) => void }) {
  const [session, setSession] = useState<Session | null>(null);
  const [translating, setTranslating] = useState(false);
  const [game, setGame] = useState<SentenceGameId | null>(null);
  const [boss, setBoss] = useState<{ challenge: WeeklyBossChallenge; runsBefore: number } | null>(null);
  const [, setMetricsTick] = useState(0);
  useEffect(() => {
    const bump = () => setMetricsTick((t) => t + 1);
    window.addEventListener(LOCAL_METRICS_EVENT, bump);
    return () => window.removeEventListener(LOCAL_METRICS_EVENT, bump);
  }, []);
  const [day, setDay] = useState<{ stage: Stage; plan: DayPlan } | null>(null);
  const [skipTest, setSkipTest] = useState<Stage | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [changingGoal, setChangingGoal] = useState(false);
  // Today asked for the day's work: it starts as soon as there is a goal and a plan (at once, or once the goal is picked)
  const startWanted = useRef(false);
  const [startTick, setStartTick] = useState(0);
  const takeStartWanted = () => {
    try {
      if (sessionStorage.getItem(AUTOSTART_KEY) !== "1") return;
      sessionStorage.removeItem(AUTOSTART_KEY);
      startWanted.current = true;
    } catch {
      /* the learner presses the button instead */
    }
  };
  // Tapping the tab again returns to the path (not when the tab opens: that would close the day Today just started)
  const prevResetKey = useRef(resetKey);
  useEffect(() => {
    if (prevResetKey.current === resetKey) return;
    prevResetKey.current = resetKey;
    setSession(null);
    setBoss(null);
    setGame(null);
    setTranslating(false);
    setDay(null);
    setSkipTest(null);
    startWanted.current = false;
    takeStartWanted();
    setStartTick((t) => t + 1);
  }, [resetKey]);

  useBackHandler(() => {
    if (boss) {
      setBoss(null);
      return true;
    }
    if (game) {
      setGame(null);
      return true;
    }
    if (day) {
      setDay(null);
      return true;
    }
    if (skipTest) {
      setSkipTest(null);
      return true;
    }
    if (translating) {
      setTranslating(false);
      return true;
    }
    if (session) {
      setSession(null);
      return true;
    }
    if (changingGoal) {
      setChangingGoal(false);
      return true;
    }
    return false;
  }, !!(boss || game || day || skipTest || translating || session || changingGoal));

  const { road, states, minutes, speakingMinutes, track, fastProgress, stages, current, plan, aheadPlan, finishedCount, etaText, wantedLevel, startsLower } = useRoadmap();
  // Weeks (and their boss) only exist on the 12-week track
  const weeklyBoss = track === "fast" ? pendingWeeklyBoss(stages, road, allSituations()) : null;
  const [jumping, setJumping] = useState(false);
  // The next level of the path above the one being worked on: the learner can jump to it when they know this one
  const upperLevel = current ? stages.find((s) => s.level > current.level)?.level ?? null : null;
  const leftInLevel = current ? stages.filter((s) => s.level === current.level && !isFinished(road, s.id)).length : 0;
  // The nearest level below that was jumped over (or partly skipped): the learner can go back to it
  const backLevel = current ? [...stages].reverse().find((s) => s.level < current.level && road.skipped.includes(s.id))?.level ?? null : null;
  // The level being worked on (the last one when the whole path is done)
  const level = current?.level ?? stages[stages.length - 1]?.level ?? "A1";
  const stateOf = (p: Pattern) => states[p.id] ?? fresh;

  // Starting the day: the words of the stage go to the word bank (once per stage) so they come back as cards too
  const begin = (stage: Stage, dayPlan: DayPlan) => {
    setNotice(null);
    setDay({ stage, plan: dayPlan });
    void addStageWords(stage).then((n) => {
      if (n > 0) setNotice(`Đã thêm ${n} từ của chủ đề "${stage.title}" vào danh sách từ mới.`);
    });
  };
  const startDay = () => {
    if (current && plan && plan.tasks.length > 0) begin(current, plan);
  };

  // The Today screen asks to start the day's work at once; with no goal yet, it starts when the goal is picked
  useEffect(() => {
    takeStartWanted();
    if (!startWanted.current || road.goal === null) return;
    startWanted.current = false;
    if (current && plan && plan.tasks.length > 0) begin(current, plan);
    // when the screen opens, when the flow comes back to it, and when the goal is chosen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [road.goal, startTick]);

  const learn = (p: Pattern) => {
    const step = stateOf(p).step;
    // A mastered pattern is practised in rapid-fire; the others do their next step
    if (step >= STEPS) setSession({ title: p.frame_en, kind: "rapid-mix", pattern: null, step: STEPS, tasks: buildStepTasks(p, STEPS) });
    else setSession({ title: p.frame_en, kind: "ladder", pattern: p, step: step + 1, tasks: buildStepTasks(p, step + 1) });
  };

  const rapid = () => {
    const pool = rapidPool()
      .map(getPattern)
      .filter((p): p is Pattern => !!p);
    if (pool.length > 0) setSession({ title: "Hỏi đáp nhanh", kind: "rapid-mix", pattern: null, step: STEPS, tasks: buildRapidMix(pool, 8) });
  };

  if (boss) {
    return (
      <div className={PAGE_CONTAINER}>
        <div className="flex flex-col h-[calc(100dvh-7rem)] min-h-[26rem] max-w-2xl mx-auto w-full rounded-2xl border border-slate-200 dark:border-zinc-800 overflow-hidden">
          <Conversation
            situation={boss.challenge.situation}
            challengeDefault
            onBack={() => {
              if (getSituationProgress(boss.challenge.situation.id).runs > boss.runsBefore) {
                markBossWeekDone(boss.challenge.week);
                setNotice(`Đã vượt qua Thử thách cuối Tuần ${boss.challenge.week}!`);
              }
              setBoss(null);
            }}
          />
        </div>
      </div>
    );
  }

  if (game) {
    return (
      <div className={PAGE_CONTAINER}>
        <SentenceGamesView initialGame={game} onBack={() => setGame(null)} />
      </div>
    );
  }

  if (day) {
    return (
      <div className={PAGE_CONTAINER}>
        <div className="max-w-2xl mx-auto w-full">
          <DaySession
            stage={day.stage}
            plan={day.plan}
            budgetMinutes={speakingMinutes}
            stageWordsNotice={notice}
            onOpenGrammarLesson={onOpenGrammarLesson}
            onExit={() => setDay(null)}
          />
        </div>
      </div>
    );
  }

  if (skipTest) {
    return (
      <div className={PAGE_CONTAINER}>
        <div className="max-w-2xl mx-auto w-full">
          <TranslateRound
            patterns={skipTest.patterns}
            forceNoHints
            passMark={SKIP_PASS}
            title={`Kiểm tra: ${skipTest.title}`}
            onExit={() => setSkipTest(null)}
            onDone={() => setSkipTest(null)}
            onFinish={(results) => {
              const right = results.filter((r) => r.ok).length;
              if (right >= SKIP_PASS) {
                skipStage(skipTest.id);
                setNotice(`Đúng ${right}/10: chặng "${skipTest.title}" đã được đánh dấu xong.`);
              } else {
                setNotice(`Đúng ${right}/10, cần ít nhất ${SKIP_PASS} để bỏ qua chặng "${skipTest.title}". Bạn học chặng này trước nhé.`);
              }
            }}
          />
        </div>
      </div>
    );
  }

  if (translating) {
    return (
      <div className={PAGE_CONTAINER}>
        <div className="max-w-2xl mx-auto w-full">
          <TranslateRound patterns={PATTERNS.filter((p) => p.level === level)} onExit={() => setTranslating(false)} />
        </div>
      </div>
    );
  }

  if (session) {
    return (
      <div className={PAGE_CONTAINER}>
        <div className="max-w-2xl mx-auto w-full">
          <PatternRunner key={session.title + session.step} {...session} onExit={() => setSession(null)} />
        </div>
      </div>
    );
  }

  const poolSize = rapidPool().length;
  const needsGoal = road.goal === null || changingGoal;

  return (
    <div className={PAGE_CONTAINER}>
      <div className="max-w-2xl mx-auto w-full space-y-4">
        <div>
          <div className="flex items-center gap-1">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-zinc-100">Lộ trình nói</h2>
            <InfoTip title="Cách học Lộ trình nói" compact>
              <p>
                Mỗi chặng một chủ đề: học vài mẫu câu, thay chỗ trống, ghép câu, trả lời nhanh, rồi nói một hội thoại.
                Gặp lại cùng câu nhiều lần là nói được mà không cần nghĩ.
              </p>
            </InfoTip>
          </div>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Học theo từng chặng từ mẫu câu đến hội thoại.
          </p>
          <SpeechNoticeBanner className="mt-2" />
        </div>

        {PATTERNS.length === 0 && <p className="text-sm text-slate-500 dark:text-zinc-400">Chưa có mẫu câu nào.</p>}

        {notice && (
          <p className="bar-enter rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/30 text-teal-900 dark:text-teal-200 px-3 py-2.5 text-sm" role="status">
            {notice}
          </p>
        )}

        {needsGoal ? (
          <GoalPicker
            current={road.goal}
            onPick={(g) => {
              setGoal(g);
              setChangingGoal(false);
            }}
            onLater={() => {
              setGoal("all");
              setChangingGoal(false);
            }}
          />
        ) : current && plan ? (
          <Card className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-teal-800 dark:text-teal-300">
                  Chặng {stages.indexOf(current) + 1}/{stages.length} · {GOAL_LABEL[road.goal ?? "all"]}
                </p>
                <p className="text-xl font-semibold text-slate-900 dark:text-zinc-100">{current.title}</p>
              </div>
              <button onClick={() => setChangingGoal(true)} className="shrink-0 min-h-10 px-1 text-sm font-semibold text-teal-700 hover:underline dark:text-teal-300">
                Đổi mục tiêu
              </button>
            </div>
            {plan.tasks.length > 0 ? (
              <Button size="lg" block onClick={startDay}>
                <Play className="w-5 h-5" aria-hidden="true" /> Bắt đầu hôm nay (~{plan.minutes} phút)
              </Button>
            ) : (
              <p className="rounded-xl bg-slate-50 dark:bg-zinc-800/50 px-3 py-2.5 text-sm text-slate-700 dark:text-zinc-300">
                {plan.complete ? "Chặng này đã hoàn thành." : "Hôm nay bạn đã xong phần được lên lịch của chặng này. Nghỉ đến ngày mai sẽ nhớ lâu hơn, hoặc bạn có thể học tiếp bước sau ngay."}
                {aheadPlan && aheadPlan.tasks.length > 0 && (
                  <span className="block mt-2">
                    <Button variant="secondary" size="md" block onClick={() => begin(current, aheadPlan)}>
                      <Play className="w-4 h-4" aria-hidden="true" /> Học tiếp bước sau ngay (~{aheadPlan.minutes} phút)
                    </Button>
                  </span>
                )}
              </p>
            )}
            <div className="space-y-1.5">
              <div aria-label="Tiến độ lộ trình">
                <ProgressBar value={(finishedCount / Math.max(1, stages.length)) * 100} />
              </div>
              <p className="text-sm text-slate-500 dark:text-zinc-400">
                {track === "fast"
                  ? `${fastProgress.label} · Chặng này ~${plan.minutes} phút`
                  : finishedCount >= 3
                    ? `Đã xong ${finishedCount}/${stages.length} chặng · còn ${etaText} nếu học ${minutes} phút mỗi ngày`
                    : `Đã xong ${finishedCount}/${stages.length} chặng · Chặng này ~${plan.minutes} phút`}
              </p>
            </div>
            {startsLower && (
              <p className="text-sm text-slate-500 dark:text-zinc-400">
                Mẫu câu {wantedLevel} chưa có, nên lộ trình tạm bắt đầu từ {stages[0].level}. Bạn vẫn học từ vựng {wantedLevel} như bình thường.
              </p>
            )}
            <p className="text-sm text-slate-700 dark:text-zinc-300">
              Chặng này: {current.patterns.map((p) => p.frame_en).join("  ·  ")}
            </p>
            <StageGrammar stageId={current.id} onOpenLesson={onOpenGrammarLesson} />

            {upperLevel &&
              (jumping ? (
                <div className="rounded-xl bg-slate-50 dark:bg-zinc-800/50 p-3 space-y-2 text-sm text-slate-700 dark:text-zinc-300">
                  <p>
                    Đánh dấu {leftInLevel} chặng {current.level} còn lại là đã biết và chuyển sang {upperLevel}? Nhầm thì quay lại được, hoặc mở lại từng chặng ở danh sách dưới.
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      onClick={() => {
                        const n = skipLevel(stages, current.level);
                        setJumping(false);
                        setNotice(`Đã bỏ qua ${n} chặng ${current.level}. Bạn đang ở cấp ${upperLevel}.`);
                      }}
                    >
                      Nhảy lên {upperLevel}
                    </Button>
                    <Button variant="secondary" onClick={() => setJumping(false)}>
                      Không
                    </Button>
                  </div>
                </div>
              ) : (
                <button onClick={() => setJumping(true)} className="min-h-10 text-sm font-semibold text-teal-700 hover:underline dark:text-teal-300">
                  Đã vững {current.level}? Nhảy lên cấp {upperLevel}
                </button>
              ))}
            {backLevel && (
              <button
                onClick={() => {
                  const n = unskipLevel(stages, backLevel);
                  setNotice(`Đã mở lại ${n} chặng ${backLevel}. Bạn học tiếp từ chặng đầu chưa xong của ${backLevel}.`);
                }}
                className="block min-h-10 text-sm font-semibold text-teal-700 hover:underline dark:text-teal-300"
              >
                Nhảy nhầm? Quay lại học {backLevel}
              </button>
            )}
          </Card>
        ) : (
          <Card className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-green-50 text-green-700 dark:bg-green-500/10 dark:text-green-300">
              <Check className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="text-sm text-slate-700 dark:text-zinc-300">
              🎉 Bạn đã đi hết lộ trình {level}! Bạn vẫn luyện thêm bằng "Hỏi đáp nhanh" và "Dịch câu" bên dưới.
            </p>
          </Card>
        )}

        {weeklyBoss && (
          <Card className="space-y-2.5 border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/20">
            <div className="space-y-1">
              <p className="text-sm font-bold text-amber-950 dark:text-amber-100">
                Thử thách trùm Tuần {weeklyBoss.week}: Nói trọn 2 hội thoại
              </p>
              <p className="text-xs text-amber-900/90 dark:text-amber-200/90">
                Trộn 2 tình huống bạn vừa hoàn thành ({weeklyBoss.stageTitles[0]} + {weeklyBoss.stageTitles[1]}), không xem gợi ý.
              </p>
            </div>
            <Button
              size="md"
              variant="secondary"
              block
              onClick={() =>
                setBoss({
                  challenge: weeklyBoss,
                  runsBefore: getSituationProgress(weeklyBoss.situation.id).runs,
                })
              }
            >
              <Play className="w-4 h-4" aria-hidden="true" /> Bắt đầu thử thách Tuần {weeklyBoss.week}
            </Button>
          </Card>
        )}

        {PATTERNS.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            <button onClick={() => setTranslating(true)} className="motion-lift min-w-0 text-left rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 md:p-4 flex items-center gap-3 shadow-[0_1px_3px_rgba(15,23,42,0.05)] hover:border-teal-600/50">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-400/10 dark:text-teal-300">
                <Languages className="w-5 h-5" />
              </span>
              <span className="min-w-0">
                <span className="block font-semibold text-slate-900 dark:text-zinc-100">Dịch câu</span>
                <span className="block text-sm text-slate-500 dark:text-zinc-400">10 câu, có đồng hồ</span>
              </span>
            </button>
            {poolSize > 0 && (
              <button onClick={rapid} className="motion-lift min-w-0 text-left rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 md:p-4 flex items-center gap-3 shadow-[0_1px_3px_rgba(15,23,42,0.05)] hover:border-teal-600/50">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-400/10 dark:text-teal-300">
                  <Zap className="w-5 h-5" />
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold text-slate-900 dark:text-zinc-100">Hỏi đáp nhanh</span>
                  <span className="block text-sm text-slate-500 dark:text-zinc-400">
                    {poolSize} mẫu đã học · thuộc {masteredCount()}/{PATTERNS.length}
                  </span>
                </span>
              </button>
            )}
          </div>
        )}

        {PATTERNS.length > 0 && (
          <Card className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Trò chơi luyện câu (≤2 phút)</p>
              <span className="text-xs text-slate-500 dark:text-zinc-400">Nghe · Xếp · Nói nhanh</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setGame("ask_answer")}
                className="motion-lift min-h-12 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/70 dark:bg-zinc-800/60 px-2.5 py-2 text-xs font-semibold text-slate-800 dark:text-zinc-200 hover:border-teal-600/60"
              >
                Hỏi – đáp
              </button>
              <button
                type="button"
                onClick={() => setGame("order_dialogue")}
                className="motion-lift min-h-12 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/70 dark:bg-zinc-800/60 px-2.5 py-2 text-xs font-semibold text-slate-800 dark:text-zinc-200 hover:border-teal-600/60"
              >
                Xếp hội thoại
              </button>
              <button
                type="button"
                onClick={() => setGame("speed_speak")}
                className="motion-lift min-h-12 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/70 dark:bg-zinc-800/60 px-2.5 py-2 text-xs font-semibold text-slate-800 dark:text-zinc-200 hover:border-teal-600/60"
              >
                Nói nhanh
              </button>
            </div>
          </Card>
        )}

        <div className="space-y-2">
          <h3 className="pt-2 text-sm font-semibold text-slate-500 dark:text-zinc-400">Các chặng</h3>
          {stages.map((stage, i) => {
            const status = road.done.includes(stage.id) ? "done" : road.skipped.includes(stage.id) ? "skipped" : stage === current ? "current" : "later";
            const isOpen = open === stage.id;
            return (
              // A closed stage row lifts under the mouse like the other cards that open something (not once open)
              <div
                key={stage.id}
                className={`${isOpen ? "" : "motion-lift"} rounded-2xl border ${status === "current" ? "border-teal-600/60 dark:border-teal-500/50" : "border-slate-200 dark:border-zinc-800"} bg-white dark:bg-zinc-900 shadow-[0_1px_3px_rgba(15,23,42,0.05)]`}
              >
                <button onClick={() => setOpen(isOpen ? null : stage.id)} className="w-full min-h-14 flex items-center gap-3 p-3.5 text-left" aria-expanded={isOpen}>
                  <span
                    className={`shrink-0 w-8 h-8 rounded-full text-xs font-bold inline-flex items-center justify-center ${
                      status === "done" || status === "skipped"
                        ? "bg-green-600 text-white"
                        : status === "current"
                          ? "bg-teal-700 text-white dark:bg-teal-700"
                          : "bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300"
                    }`}
                  >
                    {status === "done" || status === "skipped" ? <Check className="w-4 h-4" aria-hidden="true" /> : i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-slate-900 dark:text-zinc-100">{stage.title}</span>
                    <span className="block text-sm text-slate-500 dark:text-zinc-400">
                      {stage.patterns.length} mẫu câu · {stage.words.length} từ
                      {status === "skipped" ? " · đã biết rồi" : status === "done" ? " · đã xong" : ""}
                    </span>
                  </span>
                  <ChevronDown className={`w-4 h-4 shrink-0 text-slate-500 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                </button>
                <Collapse open={isOpen}>
                  <div className="px-3.5 pb-3.5 space-y-2">
                    <StageGrammar stageId={stage.id} onOpenLesson={onOpenGrammarLesson} />
                    {stage.patterns.map((p) => {
                      const s = stateOf(p);
                      const avg = averageTime(s);
                      return (
                        <button key={p.id} onClick={() => learn(p)} className="motion-lift w-full text-left rounded-xl border border-slate-200 dark:border-zinc-800 p-3 space-y-0.5 hover:border-teal-600/50">
                          <span className="flex items-center justify-between gap-2">
                            <span className="min-w-0 font-semibold text-slate-900 dark:text-zinc-100">{p.frame_en}</span>
                            <StepDots step={s.step} />
                          </span>
                          <span className="block text-sm text-slate-700 dark:text-zinc-300">{p.frame_vi}</span>
                          <span className="block text-xs text-slate-500 dark:text-zinc-400">
                            {s.step >= STEPS ? "Đã thuộc · bấm để hỏi đáp nhanh" : s.step === 0 ? "Chưa học" : `Tiếp theo: ${STEP_LABELS[s.step]}`}
                            {avg !== null ? ` · trả lời trung bình ${(avg / 1000).toFixed(1)} giây` : ""}
                          </span>
                        </button>
                      );
                    })}
                    {status === "skipped" && (
                      <Button
                        variant="secondary"
                        size="sm"
                        className="w-full min-h-11"
                        onClick={() => {
                          unskipStage(stage.id);
                          setNotice(`Chặng "${stage.title}" được mở lại: bạn đang học chặng này.`);
                        }}
                      >
                        Học lại chặng này
                      </Button>
                    )}
                    {status !== "done" && status !== "skipped" && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {status !== "current" && (
                          <Button variant="secondary" size="sm" className="flex-1 min-h-11" onClick={() => setFocus(stage.id)}>
                            Học chặng này
                          </Button>
                        )}
                        <Button variant="ghost" size="sm" className="flex-1 min-h-11" onClick={() => setSkipTest(stage)}>
                          <SkipForward className="w-4 h-4" /> Làm bài kiểm tra để bỏ qua
                        </Button>
                      </div>
                    )}
                  </div>
                </Collapse>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
