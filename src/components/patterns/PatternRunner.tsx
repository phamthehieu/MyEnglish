import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { Check, Eraser, Keyboard, Mic, Send, Volume2, VolumeX, X } from "lucide-react";
import type { Pattern } from "@/types/pattern";
import { fillPattern } from "@/types/pattern";
import { handleSpeak } from "@/components/review/speech";
import { asrAvailable, speechUnavailableText } from "@/services/pronunciationCheck";
import { judgeSpoken, matchTyped, type SpokenVerdict, type Tile } from "@/services/talk/engine";
import { lineOfSlot, patternSituation, tilesSpell } from "@/services/patterns/engine";
import { applySession, type SessionKind, type Task, type TaskResult } from "@/services/patterns/session";
import { STEP_LABELS } from "@/services/patterns/progress";
import MicButton, { PracticeTop } from "@/components/talk/MicButton";
import { useMic } from "@/components/talk/useMic";
import { useKeepVisible } from "./useKeepVisible";
import { IpaLine, IpaToggle } from "./Ipa";
import ViText, { ViTextNote } from "@/components/talk/ViText";
import WordTileBoard from "@/components/ui/WordTileBoard";
import { answeredSentence } from "@/services/learningLinks";
import { playAnswerMotion, useAnswerMotion, type AnswerKind } from "@/lib/motion";
import { DrawCheck, FeedbackNote, StepIn } from "@/components/ui/Motion";

/** How long a rapid-fire answer may take: speaking is quick, typing is slower */
const WINDOW_SAY_MS = 10000;
const WINDOW_TYPE_MS = 30000;
/** Extra time given for the one retry after a spoken answer that did not match */
const RETRY_BONUS_MS = 5000;
const QUIET_KEY = "talk.quietMode";

const isQuiet = () => {
  try {
    return localStorage.getItem(QUIET_KEY) === "1";
  } catch {
    return false;
  }
};
const writeQuiet = (on: boolean) => {
  try {
    localStorage.setItem(QUIET_KEY, on ? "1" : "0");
  } catch {}
};

type Outcome = Omit<TaskResult, "patternId" | "kind">;

const BTN_PRIMARY =
  "w-full min-h-14 px-6 rounded-2xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-800 text-white text-[17px] font-semibold shadow-sm inline-flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-50";
/** The round outlined button next to the main one (clear the answer) */
const BTN_SIDE =
  "px-5 min-h-14 rounded-2xl border border-teal-700/30 bg-white text-teal-800 hover:bg-teal-50 disabled:opacity-50 dark:border-teal-400/40 dark:bg-transparent dark:text-teal-300";
const CARD = "rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 md:p-5 space-y-3 shadow-[0_1px_3px_rgba(15,23,42,0.05)]";
/** A word tile to pick, and one already placed in the answer */

/** About how long the voice takes to say a sentence */
const speechMs = (text: string) => 600 + text.trim().split(/\s+/).length * 450;

/**
 * The motion of a spoken answer (M1): right, right but the machine unsure ("close"), or a miss. A microphone
 * problem or silence is not an answer: no motion. "Máy chưa nghe rõ" (unclear) stays still too: its note says the
 * machine is the one unsure, a shake would say the learner was wrong.
 */
const spokenMotion = (kind: SpokenVerdict["kind"]): AnswerKind | null =>
  kind === "ok" ? "ok" : kind === "shaky" ? "close" : kind === "other" ? "wrong" : null;

/** A note under the answer; `n` changes with each new one, so the same words a second time still come in as new */
function useNote() {
  const [note, setNote] = useState<{ text: string; n: number } | null>(null);
  const show = useCallback((text: string | null) => setNote((p) => (text === null ? null : { text, n: (p?.n ?? 0) + 1 })), []);
  return [note, show] as const;
}

function Blank({ frame, fill }: { frame: string; fill?: string }) {
  const [a, b] = frame.split("___");
  return (
    <span>
      {a}
      <span className={fill ? "font-bold text-green-700 dark:text-green-300" : "px-3 border-b-2 border-slate-400 dark:border-zinc-500"}>{fill ?? "    "}</span>
      {b}
    </span>
  );
}

function Speaker({ text, label = "Nghe" }: { text: string; label?: string }) {
  return (
    <button onClick={() => handleSpeak(text)} aria-label={label} className="shrink-0 w-10 h-10 inline-flex items-center justify-center rounded-full bg-teal-50 hover:bg-teal-100 dark:bg-teal-400/10 text-teal-700 dark:text-teal-300">
      <Volume2 className="w-4 h-4" />
    </button>
  );
}

/** Step 1: the frame, how it works, sentences to hear, and a try at saying one */
function LearnCard({ pattern, onNext }: { pattern: Pattern; onNext: (o: Outcome) => void }) {
  const canSpeak = asrAvailable();
  const mic = useMic();
  const [slotIndex] = useState(() => Math.floor(Math.random() * pattern.slots.length));
  const slot = pattern.slots[slotIndex];
  const line = lineOfSlot(pattern, slot);
  const [heard, setHeard] = useState<{ text: string; ok: boolean; n: number } | null>(null);
  const answer = useAnswerMotion();

  const say = () =>
    mic.begin(patternSituation(pattern), [line], (result, grammar) => {
      const v = judgeSpoken(result, grammar, new Set([line.id]));
      setHeard((p) => ({ text: v.kind === "ok" ? "✓ Máy nghe đúng. Tốt lắm!" : v.message, ok: v.kind === "ok", n: (p?.n ?? 0) + 1 }));
      const motion = spokenMotion(v.kind);
      if (motion) answer.play(motion);
    });

  return (
    <div className="space-y-3">
      <div className={CARD}>
        <p className="text-xl font-bold text-slate-900 dark:text-zinc-100">
          <Blank frame={pattern.frame_en} />
        </p>
        <p className="text-sm text-slate-600 dark:text-zinc-400">
          <Blank frame={pattern.frame_vi} />
        </p>
        <p className="text-sm text-slate-700 dark:text-zinc-300 rounded-xl bg-slate-50 dark:bg-zinc-800/50 px-3 py-2.5">💡 {pattern.note_vi}</p>
      </div>

      <div className={CARD}>
        <p className="text-xs font-semibold text-slate-600 dark:text-zinc-400">Nghe và nhắc lại: <span className="font-normal">(IPA = ký hiệu cách đọc)</span></p>
        {pattern.slots.slice(0, 3).map((s) => {
          const f = fillPattern(pattern, s);
          return (
            <div key={s.en} className="flex items-center gap-2">
              <Speaker text={f.en} />
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-slate-900 dark:text-zinc-100">{f.en}</p>
                <p className="text-xs text-slate-500 dark:text-zinc-400">{f.vi}</p>
                <IpaLine ipa={s.ipa} />
              </div>
            </div>
          );
        })}
        {pattern.examples.slice(0, 1).map((e) => (
          <div key={e.en} className="flex items-center gap-2">
            <Speaker text={e.en} />
            <div className="min-w-0">
              <p className="text-[15px] text-slate-900 dark:text-zinc-100">{e.en}</p>
              <p className="text-xs text-slate-500 dark:text-zinc-400">{e.vi}</p>
              <IpaLine ipa={e.ipa} />
            </div>
          </div>
        ))}
      </div>

      {canSpeak ? (
        <div className={CARD}>
          <p className="text-sm text-slate-700 dark:text-zinc-300">
            Thử nói: <span className="font-semibold">«{fillPattern(pattern, slot).en}»</span>
          </p>
          <div ref={answer.ref}>
            <MicButton mic={mic} onStart={say} idleLabel="Bấm để nói thử" />
          </div>
          {mic.problem && <p className="text-sm text-red-700 dark:text-red-300">{mic.problem}</p>}
          {heard && (
            <FeedbackNote tone={heard.ok ? "ok" : "warn"} motionKey={heard.n}>
              {heard.text}
            </FeedbackNote>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-900/60 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
          💡 Tự đọc to câu <span className="font-semibold text-slate-800 dark:text-zinc-200">«{fillPattern(pattern, slot).en}»</span> theo loa mẫu nhé. {speechUnavailableText()}
        </div>
      )}

      <button onClick={() => onNext({ ok: true })} className={BTN_PRIMARY}>
        Tiếp tục
      </button>
    </div>
  );
}

/** The easiest exercise: the sentence is heard and written, pick what it means */
function ListenCard({ task, onNext }: { task: Extract<Task, { kind: "listen" }>; onNext: (o: Outcome) => void }) {
  const { item } = task;
  const [wrong, setWrong] = useState<Set<string>>(new Set());
  const [solved, setSolved] = useState(false);

  // Auto-advance when correct so the user does not have to tap "Tiếp theo"
  useEffect(() => {
    if (solved) {
      const t = setTimeout(() => {
        answeredSentence("patterns", item.en, { ok: wrong.size === 0, unaided: false, goal: false });
        onNext({ ok: wrong.size === 0 });
      }, 750);
      return () => clearTimeout(t);
    }
  }, [solved, item.en, onNext, wrong.size]);
  useEffect(() => {
    handleSpeak(item.en);
    // the card is created once per question
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="space-y-3">
      <div className={CARD}>
        <p className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Nghe câu này rồi chọn nghĩa đúng:</p>
        <p className="text-xl font-bold text-slate-900 dark:text-zinc-100 inline-flex items-center gap-2">
          {item.en} <Speaker text={item.en} />
        </p>
        <IpaLine ipa={item.ipa} />
      </div>
      <div className="space-y-2">
        {item.options.map((vi) => {
          const bad = wrong.has(vi);
          const good = solved && vi === item.answer;
          return (
            <button
              key={vi}
              disabled={bad || solved}
              onClick={(e) => {
                // The picked option pops when right, shakes when wrong (M1)
                playAnswerMotion(e.currentTarget, vi === item.answer ? "ok" : "wrong");
                if (vi === item.answer) setSolved(true);
                else setWrong((w) => new Set(w).add(vi));
              }}
              className={`w-full min-h-12 text-left rounded-xl border px-4 py-2.5 text-base font-semibold ${
                good
                  ? "border-green-300 bg-green-50 dark:border-green-800 dark:bg-green-950/30 text-green-800 dark:text-green-200"
                  : bad
                    ? "border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 opacity-70"
                    : "border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 hover:border-teal-600/50 hover:bg-teal-50/50 dark:hover:bg-teal-400/5"
              }`}
            >
              {vi}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Step 2: read the Vietnamese, pick the word that fills the blank */
function SubstituteCard({ task, onNext }: { task: Extract<Task, { kind: "substitute" }>; onNext: (o: Outcome) => void }) {
  const { item } = task;
  const [wrong, setWrong] = useState<Set<string>>(new Set());
  const [solved, setSolved] = useState(false);

  // Auto-advance when correct so the user does not have to tap "Tiếp theo"
  useEffect(() => {
    if (solved) {
      const t = setTimeout(() => {
        answeredSentence("patterns", item.full, { ok: wrong.size === 0, unaided: false, goal: false });
        onNext({ ok: wrong.size === 0 });
      }, 900);
      return () => clearTimeout(t);
    }
  }, [solved, item.full, onNext, wrong.size]);
  const pick = (en: string, e: MouseEvent<HTMLButtonElement>) => {
    // The picked option pops when right, shakes when wrong (M1)
    playAnswerMotion(e.currentTarget, en === item.answer.en ? "ok" : "wrong");
    if (en === item.answer.en) {
      setSolved(true);
      handleSpeak(item.full);
    } else {
      setWrong((w) => new Set(w).add(en));
    }
  };
  return (
    <div className="space-y-3">
      <div className={CARD}>
        <p className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Câu này nói bằng tiếng Anh thế nào?</p>
        <p className="text-lg font-bold text-slate-900 dark:text-zinc-100">
          «<ViText vi={item.vi} en={item.full} fixed={[item.answer]} off={solved} />»
        </p>
        {!solved && <ViTextNote />}
        <p className="text-xl text-slate-900 dark:text-zinc-100">
          <Blank frame={item.frame} fill={solved ? item.answer.en : undefined} />
        </p>
      </div>
      <div className="space-y-2">
        {item.options.map((o) => {
          const bad = wrong.has(o.en);
          const good = solved && o.en === item.answer.en;
          return (
            <button
              key={o.en}
              onClick={(e) => pick(o.en, e)}
              disabled={bad || solved}
              className={`w-full min-h-12 text-left rounded-xl border px-4 py-2.5 text-base font-semibold ${
                good
                  ? "border-green-300 bg-green-50 dark:border-green-800 dark:bg-green-950/30 text-green-800 dark:text-green-200"
                  : bad
                    ? "border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 opacity-70"
                    : "border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 hover:border-teal-600/50 hover:bg-teal-50/50 dark:hover:bg-teal-400/5"
              }`}
            >
              {o.en}
              {task.withMeaning && o.vi !== o.en && <span className="block text-sm font-normal text-slate-500 dark:text-zinc-400">{o.vi}</span>}
            </button>
          );
        })}
      </div>
      {solved && (
        <>
          <p className="text-sm text-green-700 dark:text-green-300 inline-flex items-center gap-2">
            <DrawCheck className="w-4 h-4" strokeWidth={2} /> {item.full} <Speaker text={item.full} />
          </p>
          <IpaLine ipa={item.answer.ipa} />
        </>
      )}
    </div>
  );
}

/** Step 3: build the whole sentence from its words */
function TilesCard({ task, onNext }: { task: Extract<Task, { kind: "tiles" }>; onNext: (o: Outcome) => void }) {
  const { item } = task;
  const [chosen, setChosen] = useState<Tile[]>([]);
  const [fails, setFails] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const answer = useAnswerMotion();

  const send = () => {
    if (tilesSpell(chosen, item)) {
      answer.play("ok");
      setDone(true);
      setFeedback(null);
      handleSpeak(item.en);
    } else {
      answer.play("wrong");
      setFails((f) => f + 1);
      setFeedback("Chưa đúng rồi. Bấm vào từ đã chọn để bỏ ra, xếp lại nhé.");
    }
  };

  return (
    <div className="space-y-3">
      <div className={CARD}>
        <p className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Ghép câu tiếng Anh cho nghĩa này:</p>
        <p className="text-lg font-bold text-slate-900 dark:text-zinc-100">
          «<ViText vi={item.vi} en={item.en} fixed={[item.slot]} off={done} />»
        </p>
        {!done && <ViTextNote />}
      </div>
      <div ref={answer.ref}>
        <WordTileBoard
          tiles={item.tiles}
          chosen={chosen}
          disabled={done}
          showBank={!done}
          onPick={(t) => {
            setFeedback(null);
            setChosen((c) => [...c, t]);
          }}
          onUnpick={(t) => setChosen((c) => c.filter((x) => x.id !== t.id))}
        />
      </div>
      {!done && (
        <>
          <div className="flex gap-2">
            <button onClick={() => setChosen([])} disabled={chosen.length === 0} className={BTN_SIDE} aria-label="Xóa hết">
              <Eraser className="w-4 h-4" />
            </button>
            <button onClick={send} disabled={chosen.length === 0} className={`flex-1 ${BTN_PRIMARY}`}>
              <Send className="w-4 h-4" /> Gửi
            </button>
          </div>
          {feedback && (
            <FeedbackNote tone="warn" motionKey={fails}>
              {feedback}
            </FeedbackNote>
          )}
          {fails >= 2 && (
            <button
              onClick={() => {
                setFails(99);
                setDone(true);
                handleSpeak(item.en);
              }}
              className="min-h-10 text-sm font-semibold text-teal-700 hover:underline dark:text-teal-300"
            >
              Xem đáp án
            </button>
          )}
        </>
      )}
      {done && (
        <>
          <p className="text-sm text-green-700 dark:text-green-300 inline-flex items-center gap-2">
            {/* Drawn when the learner built it; a plain check when the answer was shown */}
            {fails < 99 ? <DrawCheck className="w-4 h-4" strokeWidth={2} /> : <Check className="w-4 h-4" aria-hidden="true" />} {item.en}{" "}
            <Speaker text={item.en} />
          </p>
          <IpaLine ipa={item.ipa} />
          <button
            onClick={() => {
              const ok = fails <= 1;
              answeredSentence("patterns", item.en, { ok, unaided: false, goal: false });
              onNext({ ok });
            }}
            className={BTN_PRIMARY}
          >
            Tiếp theo
          </button>
        </>
      )}
    </div>
  );
}

/** Step 4 and the rapid-fire mix: the other person asks, the learner has a few seconds to say the sentence */
function RapidCard({ task, onNext }: { task: Extract<Task, { kind: "rapid" }>; onNext: (o: Outcome) => void }) {
  const { item, pattern, letters } = task;
  const canSpeak = asrAvailable();
  const [quietMode, setQuietMode] = useState(isQuiet);
  // Default to "say" when ASR works, otherwise "self" ("Tự nói") unless the learner chose quiet mode (A6)
  const [mode, setMode] = useState<"say" | "self" | "type">(() =>
    canSpeak ? "say" : isQuiet() ? "type" : "self"
  );
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const [selfRevealed, setSelfRevealed] = useState(false);
  const bonusMs = useRef(0);
  // With the first letters shown (the easier round) the learner also has twice the time
  const sayMs = letters ? WINDOW_SAY_MS * 2 : WINDOW_SAY_MS;
  const windowFor = () => (modeRef.current === "type" ? (letters ? WINDOW_TYPE_MS * 2 : WINDOW_TYPE_MS) : sayMs) + bonusMs.current;
  const mic = useMic();
  const line = useMemo(() => lineOfSlot(pattern, item.slot), [pattern, item.slot]);
  const [typed, setTyped] = useState("");
  const typedNow = useRef(typed);
  typedNow.current = typed;
  const [state, setState] = useState<"asking" | "answering" | "done">("asking");
  const [verdict, setVerdict] = useState<{ ok: boolean; ms: number; message: string; motion: AnswerKind | null } | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const { area, input } = useKeepVisible<HTMLDivElement, HTMLInputElement>();
  const readyAt = useRef(0);
  const settled = useRef(false);
  const retried = useRef(false);
  const [retryNote, setRetryNote] = useNote();
  // M1: a try that may be retried moves the microphone or the typed box; the final verdict moves its own box
  const spoken = useAnswerMotion();
  const result = useAnswerMotion();
  const [hinted, setHinted] = useState(false);
  // Read when the clock ends and the answer is settled (the microphone's callback keeps the first render)
  const startedRef = useRef(false);
  const checking = useRef(false);
  checking.current = mic.phase === "checking";
  // The clock runs from the moment the microphone is really listening (or the learner types), not from the question
  const [started, setStarted] = useState(false);

  /** `motion`: how the verdict box moves in (none when time ran out with no answer) */
  const settle = (ok: boolean, message: string, motion: AnswerKind | null = null) => {
    if (settled.current) return;
    settled.current = true;
    mic.cancel();
    const ms = startedRef.current ? Math.min(windowFor(), Date.now() - readyAt.current) : windowFor();
    setVerdict({ ok, ms, message, motion });
    setState("done");
    handleSpeak(item.en);
  };

  // The verdict replaces the answer area: it is moved once it is on screen (before the paint, nothing waits for it)
  const playResult = result.play;
  useLayoutEffect(() => {
    if (verdict?.motion) playResult(verdict.motion);
  }, [verdict, playResult]);

  // The question is asked aloud; the clock starts when it is over
  useEffect(() => {
    handleSpeak(item.ask.en);
    const wait = window.setTimeout(() => {
      setState("answering");
      if (canSpeak) void say();
    }, speechMs(item.ask.en));
    return () => window.clearTimeout(wait);
    // the card is created once per question
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Start the clock once: typing, self-speak prompt, a microphone listening, or mic error
  useEffect(() => {
    if (state !== "answering" || started) return;
    if (mode === "type" || mode === "self" || mic.phase === "listening" || mic.problem) {
      readyAt.current = Date.now();
      startedRef.current = true;
      setStarted(true);
    }
  }, [state, started, mode, mic.phase, mic.problem]);

  // Time runs out (never auto-fails while waiting for self-speak rating after "Đã nói" reveal)
  useEffect(() => {
    if (state !== "answering" || !started || (mode === "self" && selfRevealed)) return;
    const tick = window.setInterval(() => {
      // The clock waits while the machine checks what it heard
      if (checking.current) readyAt.current += 100;
      const e = Date.now() - readyAt.current;
      setElapsed(e);
      if (e >= windowFor()) {
        // What was typed in time and not sent yet still counts
        if (modeRef.current === "type" && matchTyped(typedNow.current, [line])) settle(true, "Đúng rồi!", "ok");
        else settle(false, "Hết giờ rồi. Xem câu đúng bên dưới và nói lại nhé.");
      }
    }, 100);
    return () => window.clearInterval(tick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, started, mode, selfRevealed]);

  const say = () =>
    mic.begin(
      patternSituation(pattern),
      [line],
      (heardResult, grammar) => {
        const v = judgeSpoken(heardResult, grammar, new Set([line.id]));
        // The right sentence with the machine only unsure is right
        if (v.kind === "ok" || v.kind === "shaky") settle(true, "Đúng rồi!", spokenMotion(v.kind));
        else if (v.kind === "error" || v.kind === "silent") {
          // A microphone problem is not a wrong answer and uses no try: typing is always there
          if (!settled.current) setRetryNote(`${v.message} Bạn có thể nói lại hoặc chuyển sang gõ.`);
        } else if (!settled.current) {
          // One more try before the answer counts as wrong
          if (!retried.current && modeRef.current === "say") {
            retried.current = true;
            bonusMs.current = RETRY_BONUS_MS;
            const motion = spokenMotion(v.kind);
            if (motion) spoken.play(motion);
            setRetryNote(`${v.message} Bạn còn một lần nói lại.`);
            void say();
          } else settle(false, v.message, spokenMotion(v.kind));
        }
      },
      sayMs
    );

  const switchTo = (next: "say" | "self" | "type") => {
    if (next === mode || state !== "answering") return;
    setMode(next);
    modeRef.current = next;
    setSelfRevealed(false);
    if (next !== "say") mic.cancel();
    else void say();
  };

  const toggleQuietMode = () => {
    const nextQuiet = !quietMode;
    writeQuiet(nextQuiet);
    setQuietMode(nextQuiet);
    if (nextQuiet) switchTo("type");
    else switchTo(canSpeak ? "say" : "self");
  };

  const revealSelfSpeak = () => {
    setSelfRevealed(true);
    handleSpeak(item.en);
  };

  const rateSelfSpeak = (choice: "ok" | "close" | "miss") => {
    if (settled.current) return;
    settled.current = true;
    const ms = startedRef.current ? Math.min(windowFor(), Date.now() - readyAt.current) : windowFor();
    const ok = choice !== "miss";
    const unaided = choice === "ok" && !hinted && !letters;
    answeredSentence("patterns", item.en, { ok, unaided, goal: false });
    onNext({ ok, ms });
  };

  const submitTyped = () => {
    if (matchTyped(typed, [line])) settle(true, "Đúng rồi!", "ok");
    // One more try, as for an answer said aloud
    else if (!retried.current) {
      retried.current = true;
      bonusMs.current = RETRY_BONUS_MS;
      playAnswerMotion(input.current, "wrong");
      setRetryNote("Chưa đúng. Bạn còn một lần sửa lại.");
    } else settle(false, "Chưa đúng. Xem câu đúng bên dưới.", "wrong");
  };

  const left = Math.max(0, 1 - elapsed / windowFor());
  return (
    // The bottom padding leaves room to scroll the box above the keyboard
    <div ref={area} className="space-y-3 pb-[45vh]">
      <div className={CARD}>
        <p className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Người ấy hỏi:</p>
        <p className="text-lg font-bold text-slate-900 dark:text-zinc-100 inline-flex items-center gap-2">
          {item.ask.en} <Speaker text={item.ask.en} />
        </p>
        <p className="text-xs text-slate-500 dark:text-zinc-400">{item.ask.vi}</p>
        <p className="text-sm text-slate-700 dark:text-zinc-300 pt-1">
          Bạn trả lời:{" "}
          <span className="font-semibold">
            «<ViText vi={item.vi} en={item.en} fixed={[item.slot]} onHint={() => setHinted(true)} off={state === "done"} speak={false} />»
          </span>
        </p>
        {letters && state !== "done" && (
          <p className="text-lg font-mono tracking-wide text-teal-800 dark:text-teal-300" aria-label="Gợi ý chữ cái đầu">
            {letters}
          </p>
        )}
        {state !== "done" && <ViTextNote />}
        <div className="h-2 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden" aria-label="Thời gian còn lại">
          <div className={`h-full rounded-full ${left < 0.3 ? "bg-red-500" : "bg-teal-700 dark:bg-teal-500"}`} style={{ width: `${state === "asking" ? 100 : left * 100}%` }} />
        </div>
      </div>

      {state === "asking" && <p className="text-sm text-slate-500 dark:text-zinc-400">Nghe câu hỏi…</p>}
      {state === "answering" && (
        <>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Cách trả lời">
            {(canSpeak ? (["say", "self", "type"] as const) : (["self", "type"] as const)).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => switchTo(m)}
                aria-pressed={mode === m}
                className={`px-3.5 min-h-11 rounded-full text-sm font-semibold inline-flex items-center gap-1.5 border ${
                  mode === m ? "bg-teal-700 border-teal-700 text-white dark:bg-teal-700 dark:border-teal-700" : "border-slate-200 bg-white dark:border-zinc-700 dark:bg-zinc-900 text-slate-700 dark:text-zinc-300"
                }`}
              >
                {m === "say" ? <Mic className="w-3.5 h-3.5" aria-hidden="true" /> : m === "self" ? <Volume2 className="w-3.5 h-3.5" aria-hidden="true" /> : <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />}
                {m === "say" ? "Nói" : m === "self" ? "Tự nói" : "Gõ (thêm thời gian)"}
              </button>
            ))}
            <button
              type="button"
              onClick={toggleQuietMode}
              aria-pressed={quietMode}
              className={`px-3 min-h-11 rounded-full text-xs font-semibold inline-flex items-center gap-1 border ${
                quietMode
                  ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-200"
                  : "border-transparent text-slate-500 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-800"
              }`}
            >
              <VolumeX className="w-3.5 h-3.5" aria-hidden="true" /> Không nói to được lúc này
            </button>
          </div>
          {mode === "say" ? (
            <>
              <div ref={spoken.ref}>
                <MicButton mic={mic} onStart={() => void say()} idleLabel="Bấm để nói" />
              </div>
              {mic.problem && <p className="text-sm text-red-700 dark:text-red-300">{mic.problem} Bạn có thể chuyển sang "Tự nói" hoặc "Gõ".</p>}
              {retryNote && !mic.problem && (
                <FeedbackNote tone="warn" motionKey={retryNote.n}>
                  {retryNote.text}
                </FeedbackNote>
              )}
              {!started && !mic.problem && <p className="text-xs text-slate-500 dark:text-zinc-400">Đồng hồ sẽ chạy khi micro sẵn sàng.</p>}
            </>
          ) : mode === "self" ? (
            <div className="space-y-3">
              {!selfRevealed ? (
                <>
                  <p className="text-xs text-slate-600 dark:text-zinc-400">
                    Nói thành tiếng câu trả lời (đáp án đang ẩn), rồi bấm Đã nói.
                  </p>
                  <button type="button" onClick={revealSelfSpeak} className={BTN_PRIMARY}>
                    <Volume2 className="w-5 h-5" aria-hidden="true" /> Đã nói
                  </button>
                </>
              ) : (
                <div className="space-y-2.5">
                  <div className="rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/30 px-3 py-2.5 space-y-1">
                    <p className="font-semibold text-slate-900 dark:text-zinc-100 inline-flex items-center gap-2">
                      {item.en} <Speaker text={item.en} />
                    </p>
                    <IpaLine ipa={item.slot.ipa} />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => rateSelfSpeak("miss")}
                      className="min-h-11 rounded-xl border border-red-200 bg-red-50 px-2 py-2 text-sm font-semibold text-red-800 hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
                    >
                      Chưa
                    </button>
                    <button
                      type="button"
                      onClick={() => rateSelfSpeak("close")}
                      className="min-h-11 rounded-xl border border-amber-200 bg-amber-50 px-2 py-2 text-sm font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800/50 dark:bg-amber-950/30 dark:text-amber-300"
                    >
                      Gần đúng
                    </button>
                    <button
                      type="button"
                      onClick={() => rateSelfSpeak("ok")}
                      className="min-h-11 rounded-xl border border-emerald-300 bg-emerald-50 px-2 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800/50 dark:bg-emerald-950/30 dark:text-emerald-200"
                    >
                      Đúng
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  submitTyped();
                }}
              >
                <input
                  ref={input}
                  autoFocus
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  autoCapitalize="off"
                  autoCorrect="off"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Gõ câu tiếng Anh…"
                  className="flex-1 min-w-0 min-h-12 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2.5 text-base text-slate-900 dark:text-zinc-100 focus:border-teal-600 focus:outline-none"
                />
                <button type="submit" disabled={!typed.trim()} className="px-4 min-h-12 rounded-2xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-700 disabled:opacity-50 text-white min-w-[52px]" aria-label="Gửi">
                  <Send className="w-4 h-4 mx-auto" />
                </button>
              </form>
              {retryNote && (
                <FeedbackNote tone="warn" motionKey={retryNote.n}>
                  {retryNote.text}
                </FeedbackNote>
              )}
            </>
          )}
        </>
      )}
      {state === "done" && verdict && (
        <>
          <div ref={result.ref}>
            <FeedbackNote tone={verdict.ok ? "ok" : "warn"}>
              <p className="inline-flex items-center gap-2">
                {verdict.ok ? <DrawCheck className="w-4 h-4" strokeWidth={2} /> : <X className="w-4 h-4" aria-hidden="true" />}
                {verdict.message} {verdict.ok && <span className="text-xs">({(verdict.ms / 1000).toFixed(1)} giây)</span>}
              </p>
              <p className="font-semibold inline-flex items-center gap-2">
                {item.en} <Speaker text={item.en} />
              </p>
              <IpaLine ipa={item.slot.ipa} />
            </FeedbackNote>
          </div>
          <button
            onClick={() => {
              // Said or typed from the Vietnamese: a recall of its words, unless one was looked up
              answeredSentence("patterns", item.en, { ok: verdict.ok, unaided: !hinted && !letters, goal: false });
              onNext({ ok: verdict.ok, ms: verdict.ms });
            }}
            className={BTN_PRIMARY}
          >
            Tiếp theo
          </button>
        </>
      )}
    </div>
  );
}

/** One sitting: the tasks one after another, then what it did to the progress */
export default function PatternRunner({
  title,
  kind,
  pattern,
  step,
  fromStep,
  tasks,
  onExit,
  onDone,
}: {
  title: string;
  kind: SessionKind;
  /** The pattern of a ladder sitting (null for a rapid-fire mix) */
  pattern: Pattern | null;
  /** The ladder step this sitting is for (1 to 4) */
  step: number;
  /** First step this sitting covers when it teaches several at once (Day-1 quick win: 1 → 2) */
  fromStep?: number;
  tasks: Task[];
  onExit: () => void;
  /** After the last task, when the learner taps "Xong": for a sitting that is one part of a longer session (otherwise `onExit`) */
  onDone?: (passed: boolean) => void;
}) {
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<TaskResult[]>([]);
  const [passed, setPassed] = useState<boolean | null>(null);
  const task = tasks[index];

  const next = (o: Outcome) => {
    const all = [...results, { patternId: task.pattern.id, kind: task.kind, ...o }];
    setResults(all);
    if (index + 1 >= tasks.length) setPassed(applySession(kind, pattern, step, tasks, all, fromStep ?? step));
    else setIndex(index + 1);
  };

  const card = (
    <>
      {task.kind === "learn" && <LearnCard key={index} pattern={task.pattern} onNext={next} />}
      {task.kind === "listen" && <ListenCard key={index} task={task} onNext={next} />}
      {task.kind === "substitute" && <SubstituteCard key={index} task={task} onNext={next} />}
      {task.kind === "tiles" && <TilesCard key={index} task={task} onNext={next} />}
      {task.kind === "rapid" && <RapidCard key={index} task={task} onNext={next} />}
    </>
  );

  const right = results.filter((r) => r.ok).length;
  const times = results.flatMap((r) => (r.ms !== undefined && r.ok ? [r.ms] : []));
  const avg = times.length > 0 ? times.reduce((a, b) => a + b, 0) / times.length / 1000 : null;

  return (
    <div className="space-y-4">
      <PracticeTop
        onBack={onExit}
        backLabel="Thoát"
        close
        label={
          <>
            <span className="text-slate-900 dark:text-zinc-100">{title}</span>
            {" · "}
            {kind === "ladder" ? `Bước ${step}/4: ${STEP_LABELS[step - 1]}` : "Hỏi đáp nhanh"}
          </>
        }
        count={passed === null && tasks.length > 1 ? `${index + 1}/${tasks.length}` : undefined}
        percent={passed !== null ? 100 : tasks.length > 1 ? (index / tasks.length) * 100 : undefined}
        right={<IpaToggle />}
      />

      {passed !== null ? (
        <StepIn stepKey="done" className="space-y-3">
          <div
            className={`${CARD}`}
          >
            <p className="text-lg font-semibold text-slate-900 dark:text-zinc-100">
              {kind === "ladder" ? (passed ? "Xong bước này! 🎉" : "Chưa qua bước này, thử lại nhé") : "Xong lượt hỏi đáp nhanh! 🎉"}
            </p>
            {tasks[0].kind !== "learn" && (
              <p className="text-sm text-slate-700 dark:text-zinc-300">
                Đúng {right}/{results.length} câu{avg !== null ? `, trả lời nhanh trung bình ${avg.toFixed(1)} giây` : ""}.
              </p>
            )}
            {kind === "ladder" && passed && step > 1 && step < 4 && <p className="text-sm text-slate-700 dark:text-zinc-300">Bước tiếp theo sẽ đến vào ngày mai.</p>}
            {kind === "ladder" && passed && step >= 4 && <p className="text-sm text-slate-700 dark:text-zinc-300">Bạn đã thuộc mẫu này. App sẽ hỏi lại sau vài ngày để bạn nhớ lâu.</p>}
          </div>
          <button onClick={() => (onDone ? onDone(passed === true) : onExit())} className={BTN_PRIMARY}>
            {onDone ? "Tiếp tục" : "Xong"}
          </button>
        </StepIn>
      ) : index === 0 ? (
        // The first task comes with the screen that opened the sitting (a day's screen already slides in)
        card
      ) : (
        // Each next task comes in from the right (M5); enter only, the old one is not kept, so no height jump
        <StepIn stepKey={index}>{card}</StepIn>
      )}
    </div>
  );
}
