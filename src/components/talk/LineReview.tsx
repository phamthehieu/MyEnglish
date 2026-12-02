import { useEffect, useMemo, useRef, useState } from "react";
import { Eraser, Keyboard, Lightbulb, Mic, Puzzle, RotateCcw, Send, Turtle, Volume2, VolumeX } from "lucide-react";
import { handleSpeak } from "@/components/review/speech";
import { asrAvailable, playRecording, canPlayRecording } from "@/services/pronunciationCheck";
import { buildTiles, judgeSpoken, matchTiles, matchTyped, type Tile } from "@/services/talk/engine";
import { loadDueSentenceReviews, recordSentenceReviewResult, type SentenceReviewItem } from "@/services/sentenceReview";
import { Button, Card as Panel } from "@/components/ui/kit";
import { DrawCheck, FeedbackNote, StepIn } from "@/components/ui/Motion";
import { useAnswerMotion, type AnswerKind } from "@/lib/motion";
import MicButton, { PracticeTop } from "./MicButton";
import WordTileBoard from "@/components/ui/WordTileBoard";
import { useMic } from "./useMic";
import { DayFlowNext, useDayFlow } from "@/components/dashboard/DayFlowContext";
import ViText, { ViTextNote } from "./ViText";

/** At most this many sentences in one sitting */
const SESSION_SIZE = 8;
const QUIET_KEY = "talk.quietMode";
const PARTNER_SLOW = 0.65;

type Method = "say" | "self" | "tiles" | "type";
const METHOD_LABEL: Record<Method, string> = { say: "Nói", self: "Tự nói", tiles: "Ghép từ", type: "Gõ" };
const METHOD_ICON = { say: Mic, self: Volume2, tiles: Puzzle, type: Keyboard } as const;

const readQuiet = () => {
  try {
    return localStorage.getItem(QUIET_KEY) === "1";
  } catch {
    return false;
  }
};

/**
 * Unified sentence SRS session (B2): reviews due conversation lines and mastered sentence patterns together
 * using two active recall prompts ("Nghe tiếng Anh → nói lại" and "Thấy tiếng Việt → nói tiếng Anh").
 */
export default function LineReview({ onBack }: { onBack: () => void }) {
  const canSpeak = asrAvailable();
  const [cards] = useState<SentenceReviewItem[]>(() => loadDueSentenceReviews(new Date(), SESSION_SIZE));
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<boolean[]>([]);
  const [quietMode, setQuietMode] = useState(readQuiet);
  const [method, setMethod] = useState<Method>(() => (canSpeak ? "say" : readQuiet() ? "tiles" : "self"));
  const [selfRevealed, setSelfRevealed] = useState(false);
  const [listenShownEn, setListenShownEn] = useState(false);
  const [hintsOpen, setHintsOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [chosen, setChosen] = useState<Tile[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  /** Changes with each message: a second miss rises in again even with the same words */
  const [feedbackKey, setFeedbackKey] = useState(0);
  const [fails, setFails] = useState(0);
  /** After an answer: right, or the answer was shown (false) */
  const [done, setDone] = useState<boolean | null>(null);
  /** A word of the answer was looked up: the sentence comes back sooner, as one not remembered */
  const [hinted, setHinted] = useState(false);
  const mic = useMic();
  const inFlow = useDayFlow().current === "talkReview";
  // The answer shakes on a miss; the verdict that takes its place pops (right) or pops less (close) as it comes in.
  // A self-rated "Chưa" stays still: an honest "not yet" is never met with a shake. Played after the verdict is on
  // screen: nothing waits for it.
  const answerMotion = useAnswerMotion();
  const verdictMotion = useAnswerMotion();
  const verdictKind = useRef<AnswerKind | null>(null);
  const playVerdict = verdictMotion.play;
  useEffect(() => {
    if (done !== null && verdictKind.current) playVerdict(verdictKind.current);
  }, [done, playVerdict]);

  const card = cards[index];
  const tiles = useMemo(() => (card ? buildTiles(card.line, card.situation) : []), [card]);

  // Clear card state & auto-play English prompt on listen_repeat cards
  useEffect(() => {
    setTyped("");
    setChosen([]);
    setFeedback(null);
    setFails(0);
    setDone(null);
    setHinted(false);
    setSelfRevealed(false);
    setListenShownEn(false);
    if (card?.promptMode === "listen_repeat") {
      handleSpeak(card.en);
    }
  }, [index, card]);

  if (cards.length === 0) {
    return (
      <div className="space-y-4">
        <PracticeTop onBack={onBack} backLabel="Về danh sách" label="Ôn câu" />
        <Panel>
          <p className="text-base text-slate-700 dark:text-zinc-300">Hôm nay không còn câu nào cần ôn. Quay lại vào ngày mai nhé.</p>
        </Panel>
      </div>
    );
  }

  if (!card) {
    const right = results.filter(Boolean).length;
    return (
      <div className="space-y-4">
        <Panel className="space-y-2 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-green-50 text-green-700 dark:bg-green-500/10 dark:text-green-300">
            <DrawCheck className="h-6 w-6" strokeWidth={2} />
          </span>
          <p className="text-lg font-semibold text-slate-900 dark:text-zinc-100">Ôn xong rồi! 🎉</p>
          <p className="text-sm text-slate-700 dark:text-zinc-300">
            Nhớ đúng {right}/{results.length} câu. Câu nào chưa nhớ sẽ quay lại vào ngày mai, câu đã nhớ sẽ cách xa dần.
          </p>
        </Panel>
        <DayFlowNext task="talkReview" />
        <Button size="lg" block variant={inFlow ? "secondary" : "primary"} onClick={onBack}>
          Về danh sách
        </Button>
      </div>
    );
  }

  /** `motion`: how the verdict comes in (none when the answer was only shown) */
  const settle = (ok: boolean, unaidedOverride?: boolean, motion: AnswerKind | null = ok ? "ok" : null) => {
    verdictKind.current = motion;
    mic.cancel();
    // After two misses the answer is on the screen: copying it is not remembering it
    const helped = hinted || fails >= 2;
    const isOk = ok && !helped;
    const unaided = unaidedOverride ?? (!helped && method !== "tiles");
    recordSentenceReviewResult(card, isOk, { unaided });
    setResults((r) => [...r, isOk]);
    setDone(ok);
    handleSpeak(card.en);
  };
  /** A hint or a microphone problem under the answer */
  const note = (message: string) => {
    setFeedback(message);
    setFeedbackKey((k) => k + 1);
  };
  // `still`: the machine did not hear clearly ("unclear"): counted as before, no shake (the note blames the machine)
  const miss = (message: string, still = false) => {
    setFails((f) => f + 1);
    note(message);
    if (!still) answerMotion.play("wrong");
  };
  const next = () => setIndex((i) => i + 1);

  const say = () =>
    mic.begin(card.situation, [card.line], (result, grammar) => {
      const v = judgeSpoken(result, grammar, new Set([card.line.id]));
      if (v.kind === "ok" || v.kind === "shaky") settle(true, v.kind === "ok", v.kind === "ok" ? "ok" : "close");
      else if (v.kind === "error" || v.kind === "silent") note(v.message);
      else miss(v.message, v.kind === "unclear");
    });

  const sendTyped = () => {
    if (matchTyped(typed, [card.line])) settle(true);
    else miss("Chưa đúng rồi, xem lại gợi ý rồi gõ lại nhé.");
  };

  const sendTiles = () => {
    if (matchTiles(chosen, [card.line])) settle(true);
    else miss("Chưa đúng rồi. Bấm vào từ đã chọn để bỏ ra, xếp lại nhé.");
  };

  const toggleQuietMode = () => {
    const nextQuiet = !quietMode;
    try {
      localStorage.setItem(QUIET_KEY, nextQuiet ? "1" : "0");
    } catch {}
    setQuietMode(nextQuiet);
    mic.cancel();
    setFeedback(null);
    if (nextQuiet) {
      if (method === "say" || method === "self") setMethod("tiles");
    } else {
      setSelfRevealed(false);
      setMethod(canSpeak ? "say" : "self");
    }
  };

  const revealSelfSpeak = () => {
    setSelfRevealed(true);
    handleSpeak(card.en);
  };

  const isListenPrompt = card.promptMode === "listen_repeat";
  const primaryMethods: Method[] = canSpeak ? ["say", "self", "type"] : ["self", "type"];
  const hintMethods: Method[] = ["tiles"];

  return (
    <div className="space-y-4">
      <PracticeTop
        onBack={onBack}
        backLabel="Về danh sách"
        label={`Ôn câu · ${card.title}`}
        count={`Câu ${index + 1}/${cards.length}`}
        percent={((index + 1) / cards.length) * 100}
      />

      {/* Each card comes in from the right */}
      <StepIn stepKey={index} className="space-y-4">
        <Panel className="space-y-3">
          {isListenPrompt ? (
            <>
              <p className="text-sm font-semibold text-slate-600 dark:text-zinc-400">Nghe câu tiếng Anh rồi nói lại:</p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSpeak(card.en)}
                  className="min-h-11 inline-flex items-center gap-2 rounded-full bg-teal-50 px-4 py-2 text-sm font-semibold text-teal-800 hover:bg-teal-100 dark:bg-teal-400/15 dark:text-teal-200"
                >
                  <Volume2 className="h-4 w-4" aria-hidden="true" /> Nghe câu mẫu
                </button>
                <button
                  type="button"
                  onClick={() => handleSpeak(card.en, PARTNER_SLOW)}
                  className="min-h-11 inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <Turtle className="h-3.5 w-3.5" aria-hidden="true" /> Chậm
                </button>
                {!listenShownEn && done === null && (
                  <button
                    type="button"
                    onClick={() => setListenShownEn(true)}
                    className="min-h-11 px-2 text-xs font-semibold text-teal-700 hover:underline dark:text-teal-300"
                  >
                    Xem chữ
                  </button>
                )}
              </div>
              {(listenShownEn || done !== null || fails >= 2) && (
                <div className="rounded-xl bg-slate-50 px-3 py-2 dark:bg-zinc-800/50 space-y-0.5">
                  <p className="text-base font-bold text-slate-900 dark:text-zinc-100">{card.en}</p>
                  <p className="text-sm text-slate-600 dark:text-zinc-400">{card.vi}</p>
                </div>
              )}
            </>
          ) : (
            <>
              <p className="text-sm font-semibold text-slate-600 dark:text-zinc-400">Thấy tiếng Việt → nói tiếng Anh:</p>
              <p className="text-xl font-bold text-slate-900 dark:text-zinc-100">
                «<ViText vi={card.vi} en={card.en} onHint={() => setHinted(true)} off={done !== null} speak={method !== "say" && method !== "self"} />»
              </p>
              {done === null && <ViTextNote cost="câu sẽ được ôn lại sớm hơn" />}
              {card.note && <p className="text-sm text-slate-500 dark:text-zinc-400">{card.note}</p>}
              {(done !== null || fails >= 2) && (
                <p className="text-base font-semibold text-teal-800 dark:text-teal-300 inline-flex items-center gap-2">
                  {card.en}
                  <button onClick={() => handleSpeak(card.en)} aria-label="Nghe câu" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-700 hover:bg-teal-100 dark:bg-teal-400/10 dark:text-teal-300">
                    <Volume2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </p>
              )}
            </>
          )}
        </Panel>

        {done === null ? (
          <Panel className="space-y-3">
            {/* The answer itself: shakes on a miss (transform only, no remount: typed text and focus stay) */}
            <div ref={answerMotion.ref} className="space-y-3">
              {method === "say" && (
                <>
                  <MicButton mic={mic} onStart={say} idleLabel="Bấm để nói" />
                  {mic.problem && <p className="text-sm text-red-700 dark:text-red-300">{mic.problem}</p>}
                </>
              )}
              {method === "self" && (
                <div className="space-y-3">
                  {!selfRevealed ? (
                    <>
                      <p className="text-xs text-slate-600 dark:text-zinc-400">
                        Nói thành tiếng câu tiếng Anh (đáp án đang ẩn), rồi bấm Đã nói.
                      </p>
                      <Button size="lg" block onClick={revealSelfSpeak}>
                        <Volume2 className="w-5 h-5" aria-hidden="true" /> Đã nói
                      </Button>
                    </>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50/70 px-3 py-2.5 dark:border-teal-800 dark:bg-teal-950/30">
                        <button
                          type="button"
                          onClick={() => handleSpeak(card.en)}
                          aria-label="Nghe lại mẫu"
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-teal-700 shadow-2xs dark:bg-zinc-900 dark:text-teal-300"
                        >
                          <Volume2 className="w-5 h-5" aria-hidden="true" />
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className="text-base font-bold text-slate-900 dark:text-zinc-100">{card.en}</p>
                          <p className="text-xs text-slate-600 dark:text-zinc-400">{card.vi}</p>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => settle(false, false)}
                          className="min-h-11 rounded-xl border border-red-200 bg-red-50 px-2 py-2 text-sm font-semibold text-red-800 hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
                        >
                          Chưa
                        </button>
                        <button
                          type="button"
                          onClick={() => settle(true, false, "close")}
                          className="min-h-11 rounded-xl border border-amber-200 bg-amber-50 px-2 py-2 text-sm font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800/50 dark:bg-amber-950/30 dark:text-amber-300"
                        >
                          Gần đúng
                        </button>
                        <button
                          type="button"
                          onClick={() => settle(true, true)}
                          className="min-h-11 rounded-xl border border-emerald-300 bg-emerald-50 px-2 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800/50 dark:bg-emerald-950/30 dark:text-emerald-200"
                        >
                          Đúng
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
              {method === "tiles" && (
                <>
                  <WordTileBoard
                    tiles={tiles}
                    chosen={chosen}
                    onPick={(t) => {
                      setFeedback(null);
                      setChosen((c) => [...c, t]);
                    }}
                    onUnpick={(t) => setChosen((c) => c.filter((x) => x.id !== t.id))}
                  />
                  <div className="flex gap-2">
                    <Button variant="secondary" size="lg" onClick={() => setChosen([])} disabled={chosen.length === 0} aria-label="Xóa hết" className="px-5">
                      <Eraser className="w-5 h-5" aria-hidden="true" />
                    </Button>
                    <Button size="lg" className="flex-1" onClick={sendTiles} disabled={chosen.length === 0}>
                      <Send className="w-5 h-5" aria-hidden="true" /> Gửi
                    </Button>
                  </div>
                </>
              )}
              {method === "type" && (
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    sendTyped();
                  }}
                >
                  <input
                    value={typed}
                    onChange={(e) => {
                      setTyped(e.target.value);
                      setFeedback(null);
                    }}
                    autoCapitalize="off"
                    autoCorrect="off"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="Gõ câu tiếng Anh…"
                    className="flex-1 min-w-0 min-h-12 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2.5 text-base text-slate-900 dark:text-zinc-100 focus:border-teal-600 focus:outline-none"
                  />
                  <Button type="submit" disabled={!typed.trim()} aria-label="Gửi" className="px-4">
                    <Send className="w-5 h-5" aria-hidden="true" />
                  </Button>
                </form>
              )}
            </div>

            {feedback && (
              <FeedbackNote motionKey={feedbackKey}>
                <p>{feedback}</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold">
                  {method === "say" && canPlayRecording() && (
                    <button onClick={playRecording} className="min-h-10 underline underline-offset-2 inline-flex items-center gap-1">
                      <Volume2 className="w-3.5 h-3.5" aria-hidden="true" /> Nghe lại giọng mình
                    </button>
                  )}
                </div>
              </FeedbackNote>
            )}

            <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-zinc-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {primaryMethods.map((m) => {
                    const Icon = METHOD_ICON[m];
                    return (
                      <button
                        key={m}
                        onClick={() => {
                          mic.cancel();
                          setFeedback(null);
                          setSelfRevealed(false);
                          setMethod(m);
                        }}
                        aria-pressed={method === m}
                        className={`px-3 min-h-11 rounded-full text-sm font-semibold inline-flex items-center gap-1.5 ${
                          method === m ? "bg-teal-700 text-white dark:bg-teal-700" : "border border-slate-200 text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
                        }`}
                      >
                        <Icon className="w-4 h-4" aria-hidden="true" /> {METHOD_LABEL[m]}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setHintsOpen((v) => !v)}
                    aria-expanded={hintsOpen || method === "tiles"}
                    className={`px-3 min-h-11 rounded-full text-sm font-semibold inline-flex items-center gap-1 ${
                      method === "tiles" ? "bg-teal-50 text-teal-800 dark:bg-teal-400/10 dark:text-teal-300" : "border border-slate-200 text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
                    }`}
                  >
                    <Lightbulb className="w-4 h-4" aria-hidden="true" /> Cần gợi ý
                  </button>
                </div>
                <button onClick={() => settle(false, false)} className="min-h-11 px-1 text-sm font-semibold text-teal-700 hover:underline dark:text-teal-300">
                  Xem đáp án
                </button>
              </div>
              {(hintsOpen || method === "tiles") && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {hintMethods.map((m) => {
                    const Icon = METHOD_ICON[m];
                    return (
                      <button
                        key={m}
                        onClick={() => {
                          mic.cancel();
                          setFeedback(null);
                          setMethod(m);
                        }}
                        aria-pressed={method === m}
                        className={`px-3 min-h-11 rounded-full text-sm font-semibold inline-flex items-center gap-1.5 ${
                          method === m ? "bg-teal-700 text-white dark:bg-teal-700" : "border border-slate-200 text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
                        }`}
                      >
                        <Icon className="w-4 h-4" aria-hidden="true" /> {METHOD_LABEL[m]}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={toggleQuietMode}
                    aria-pressed={quietMode}
                    className={`px-3 min-h-11 rounded-full text-xs font-semibold inline-flex items-center gap-1 ${
                      quietMode
                        ? "bg-amber-50 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200"
                        : "text-slate-500 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-800"
                    }`}
                  >
                    <VolumeX className="w-3.5 h-3.5" aria-hidden="true" /> Không nói to được lúc này
                  </button>
                </div>
              )}
            </div>
          </Panel>
        ) : (
          <div className="space-y-4">
            <div ref={verdictMotion.ref}>
              <FeedbackNote tone={done ? "ok" : "warn"} className="inline-flex w-full items-center gap-2 space-y-0 py-2.5">
                {done ? <DrawCheck className="h-4 w-4 shrink-0" strokeWidth={2.5} /> : <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />}
                {done ? "Đúng rồi! Câu này sẽ cách xa dần." : "Chưa nhớ cũng không sao, câu này sẽ quay lại vào ngày mai."}
              </FeedbackNote>
            </div>
            <Button size="lg" block onClick={next}>
              {index + 1 >= cards.length ? "Xong" : "Câu tiếp theo"}
            </Button>
          </div>
        )}
      </StepIn>
    </div>
  );
}
