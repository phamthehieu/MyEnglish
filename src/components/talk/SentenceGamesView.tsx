import { useEffect, useMemo, useRef, useState } from "react";
import { HelpCircle, ListOrdered, Mic, RotateCcw, Timer, Turtle, Volume2, X } from "lucide-react";
import { PATTERNS } from "@/data/patterns";
import { allSituations } from "@/data/situations";
import { chosenLevel } from "@/services/learnerProfile";
import { asrAvailable } from "@/services/pronunciationCheck";
import { answeredSentence } from "@/services/learningLinks";
import { addSpeakingMinutes } from "@/services/localMetrics";
import { judgeSpoken } from "@/services/talk/engine";
import { handleSpeak } from "@/components/review/speech";
import MicButton, { PracticeTop } from "./MicButton";
import { useMic } from "./useMic";
import { useBoxHeight } from "@/components/ui/WordTileBoard";
import { Button, Card } from "@/components/ui/kit";
import { DrawCheck, FeedbackNote, StepIn } from "@/components/ui/Motion";
import { useAnswerMotion, useFlip, type AnswerKind } from "@/lib/motion";
import {
  buildAskAnswerGame,
  buildOrderDialogueGame,
  buildSpeedSpeakGame,
  type DialogueOrderStep,
  type SentenceGameId,
} from "@/services/sentenceGames";

const SPEED_LIMIT_SEC = 12;
const PARTNER_SLOW = 0.65;

const GAME_META: Record<SentenceGameId, { title: string; subtitle: string; icon: typeof HelpCircle }> = {
  ask_answer: {
    title: "Hỏi – đáp",
    subtitle: "Nghe câu hỏi và chọn hoặc nói câu trả lời phù hợp.",
    icon: HelpCircle,
  },
  order_dialogue: {
    title: "Xếp hội thoại",
    subtitle: "Nghe từng câu và sắp lại đúng thứ tự cuộc nói chuyện.",
    icon: ListOrdered,
  },
  speed_speak: {
    title: "Nói nhanh",
    subtitle: "Đếm ngược 12 giây · nói câu tiếng Anh theo gợi ý tiếng Việt.",
    icon: Timer,
  },
};

export default function SentenceGamesView({
  initialGame,
  onBack,
}: {
  initialGame: SentenceGameId;
  onBack: () => void;
}) {
  const [game, setGame] = useState<SentenceGameId>(initialGame);
  const [roundKey, setRoundKey] = useState(0);
  const level = chosenLevel();
  const preferredCefr = level && level !== "A0" ? level : "A1";

  const levelPatterns = useMemo(() => {
    const match = PATTERNS.filter((p) => p.level === preferredCefr);
    return match.length >= 3 ? match : PATTERNS;
  }, [preferredCefr]);

  const askItems = useMemo(() => buildAskAnswerGame(levelPatterns, 5), [levelPatterns, roundKey]);
  const orderRound = useMemo(() => buildOrderDialogueGame(allSituations(), preferredCefr), [preferredCefr, roundKey]);
  const speedItems = useMemo(
    () => buildSpeedSpeakGame(levelPatterns, allSituations(), 5, Math.random, preferredCefr),
    [levelPatterns, preferredCefr, roundKey]
  );

  const meta = GAME_META[game];
  const restart = () => setRoundKey((k) => k + 1);

  return (
    <div className="max-w-2xl mx-auto w-full space-y-4">
      <div className="flex flex-wrap gap-2">
        {(Object.keys(GAME_META) as SentenceGameId[]).map((id) => {
          const Icon = GAME_META[id].icon;
          const active = game === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setGame(id)}
              aria-pressed={active}
              className={`min-h-11 px-3.5 rounded-full text-sm font-semibold inline-flex items-center gap-1.5 border transition-colors motion-reduce:transition-none ${
                active
                  ? "bg-teal-700 border-teal-700 text-white dark:bg-teal-700 dark:border-teal-700"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">{GAME_META[id].title}</span>
            </button>
          );
        })}
      </div>

      {game === "ask_answer" && (
        <AskAnswerRunner key={`ask-${roundKey}`} items={askItems} meta={meta} onRestart={restart} onBack={onBack} />
      )}
      {game === "order_dialogue" && (
        <OrderDialogueRunner key={`ord-${roundKey}`} round={orderRound} meta={meta} onRestart={restart} onBack={onBack} />
      )}
      {game === "speed_speak" && (
        <SpeedSpeakRunner key={`spd-${roundKey}`} items={speedItems} meta={meta} onRestart={restart} onBack={onBack} />
      )}
    </div>
  );
}

/** What an answer got: the words under it, and how they come in (no motion for a microphone problem) */
interface Verdict {
  ok: boolean;
  msg: string;
  motion?: AnswerKind;
}

/**
 * The verdict takes the answer's place: it pops (right), pops less (close) or shakes (a miss the app judged) as it
 * comes in; a self-rated "Chưa" stays still.
 * Played once it is on screen: nothing waits for it.
 */
function useVerdictMotion(verdict: Verdict | null) {
  const { ref, play } = useAnswerMotion();
  useEffect(() => {
    if (verdict?.motion) play(verdict.motion);
  }, [verdict, play]);
  return ref;
}

function GameFinishedCard({
  right,
  total,
  onRestart,
  onBack,
}: {
  right: number;
  total: number;
  onRestart: () => void;
  onBack: () => void;
}) {
  useEffect(() => {
    addSpeakingMinutes(1.5);
  }, []);
  return (
    <Card className="space-y-4 text-center py-6">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
        <DrawCheck className="w-6 h-6" strokeWidth={2} />
      </div>
      <div className="space-y-1">
        <p className="text-lg font-bold text-slate-900 dark:text-white">Hoàn thành vòng chơi!</p>
        <p className="text-sm text-slate-600 dark:text-zinc-400">
          Bạn trả lời đúng {right}/{total} lượt. Tiếp tục luyện thêm vòng mới để giữ phản xạ nhé.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button size="lg" onClick={onRestart}>
          <RotateCcw className="w-4 h-4" aria-hidden="true" /> Chơi lại
        </Button>
        <Button size="lg" variant="secondary" onClick={onBack}>
          Quay lại
        </Button>
      </div>
    </Card>
  );
}

function AskAnswerRunner({
  items,
  meta,
  onRestart,
  onBack,
}: {
  items: ReturnType<typeof buildAskAnswerGame>;
  meta: (typeof GAME_META)["ask_answer"];
  onRestart: () => void;
  onBack: () => void;
}) {
  const canSpeak = asrAvailable();
  const mic = useMic();
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [selfRevealed, setSelfRevealed] = useState(false);
  // The options hold the answer: shown only when asked for, so the learner first tries to say it (A6)
  const [showOptions, setShowOptions] = useState(false);

  const item = items[index];
  useEffect(() => {
    setVerdict(null);
    setSelfRevealed(false);
    setShowOptions(false);
    if (item) handleSpeak(item.askEn);
  }, [index, item]);
  const verdictRef = useVerdictMotion(verdict);

  if (items.length === 0) {
    return (
      <Card className="space-y-3 text-center">
        <p className="text-sm text-slate-600 dark:text-zinc-400">Chưa có đủ dữ liệu câu hỏi cho cấp độ này.</p>
        <Button variant="secondary" onClick={onBack}>
          Quay lại
        </Button>
      </Card>
    );
  }

  if (!item) {
    return <GameFinishedCard right={score} total={items.length} onRestart={onRestart} onBack={onBack} />;
  }

  // `unaided`: said without seeing it (picking it among options is only recognising it)
  // motion null: a self-rated "Chưa" stays still (an honest "not yet" is never met with a shake)
  const settle = (ok: boolean, msg: string, unaided: boolean, motion: AnswerKind | null = ok ? "ok" : "wrong") => {
    if (verdict) return;
    mic.cancel();
    if (ok) setScore((s) => s + 1);
    setVerdict({ ok, msg, motion: motion ?? undefined });
    answeredSentence("patterns", item.targetEn, { ok, unaided: ok && unaided });
    if (!selfRevealed) handleSpeak(item.targetEn);
  };

  const say = () =>
    mic.begin(item.situation, [item.line], (res, grammar) => {
      const v = judgeSpoken(res, grammar, new Set([item.line.id]));
      if (v.kind === "ok" || v.kind === "shaky") settle(true, "Trả lời chuẩn rồi!", !showOptions, v.kind === "ok" ? "ok" : "close");
      else if (v.kind === "error" || v.kind === "silent") setVerdict({ ok: false, msg: v.message });
      else settle(false, `Đáp án phù hợp: "${item.targetEn}"`, false, v.kind === "unclear" ? null : "wrong");
    });

  return (
    <div className="space-y-4">
      <PracticeTop
        onBack={onBack}
        backLabel="Thoát"
        label={meta.title}
        count={`${index + 1}/${items.length}`}
        percent={((index + 1) / items.length) * 100}
      />

      {/* Each question comes in from the right */}
      <StepIn stepKey={index} className="space-y-4">
        <Card className="space-y-3">
          <p className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Nghe câu hỏi và trả lời:</p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleSpeak(item.askEn)}
              className="min-h-11 inline-flex items-center gap-2 rounded-full bg-teal-50 px-4 py-2 text-sm font-semibold text-teal-800 hover:bg-teal-100 dark:bg-teal-400/15 dark:text-teal-200"
            >
              <Volume2 className="w-4 h-4" aria-hidden="true" /> {item.askEn}
            </button>
            <button
              type="button"
              onClick={() => handleSpeak(item.askEn, PARTNER_SLOW)}
              className="min-h-11 inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-300"
            >
              <Turtle className="w-3.5 h-3.5" aria-hidden="true" /> Chậm
            </button>
          </div>
          <p className="text-xs text-slate-500 dark:text-zinc-400">{item.askVi}</p>
        </Card>

        {verdict === null ? (
          <Card className="space-y-3">
            {canSpeak ? (
              <MicButton mic={mic} onStart={say} idleLabel="Trả lời bằng giọng nói" />
            ) : !selfRevealed ? (
              <>
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  Tự nói: trả lời thành tiếng bằng tiếng Anh (đáp án đang ẩn), rồi bấm Đã nói.
                </p>
                <Button
                  size="lg"
                  block
                  onClick={() => {
                    setSelfRevealed(true);
                    setShowOptions(false);
                    handleSpeak(item.targetEn);
                  }}
                >
                  <Mic className="w-4 h-4" aria-hidden="true" /> Đã nói
                </Button>
              </>
            ) : (
              <div className="space-y-3">
                <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3 space-y-1 dark:border-teal-800 dark:bg-teal-950/30">
                  <p className="text-base font-bold text-slate-900 dark:text-zinc-100">{item.targetEn}</p>
                  <p className="text-xs text-slate-600 dark:text-zinc-400">{item.targetVi}</p>
                </div>
                <p className="text-xs font-semibold text-slate-600 dark:text-zinc-400">Bạn tự chấm câu vừa nói:</p>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => settle(false, `Không sao, nói lại vài lần câu "${item.targetEn}" nhé.`, false, null)}
                    className="min-h-11 rounded-xl border border-red-200 bg-red-50 text-sm font-semibold text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"
                  >
                    Chưa
                  </button>
                  <button
                    type="button"
                    onClick={() => settle(true, "Gần đúng — nghe lại mẫu một lần cho quen miệng nhé!", false, "close")}
                    className="min-h-11 rounded-xl border border-amber-200 bg-amber-50 text-sm font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300"
                  >
                    Gần đúng
                  </button>
                  <button
                    type="button"
                    onClick={() => settle(true, "Tốt lắm!", true)}
                    className="min-h-11 rounded-xl border border-emerald-300 bg-emerald-50 text-sm font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200"
                  >
                    Đúng
                  </button>
                </div>
              </div>
            )}

            {!selfRevealed && (
              <div className="space-y-2 pt-1 border-t border-slate-100 dark:border-zinc-800">
                {!showOptions ? (
                  <button
                    type="button"
                    onClick={() => {
                      mic.cancel();
                      setShowOptions(true);
                    }}
                    className="min-h-11 inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:underline dark:text-teal-300"
                  >
                    <HelpCircle className="w-4 h-4" aria-hidden="true" /> Cần gợi ý: chọn câu trả lời
                  </button>
                ) : (
                  <>
                    <p className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Chọn câu trả lời đúng:</p>
                    {item.options.map((opt) => (
                      <button
                        key={opt.en}
                        type="button"
                        onClick={() =>
                          settle(
                            opt.correct,
                            opt.correct ? `Chính xác: "${item.targetEn}"` : `Chưa hợp câu hỏi. Đáp án đúng: "${item.targetEn}"`,
                            false
                          )
                        }
                        className="w-full min-h-12 text-left rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 hover:border-teal-600/60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                      >
                        {opt.en}
                      </button>
                    ))}
                  </>
                )}
              </div>
            )}
          </Card>
        ) : (
          <div className="space-y-3">
            <div ref={verdictRef}>
              <FeedbackNote tone={verdict.ok ? "ok" : "wrong"} className="inline-flex w-full items-center gap-2 space-y-0 px-3.5 py-3 font-medium">
                {verdict.ok ? <DrawCheck className="w-4 h-4 shrink-0" strokeWidth={2.5} /> : <X className="w-4 h-4 shrink-0" aria-hidden="true" />}
                <span>{verdict.msg}</span>
              </FeedbackNote>
            </div>
            <Button size="lg" block onClick={() => setIndex((i) => i + 1)}>
              {index + 1 >= items.length ? "Xem kết quả" : "Câu tiếp theo"}
            </Button>
          </div>
        )}
      </StepIn>
    </div>
  );
}

function OrderDialogueRunner({
  round,
  meta,
  onRestart,
  onBack,
}: {
  round: ReturnType<typeof buildOrderDialogueGame>;
  meta: (typeof GAME_META)["order_dialogue"];
  onRestart: () => void;
  onBack: () => void;
}) {
  const [chosen, setChosen] = useState<DialogueOrderStep[]>([]);
  const [checked, setChecked] = useState<boolean | null>(null);
  const speakTimers = useRef<number[]>([]);
  // A sentence taken keeps its slot in the list and the order box is as tall as the list: nothing moves on a tap
  const [listRef, listHeight] = useBoxHeight<HTMLDivElement>();
  // The order box pops when the order is right, shakes when it is not
  const orderMotion = useAnswerMotion();
  // A tapped sentence glides into the order box and back to its slot; the ones after one taken out slide up
  const flip = useFlip();
  const captureOrder = () =>
    orderMotion.ref.current?.querySelectorAll<HTMLElement>("[data-row]").forEach((el) => flip.capture(el.dataset.row!, el));

  useEffect(() => () => speakTimers.current.forEach((t) => window.clearTimeout(t)), []);

  if (!round) {
    return (
      <Card className="space-y-3 text-center">
        <p className="text-sm text-slate-600 dark:text-zinc-400">Chưa có hội thoại phù hợp để xếp thứ tự.</p>
        <Button variant="secondary" onClick={onBack}>
          Quay lại
        </Button>
      </Card>
    );
  }

  const taken = new Set(chosen.map((c) => c.id));
  const playAll = () => {
    speakTimers.current.forEach((t) => window.clearTimeout(t));
    speakTimers.current = [];
    let delay = 0;
    round.stepsInOrder.forEach((step) => {
      const id = window.setTimeout(() => handleSpeak(step.en), delay);
      speakTimers.current.push(id);
      delay += Math.max(1500, step.en.split(" ").length * 480);
    });
  };

  const checkOrder = () => {
    const right = chosen.every((step, i) => step.order === i);
    setChecked(right);
    orderMotion.play(right ? "ok" : "wrong");
    answeredSentence("talk", round.stepsInOrder[0]?.en ?? round.titleVi, { ok: right, unaided: false });
  };

  return (
    <div className="space-y-4">
      <PracticeTop onBack={onBack} backLabel="Thoát" label={`${meta.title} · ${round.titleVi}`} />

      {/* A new conversation to order comes in from the right */}
      <StepIn stepKey={round.id}>
        <Card className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-slate-700 dark:text-zinc-300">
              Bấm từng câu theo đúng trình tự hội thoại ({chosen.length}/{round.stepsInOrder.length}):
            </p>
            <button
              type="button"
              onClick={playAll}
              className="min-h-11 inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 dark:bg-teal-400/15 dark:text-teal-200"
            >
              <Volume2 className="w-4 h-4" aria-hidden="true" /> Nghe cả đoạn
            </button>
          </div>

          <div
            ref={orderMotion.ref}
            style={listHeight ? { minHeight: listHeight } : undefined}
            className="min-h-24 rounded-xl border-2 border-dashed border-slate-200 dark:border-zinc-700 p-2.5 space-y-2"
          >
            {chosen.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-zinc-400 text-center py-4">Chạm vào các câu bên dưới để xếp theo thứ tự</p>
            ) : (
              chosen.map((step, idx) => (
                <div
                  key={step.id}
                  ref={flip.land(step.id)}
                  data-row={step.id}
                  className="flex min-h-11 items-center gap-2 rounded-xl border border-teal-700 bg-teal-700 px-3 py-1 text-white"
                >
                  <span className="text-xs font-bold opacity-80">{idx + 1}.</span>
                  <span className="min-w-0 flex-1 text-sm font-medium">{step.en}</span>
                  {checked === null && (
                    <button
                      type="button"
                      onClick={() => {
                        captureOrder();
                        setChosen((prev) => prev.filter((x) => x.id !== step.id));
                      }}
                      className="min-h-9 px-2 text-xs underline opacity-90"
                    >
                      Bỏ
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Same border and padding as the order box (transparent): the sentences wrap the same way in both */}
          <div ref={listRef} className="rounded-xl border-2 border-transparent p-2.5 space-y-2">
            {round.shuffledSteps.map((step) =>
              taken.has(step.id) ? (
                <div key={step.id} aria-hidden="true" className="flex items-center gap-2">
                  <span className="h-11 w-11 shrink-0" />
                  <span className="min-h-11 flex-1 rounded-xl border border-dashed border-slate-200 bg-slate-100 px-3.5 py-2 text-sm font-semibold text-transparent select-none dark:border-zinc-700 dark:bg-zinc-800/60">
                    {step.en}
                  </span>
                </div>
              ) : (
                <div key={step.id} ref={flip.land(step.id)} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSpeak(step.en)}
                    aria-label={`Nghe câu: ${step.en}`}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-teal-700 hover:bg-teal-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-teal-300"
                  >
                    <Volume2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={checked !== null}
                    onClick={(e) => {
                      handleSpeak(step.en);
                      flip.capture(step.id, e.currentTarget);
                      setChosen((prev) => [...prev, step]);
                    }}
                    className="min-h-11 flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-left text-sm font-semibold text-slate-900 hover:border-teal-600/60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    {step.en}
                  </button>
                </div>
              )
            )}
          </div>

          {checked === null ? (
            <Button size="lg" block onClick={checkOrder} disabled={chosen.length < round.stepsInOrder.length}>
              Kiểm tra thứ tự
            </Button>
          ) : (
            <div className="space-y-3 pt-1">
              <FeedbackNote tone={checked ? "ok" : "wrong"} className="px-3.5 py-3">
                <p className="font-bold inline-flex items-center gap-1.5">
                  {checked ? <DrawCheck className="w-4 h-4" strokeWidth={2.5} /> : <X className="w-4 h-4" aria-hidden="true" />}
                  {checked ? "Chuẩn xác! Bạn đã nghe và xếp đúng hoàn toàn." : "Thứ tự chuẩn như sau:"}
                </p>
                {!checked && (
                  <ol className="list-decimal pl-5 space-y-0.5 text-xs">
                    {round.stepsInOrder.map((s) => (
                      <li key={s.id}>{s.en}</li>
                    ))}
                  </ol>
                )}
              </FeedbackNote>
              <div className="grid grid-cols-2 gap-2">
                <Button size="lg" onClick={onRestart}>
                  <RotateCcw className="w-4 h-4" aria-hidden="true" /> Bài khác
                </Button>
                <Button size="lg" variant="secondary" onClick={onBack}>
                  Quay lại
                </Button>
              </div>
            </div>
          )}
        </Card>
      </StepIn>
    </div>
  );
}

function SpeedSpeakRunner({
  items,
  meta,
  onRestart,
  onBack,
}: {
  items: ReturnType<typeof buildSpeedSpeakGame>;
  meta: (typeof GAME_META)["speed_speak"];
  onRestart: () => void;
  onBack: () => void;
}) {
  const canSpeak = asrAvailable();
  const mic = useMic();
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(SPEED_LIMIT_SEC);
  const [selfRevealed, setSelfRevealed] = useState(false);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const verdictRef = useVerdictMotion(verdict);

  const item = items[index];
  useEffect(() => {
    setSecondsLeft(SPEED_LIMIT_SEC);
    setSelfRevealed(false);
    setVerdict(null);
  }, [index]);

  useEffect(() => {
    if (!item || verdict !== null || selfRevealed) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          mic.cancel();
          setVerdict({ ok: false, msg: `Hết giờ! Câu mẫu: "${item.en}"`, motion: "wrong" });
          handleSpeak(item.en);
          answeredSentence("patterns", item.en, { ok: false, unaided: false });
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [index, item, verdict, selfRevealed, mic]);

  if (items.length === 0) {
    return (
      <Card className="space-y-3 text-center">
        <p className="text-sm text-slate-600 dark:text-zinc-400">Chưa có mẫu câu để luyện nói nhanh.</p>
        <Button variant="secondary" onClick={onBack}>
          Quay lại
        </Button>
      </Card>
    );
  }

  if (!item) {
    return <GameFinishedCard right={score} total={items.length} onRestart={onRestart} onBack={onBack} />;
  }

  // motion null: a self-rated "Chưa" stays still (an honest "not yet" is never met with a shake)
  const settle = (ok: boolean, msg: string, unaided = ok, motion: AnswerKind | null = ok ? "ok" : "wrong") => {
    mic.cancel();
    if (ok) setScore((s) => s + 1);
    setVerdict({ ok, msg, motion: motion ?? undefined });
    answeredSentence("patterns", item.en, { ok, unaided });
    if (!selfRevealed) handleSpeak(item.en);
  };

  const say = () =>
    mic.begin(item.situation, [item.line], (res, grammar) => {
      const v = judgeSpoken(res, grammar, new Set([item.line.id]));
      if (v.kind === "ok" || v.kind === "shaky") settle(true, "Phản xạ rất nhanh!", true, v.kind === "ok" ? "ok" : "close");
      else if (v.kind === "error" || v.kind === "silent") setVerdict({ ok: false, msg: v.message });
      else settle(false, `Câu đúng là: "${item.en}"`, false, v.kind === "unclear" ? null : "wrong");
    });

  return (
    <div className="space-y-4">
      <PracticeTop
        onBack={onBack}
        backLabel="Thoát"
        label={meta.title}
        count={`${index + 1}/${items.length}`}
        percent={((index + 1) / items.length) * 100}
      />

      {/* Each sentence comes in from the right */}
      <StepIn stepKey={index} className="space-y-4">
        <Card className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Nói bằng tiếng Anh:</span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                secondsLeft <= 4
                  ? "bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300"
                  : "bg-teal-50 text-teal-800 dark:bg-teal-400/15 dark:text-teal-200"
              }`}
            >
              <Timer className="w-3.5 h-3.5" aria-hidden="true" /> {secondsLeft}s
            </span>
          </div>
          <p className="text-xl font-bold text-slate-900 dark:text-white">«{item.vi}»</p>
          <div className="h-2 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none ${
                secondsLeft <= 4 ? "bg-red-500" : "bg-teal-700 dark:bg-teal-500"
              }`}
              style={{ width: `${(secondsLeft / SPEED_LIMIT_SEC) * 100}%` }}
            />
          </div>
        </Card>

        {verdict === null ? (
          <Card className="space-y-3">
            {canSpeak ? (
              <MicButton mic={mic} onStart={say} idleLabel="Bấm để nói ngay" />
            ) : !selfRevealed ? (
              <>
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  Chế độ Tự nói: đọc to câu tiếng Anh trong đầu/thành tiếng trước khi hết giờ rồi bấm Đã nói.
                </p>
                <Button
                  size="lg"
                  block
                  onClick={() => {
                    setSelfRevealed(true);
                    handleSpeak(item.en);
                  }}
                >
                  <Mic className="w-4 h-4" aria-hidden="true" /> Đã nói
                </Button>
              </>
            ) : (
              <div className="space-y-3">
                <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3 dark:border-teal-800 dark:bg-teal-950/30 space-y-1">
                  <p className="text-base font-bold text-slate-900 dark:text-zinc-100 inline-flex items-center gap-2">
                    {item.en}
                    <button type="button" onClick={() => handleSpeak(item.en)} aria-label="Nghe mẫu" className="text-teal-700 dark:text-teal-300">
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </p>
                  {item.ipa && <p className="font-mono text-xs text-slate-600 dark:text-zinc-400">{item.ipa}</p>}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => settle(false, `Không sao, lặp lại vài lần câu "${item.en}" nhé.`, false, null)}
                    className="min-h-11 rounded-xl border border-red-200 bg-red-50 text-sm font-semibold text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"
                  >
                    Chưa
                  </button>
                  <button
                    type="button"
                    onClick={() => settle(true, "Gần đúng — nghe thêm 1 lần cho quen miệng nhé!", false, "close")}
                    className="min-h-11 rounded-xl border border-amber-200 bg-amber-50 text-sm font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300"
                  >
                    Gần đúng
                  </button>
                  <button
                    type="button"
                    onClick={() => settle(true, "Chuẩn và nhanh rồi!", true)}
                    className="min-h-11 rounded-xl border border-emerald-300 bg-emerald-50 text-sm font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200"
                  >
                    Đúng
                  </button>
                </div>
              </div>
            )}
          </Card>
        ) : (
          <div className="space-y-3">
            <div ref={verdictRef}>
              <FeedbackNote tone={verdict.ok ? "ok" : "wrong"} className="inline-flex w-full items-center gap-2 space-y-0 px-3.5 py-3 font-medium">
                {verdict.ok ? <DrawCheck className="w-4 h-4 shrink-0" strokeWidth={2.5} /> : <X className="w-4 h-4 shrink-0" aria-hidden="true" />}
                <span>{verdict.msg}</span>
              </FeedbackNote>
            </div>
            <Button size="lg" block onClick={() => setIndex((i) => i + 1)}>
              {index + 1 >= items.length ? "Xem kết quả" : "Câu tiếp theo"}
            </Button>
          </div>
        )}
      </StepIn>
    </div>
  );
}
