import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowLeftRight,
  Eraser,
  Headphones,
  CircleHelp,
  Keyboard,
  Waves,
  Lightbulb,
  ListChecks,
  Mic,
  Puzzle,
  RotateCcw,
  Send,
  Shuffle,
  SlidersHorizontal,
  Trophy,
  Turtle,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { DialogueNode, Situation, SituationLine } from "@/types/situation";
import { englishVoices, getTtsSettings, handleSpeak } from "@/components/review/speech";
import { turnVariants } from "@/data/situations/variants";
import { fillSlots } from "@/data/situations/templates";
import { isFastTrack } from "@/services/learnerProfile";
import { asrAvailable, playRecording, canPlayRecording } from "@/services/pronunciationCheck";
import {
  buildChoices,
  buildTiles,
  defaultConversationMethod,
  judgeSpoken,
  matchTiles,
  matchTyped,
  swapRoles,
  type Choice,
  type Level,
  type Method,
  type Tile,
} from "@/services/talk/engine";
import {
  getTalkLevel,
  recordLineBuilt,
  recordLineTry,
  getSituationProgress,
  recordRun,
  seenCount,
  starsFor,
  setTalkLevel,
} from "@/services/talk/progress";
import { scheduleMiss } from "@/services/talk/review";
import { answeredSentence, WORDS_USED_EVENT } from "@/services/learningLinks";
import { Button } from "@/components/ui/kit";
import { FeedbackNote } from "@/components/ui/Motion";
import { prefersReducedMotion, useAnswerMotion } from "@/lib/motion";
import MicButton from "./MicButton";
import TapText, { useWordTap } from "./WordTap";
import WordTileBoard from "@/components/ui/WordTileBoard";
import { useMic } from "./useMic";
import ViText, { ViTextNote } from "./ViText";

const LEVEL_LABEL: Record<Level, string> = {
  auto: "Tự động",
  choose: "Chọn câu",
  tiles: "Ghép từ",
  self: "Tự nói",
  say: "Nói",
  type: "Gõ",
};
const METHOD_ICON: Record<Method, typeof Mic> = {
  choose: ListChecks,
  tiles: Puzzle,
  self: Volume2,
  say: Mic,
  type: Keyboard,
};
const QUIET_KEY = "talk.quietMode";

/** The other person is "typing" this long before their message shows */
const TYPING_MS = 450;
/** The chance that the other person did not catch what was said and asks for it again */
const SORRY_CHANCE = 0.15;
const SORRY_LINES = [
  { en: "Sorry, could you say that again?", vi: "Xin lỗi, bạn nói lại được không?" },
  { en: "Sorry, I didn't catch that.", vi: "Xin lỗi, mình chưa nghe rõ." },
  { en: "Pardon? Could you repeat that?", vi: "Sao ạ? Bạn nhắc lại được không?" },
];
/** Speech rate of the other person when "slow" is on (the normal rate is the learner's own setting) */
const PARTNER_SLOW = 0.65;
const HANDS_KEY = "talk.handsFree";
const SLOW_KEY = "talk.slowPartner";
const SURPRISE_KEY = "talk.surprise";
const CHALLENGE_KEY = "talk.challenge";
const VOICE_KEY = "talk.voiceMix";
/** After this many wrong answers in a turn the right one can be shown */
const SHOW_ANSWER_AFTER = 2;

interface Step {
  nodeId: string;
  /** Which way of saying the turn is used: 0 is the node's own sentence, k is variant k - 1 */
  v?: number;
  /** A turn made up on the spot ("Sorry, could you say that again?"), not part of the situation */
  node?: DialogueNode;
  /** The answer given at this node; unset while it waits */
  lineId?: string;
}

function TypingDots() {
  return (
    <div className="flex items-end gap-2">
      <div className="rounded-2xl rounded-bl-sm bg-slate-100 dark:bg-zinc-800 px-4 py-3 inline-flex gap-1" aria-label="Đang gõ">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-zinc-500 animate-bounce"
            style={{ animationDelay: `${i * 150}ms` }}
          />
        ))}
      </div>
    </div>
  );
}

const LISTEN_KEY = "talk.listenOnly";
const SWAP_KEY = "talk.swapRoles";
const readFlag = (key: string) => {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
};
const writeFlag = (key: string, on: boolean) => {
  try {
    localStorage.setItem(key, on ? "1" : "0");
  } catch {
    /* ignore */
  }
};
const readFlagOn = (key: string) => {
  try {
    return localStorage.getItem(key) !== "0";
  } catch {
    return true;
  }
};
/** About how long the voice takes to say a sentence: the recording of a hands-free turn starts after it */
const speechMs = (text: string, slow: boolean) => {
  const rate = slow ? PARTNER_SLOW : getTtsSettings().rate;
  return 600 + text.trim().split(/\s+/).length * (1000 / (2.4 * rate));
};
/** The placeholder of a first message (learner speaks first) has nothing to read aloud */
const speakable = (text: string) => /[a-z]/i.test(text);

/** The chat, with the "swap roles" choice: switching it starts the talk again from the top */
export default function Conversation({
  situation,
  onBack,
  backLabel = "Về danh sách",
  challengeDefault = false,
}: {
  situation: Situation;
  onBack: () => void;
  backLabel?: string;
  challengeDefault?: boolean;
}) {
  const [swap, setSwap] = useState(() => readFlag(SWAP_KEY));
  return (
    <ConversationChat
      key={swap ? "swap" : "normal"}
      original={situation}
      swap={swap}
      backLabel={backLabel}
      challengeDefault={challengeDefault}
      onSwap={(on) => {
        writeFlag(SWAP_KEY, on);
        setSwap(on);
      }}
      onBack={onBack}
    />
  );
}

/** Talk with the scripted partner like in a chat app; answer with tiles, your voice, or the keyboard */
function ConversationChat({
  original,
  swap,
  backLabel,
  challengeDefault,
  onSwap,
  onBack,
}: {
  original: Situation;
  swap: boolean;
  backLabel: string;
  challengeDefault: boolean;
  onSwap: (on: boolean) => void;
  onBack: () => void;
}) {
  const canSpeak = asrAvailable();
  const [round, setRound] = useState(0);
  // Swapped: the learner plays the other person; a new path through the talk is picked each time it starts over
  // eslint-disable-next-line react-hooks/exhaustive-deps
  // The things that can change in it (the drink, the place, the price…) are picked again each time it starts
  const filled = useMemo(() => fillSlots(original), [original, round]);
  const situation = useMemo(() => (swap ? swapRoles(filled.situation) : filled.situation), [filled, swap]);
  const partnerEmoji = swap ? "🙋" : situation.partner_emoji;
  const partnerName = swap ? `Bạn đóng vai: ${original.partner_vi}` : situation.partner_vi;
  // Listening only: reuses existing listenOnly option; automatically starts ON on first fast-track dialogue (B1)
  const [listenOnly, setListenOnly] = useState(
    () => readFlag(LISTEN_KEY) || (isFastTrack() && getSituationProgress(original.id).runs === 0)
  );
  const [revealStage, setRevealStage] = useState<Record<string, "en" | "vi">>({});
  // Hands-free: the microphone opens by itself after the other person speaks
  const [handsFree, setHandsFree] = useState(() => readFlag(HANDS_KEY));
  const [slow, setSlow] = useState(() => readFlag(SLOW_KEY));
  const [surprise, setSurprise] = useState(() => readFlagOn(SURPRISE_KEY));
  const handsFreeRef = useRef(handsFree);
  handsFreeRef.current = handsFree;
  const slowRef = useRef(slow);
  slowRef.current = slow;
  const surpriseRef = useRef(surprise);
  surpriseRef.current = surprise;
  const autoTimer = useRef<number | undefined>(undefined);
  const autoTries = useRef(0);
  const nodeIdRef = useRef("");
  const sayRef = useRef<(auto: boolean) => void>(() => {});
  const clearAuto = () => window.clearTimeout(autoTimer.current);
  useEffect(() => () => window.clearTimeout(autoTimer.current), []);
  /** The way of saying a turn that is picked when the turn comes (not the same words every time) */
  const pickVariant = (nodeId: string) => Math.floor(Math.random() * (turnVariants(situation.id, nodeId).length + 1));
  const [level, setLevel] = useState<Level>(() => {
    const saved = getTalkLevel();
    return saved === "say" && !canSpeak ? "auto" : saved;
  });
  const [steps, setSteps] = useState<Step[]>(() => [{ nodeId: situation.dialogue[0].id, v: pickVariant(situation.dialogue[0].id) }]);
  const [finished, setFinished] = useState(false);
  const [pending, setPending] = useState(true);
  const [missed, setMissed] = useState<Set<string>>(new Set());
  // How the talk went: turns right at the first try, and the words the machine was unsure it heard
  const turnCount = useRef(0);
  const firstTry = useRef(0);
  // Turns answered aloud (voice recognised right, or "Tự nói" rated right / close): a run is a spoken one when at
  // least half its turns were (choices, tiles and typing do not count as speaking)
  const voiceTurns = useRef(0);
  const weakWords = useRef<Set<string>>(new Set());
  const [summary, setSummary] = useState<{ score: number; first: number; turns: number; prev?: number; stars?: number } | null>(null);
  // Challenge: no hints, the answer is spoken (or typed), the text of the other person stays hidden, and the run earns stars
  const [challenge, setChallenge] = useState(() => challengeDefault || readFlag(CHALLENGE_KEY));
  const challengeRef = useRef(challenge);
  challengeRef.current = challenge;
  // The other person speaks with a voice other than the learner's own, picked again each time the talk starts
  const [voiceMix, setVoiceMix] = useState(() => readFlagOn(VOICE_KEY));
  const partnerVoice = useMemo(() => {
    if (!voiceMix) return undefined;
    const voices = englishVoices();
    if (voices.length < 2) return undefined;
    const mine = getTtsSettings().voiceURI;
    const others = voices.filter((v) => v.voiceURI !== mine);
    const pool = others.length > 0 ? others : voices;
    return pool[Math.floor(Math.random() * pool.length)].voiceURI;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voiceMix, round]);
  const partnerVoiceRef = useRef(partnerVoice);
  partnerVoiceRef.current = partnerVoice;

  // This turn's way of answering: default to "say" when ASR works, otherwise "self" ("Tự nói") unless quiet mode
  const [quietMode, setQuietMode] = useState(() => readFlag(QUIET_KEY));
  const quietRef = useRef(quietMode);
  quietRef.current = quietMode;
  const [method, setMethod] = useState<Method>(() =>
    canSpeak ? "say" : readFlag(QUIET_KEY) ? "tiles" : "self"
  );
  const [selfRevealed, setSelfRevealed] = useState(false);
  const [hintsOpen, setHintsOpen] = useState(false);
  const [target, setTarget] = useState<SituationLine | null>(null);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [wrongPicks, setWrongPicks] = useState<Set<string>>(new Set());
  const [bank, setBank] = useState<Tile[]>([]);
  const [chosen, setChosen] = useState<Tile[]>([]);
  const [typed, setTyped] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  /** Changes with each message: a second miss rises in again even with the same words */
  const [feedbackKey, setFeedbackKey] = useState(0);
  const [fails, setFails] = useState(0);
  const [hint, setHint] = useState(false);
  /** The way of answering this turn (choices, tiles, keyboard, mic): it shakes on a miss */
  const answerMotion = useAnswerMotion();
  /** A word of the answer was looked up (tap on the Vietnamese): the answer is not unaided */
  const lookedUp = useRef(false);
  // Words of the bank credited as reviewed because the learner used them in this conversation
  const [usedWords, setUsedWords] = useState<string[]>([]);
  useEffect(() => {
    const onUsed = (e: Event) => {
      const words = (e as CustomEvent<{ words: string[] }>).detail?.words ?? [];
      setUsedWords((prev) => [...new Set([...prev, ...words])]);
    };
    window.addEventListener(WORDS_USED_EVENT, onUsed);
    return () => window.removeEventListener(WORDS_USED_EVENT, onUsed);
  }, []);
  const [levelOpen, setLevelOpen] = useState(false);

  const mic = useMic();
  const words = useWordTap();
  const bottom = useRef<HTMLDivElement>(null);
  const levelRef = useRef(level);
  levelRef.current = level;

  const lineOf = useMemo(() => new Map(situation.lines.map((l) => [l.id, l] as const)), [situation]);
  const nodeOf = useMemo(() => new Map(situation.dialogue.map((n) => [n.id, n] as const)), [situation]);
  const nodeFor = (s: Step) => s.node ?? nodeOf.get(s.nodeId)!;
  const lineFor = (s: Step) => {
    const n = nodeFor(s);
    const v = s.v ? turnVariants(situation.id, n.id)[s.v - 1] : undefined;
    return v ? filled.rewrite(v.en, v.vi) : { en: n.npc_en, vi: n.npc_vi };
  };
  const current = steps[steps.length - 1];
  const node = nodeFor(current);
  nodeIdRef.current = node.id;
  const replies = useMemo(() => node.replies.map((r) => lineOf.get(r.lineId)!).filter(Boolean), [node, lineOf]);
  const waiting = !finished && !pending && current.lineId === undefined;

  /** Choose how this turn is answered, and get its tiles ready */
  const beginTurn = useCallback(
    (forced?: Method) => {
      const seen = Math.max(0, ...replies.map((l) => seenCount(l.id)));
      const next =
        forced ??
        (handsFreeRef.current && canSpeak
          ? "say"
          : defaultConversationMethod({
              level: levelRef.current,
              seen,
              canSpeak,
              quietMode: quietRef.current,
              challenge: challengeRef.current,
            }));
      const pick = replies[Math.floor(Math.random() * replies.length)];
      setMethod(next);
      setSelfRevealed(false);
      setTarget(pick);
      setChoices(buildChoices(pick, replies, situation));
      setWrongPicks(new Set());
      setBank(buildTiles(pick, situation));
      setChosen([]);
      setTyped("");
      setFeedback(null);
      setFails(0);
      setHint(false);
      lookedUp.current = false;
    },
    [replies, situation, canSpeak]
  );

  // The other person types, then speaks
  useEffect(() => {
    if (finished) return;
    setPending(true);
    const timer = window.setTimeout(() => {
      setPending(false);
      const said = lineFor(current).en;
      if (speakable(said)) handleSpeak(said, slowRef.current ? PARTNER_SLOW : undefined, partnerVoiceRef.current);
      beginTurn();
      autoTries.current = 0;
      if (handsFreeRef.current && canSpeak) armAuto(speakable(said) ? speechMs(said, slowRef.current) : 300);
    }, TYPING_MS);
    return () => window.clearTimeout(timer);
    // beginTurn depends on the node's replies only: it is stable for this node
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.id, finished, round]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "end" });
  }, [steps.length, pending, finished, method, chosen.length, feedback]);

  /** Hands-free: open the microphone after `delay`, if the talk is still at this turn */
  const armAuto = (delay: number) => {
    clearAuto();
    const at = nodeIdRef.current;
    autoTimer.current = window.setTimeout(() => {
      if (nodeIdRef.current === at) sayRef.current(true);
    }, delay);
  };

  const send = (lineId: string, gaveUp = false) => {
    mic.cancel();
    clearAuto();
    // The score counts the turns of the talk itself (not the "say it again" ones), right at the first try
    if (!node.id.includes("~")) {
      turnCount.current++;
      if (fails === 0 && !gaveUp) firstTry.current++;
    }
    const next = node.replies.find((r) => r.lineId === lineId)?.next;
    let follow: Step | undefined;
    if (next) {
      // Now and then the other person did not catch it and asks for it again: the same answer is said once more
      if (surpriseRef.current && !node.id.includes("~") && Math.random() < SORRY_CHANCE) {
        const sorry = SORRY_LINES[Math.floor(Math.random() * SORRY_LINES.length)];
        follow = {
          nodeId: `${node.id}~sorry`,
          node: { id: `${node.id}~sorry`, npc_en: sorry.en, npc_vi: sorry.vi, replies: [{ lineId, next }] },
        };
      } else {
        follow = { nodeId: next, v: pickVariant(next) };
      }
    }
    setSteps((prev) => {
      const done = prev.map((s, i) => (i === prev.length - 1 ? { ...s, lineId } : s));
      return follow ? [...done, follow] : done;
    });
    if (!next) {
      const score = turnCount.current > 0 ? firstTry.current / turnCount.current : 0;
      const before = getSituationProgress(original.id);
      const stars = challengeRef.current ? starsFor(score) : undefined;
      const spoken = voiceTurns.current > 0 && voiceTurns.current * 2 >= turnCount.current;
      recordRun(original.id, new Date(), { score, stars, spoken });
      setSummary({ score, first: firstTry.current, turns: turnCount.current, prev: before.lastScore, stars });
      setFinished(true);
    }
  };

  /** A hint or a microphone problem under the answer */
  const note = (message: string) => {
    setFeedback(message);
    setFeedbackKey((k) => k + 1);
  };

  // A right answer needs no motion here: the answer goes up into the chat as the learner's new bubble (M3)
  // `still`: the machine did not hear clearly ("unclear"): counted as before, but no shake, since the note says the
  // machine is the one unsure
  const wrong = (message: string, lineId?: string, still = false) => {
    setFails((f) => f + 1);
    note(message);
    if (!still) answerMotion.play("wrong");
    const id = lineId ?? (replies.length === 1 ? replies[0].id : target?.id);
    if (id) {
      setMissed((m) => new Set(m).add(id));
      // A missed sentence comes back for review (not the made-up lines of "swap roles")
      if (!id.includes("~")) scheduleMiss(id);
      const line = replies.find((l) => l.id === id) ?? (target?.id === id ? target : undefined);
      if (line) answeredSentence("talk", line.en, { ok: false, unaided: false });
    }
  };

  /** A right answer: practice of the day, and (said or typed without the hint) a review of its words */
  const answered = (lineId: string, unaided: boolean) => {
    const line = replies.find((l) => l.id === lineId);
    if (line) answeredSentence("talk", line.en, { ok: true, unaided: unaided && !hint && !lookedUp.current });
  };

  const pickChoice = (choice: Choice) => {
    if (choice.correct) {
      recordLineBuilt(choice.line.id);
      answered(choice.line.id, false);
      send(choice.line.id);
    } else {
      setWrongPicks((w) => new Set(w).add(choice.line.id));
      wrong("Câu này chưa hợp ở đây, thử câu khác nhé.");
    }
  };

  const sendTiles = () => {
    const id = matchTiles(chosen, replies);
    if (id) {
      recordLineBuilt(id);
      answered(id, false);
      send(id);
    } else {
      wrong("Chưa đúng rồi. Bấm vào từ đã chọn để bỏ ra, xếp lại nhé.");
    }
  };

  const sendTyped = () => {
    const match = matchTyped(typed, replies);
    if (match) {
      recordLineBuilt(match.lineId);
      answered(match.lineId, true);
      send(match.lineId);
    } else {
      wrong("Chưa đúng rồi, xem lại nghĩa tiếng Việt rồi gõ lại nhé.");
    }
  };

  const say = (auto = false) =>
    mic.begin(
      situation,
      replies,
      (result, grammar) => {
      const v = judgeSpoken(result, grammar, new Set(replies.map((l) => l.id)));
      console.info(
        "[talk] chat",
        node.id,
        v.kind,
        `raw="${result.text ?? ""}"`,
        `peak=${(result.peak ?? 0).toFixed(2)}`,
        `conf=${v.conf?.toFixed(2) ?? "-"}`,
        result.error ?? ""
      );
      // With one possible answer a miss is that line's; with several, only a heard answer counts
      const id = v.lineId ?? (replies.length === 1 ? replies[0].id : undefined);
      // Words the machine was unsure about: listed in the summary as the ones to say more clearly
      for (const w of result.words ?? []) if (w.word && w.word !== "[unk]" && w.conf < 0.6) weakWords.current.add(w.word);
      // A microphone problem says nothing about the learner: try again, nothing is counted
      if (v.kind === "error" || v.kind === "silent") {
        note(v.message);
        if (handsFreeRef.current && autoTries.current < 2) {
          autoTries.current++;
          armAuto(1800);
        }
        return;
      }
      // The right sentence with the machine only unsure of it is right
      const right = (v.kind === "ok" || v.kind === "shaky") && !!v.lineId;
      if (id) recordLineTry(id, right, v.heard);
      if (right && v.lineId) {
        voiceTurns.current++;
        answered(v.lineId, v.kind === "ok");
        send(v.lineId);
        return;
      }
      wrong(v.message, v.lineId && replies.some((l) => l.id === v.lineId) ? v.lineId : undefined, v.kind === "unclear");
      // Hands-free tries again by itself, twice at most
      if (handsFreeRef.current && autoTries.current < 2) {
        autoTries.current++;
        armAuto(1800);
      }
    },
      // Hands-free stops recording by itself: about as long as the longest answer takes to say
      auto ? Math.max(2500, 1800 + Math.max(...replies.map((l) => l.en.split(" ").length)) * 600) : undefined
    );
  sayRef.current = say;

  /** Gave up: the right answer is sent, and counted as missed */
  const showAnswer = () => {
    const line = target ?? replies[0];
    setMissed((m) => new Set(m).add(line.id));
    if (!line.id.includes("~")) scheduleMiss(line.id);
    answeredSentence("talk", line.en, { ok: false, unaided: false });
    send(line.id, true);
  };

  const toggleHandsFree = () => {
    const on = !handsFree;
    writeFlag(HANDS_KEY, on);
    setHandsFree(on);
    handsFreeRef.current = on;
    mic.cancel();
    clearAuto();
    if (on && waiting) {
      beginTurn("say");
      armAuto(300);
    }
  };

  const changeMethod = (m: Method) => {
    clearAuto();
    mic.cancel();
    setFeedback(null);
    setMethod(m);
  };

  const changeLevel = (l: Level) => {
    setLevel(l);
    levelRef.current = l;
    setTalkLevel(l);
    setLevelOpen(false);
    mic.cancel();
    if (waiting) {
      const seen = Math.max(0, ...replies.map((r) => seenCount(r.id)));
      beginTurn(
        l === "auto"
          ? undefined
          : defaultConversationMethod({
              level: l,
              seen,
              canSpeak,
              quietMode: quietRef.current,
              challenge: challengeRef.current,
            })
      );
    }
  };

  const toggleQuietMode = () => {
    const nextQuiet = !quietMode;
    writeFlag(QUIET_KEY, nextQuiet);
    setQuietMode(nextQuiet);
    quietRef.current = nextQuiet;
    mic.cancel();
    clearAuto();
    if (nextQuiet) {
      if (method === "say" || method === "self") {
        setMethod(challenge ? "type" : "tiles");
      }
    } else if (waiting) {
      setSelfRevealed(false);
      setMethod(canSpeak ? "say" : "self");
    }
  };

  const revealSelfSpeak = () => {
    if (!target) return;
    setSelfRevealed(true);
    handleSpeak(target.en);
  };

  const rateSelfSpeak = (verdict: "ok" | "close" | "miss") => {
    if (!target) return;
    if (verdict === "miss") {
      recordLineTry(target.id, false);
      if (!target.id.includes("~")) scheduleMiss(target.id);
      answeredSentence("talk", target.en, { ok: false, unaided: false });
      send(target.id, true);
      return;
    }
    recordLineTry(target.id, true);
    voiceTurns.current++;
    answered(target.id, verdict === "ok");
    send(target.id);
  };

  const restart = () => {
    mic.cancel();
    clearAuto();
    setSteps([{ nodeId: situation.dialogue[0].id, v: pickVariant(situation.dialogue[0].id) }]);
    setRevealStage({});
    setFinished(false);
    setMissed(new Set());
    setUsedWords([]);
    setSummary(null);
    turnCount.current = 0;
    firstTry.current = 0;
    voiceTurns.current = 0;
    weakWords.current = new Set();
    setRound((r) => r + 1);
  };

  // Primary speaking / typing methods; "choose" and "tiles" sit under "Cần gợi ý" when speaking is default (A6)
  const primaryMethods: Method[] = challenge
    ? canSpeak
      ? ["say", "self", "type"]
      : ["self", "type"]
    : canSpeak
      ? ["say", "self", "type"]
      : ["self", "type"];
  const hintMethods: Method[] = challenge ? [] : ["choose", "tiles"];
  const levels = (Object.keys(LEVEL_LABEL) as Level[]).filter((l) => canSpeak || l !== "say");
  // Only the newest messages come in with a motion: the other person's last one and the learner's last answer.
  // The class stays put on later renders (keys are stable), so older bubbles never play it again.
  let newestMine = -1;
  for (let i = steps.length - 1; i >= 0; i--) {
    if (steps[i].lineId) {
      newestMine = i;
      break;
    }
  }
  // Everything that changes how the talk goes, in one panel, each with what it does
  const options: Array<{ label: string; hint: string; on: boolean; icon: typeof Mic; flip: () => void }> = [
    {
      label: "Chỉ nghe (ẩn chữ)",
      hint: "Giấu lời của người kia, bạn nghe rồi trả lời. Chạm để xem chữ.",
      on: listenOnly,
      icon: Headphones,
      flip: () => {
        writeFlag(LISTEN_KEY, !listenOnly);
        setListenOnly(!listenOnly);
      },
    },
    { label: "Đổi vai", hint: "Bạn đóng vai người kia và nói lại từ đầu.", on: swap, icon: ArrowLeftRight, flip: () => onSwap(!swap) },
    {
      label: "Thử thách ⭐",
      hint: "Không gợi ý, phải nói (hoặc gõ), được chấm sao theo cả bài.",
      on: challenge,
      icon: Trophy,
      flip: () => {
        writeFlag(CHALLENGE_KEY, !challenge);
        setChallenge(!challenge);
        challengeRef.current = !challenge;
        // A challenge starts from the top: it is scored on the whole talk
        restart();
      },
    },
    { label: "Nói chậm", hint: "Người kia nói chậm hơn cho dễ nghe.", on: slow, icon: Turtle, flip: () => { writeFlag(SLOW_KEY, !slow); setSlow(!slow); } },
    {
      label: "Hỏi lại bất ngờ",
      hint: "Thỉnh thoảng người kia hỏi \"Bạn nói lại được không?\" như ngoài đời.",
      on: surprise,
      icon: CircleHelp,
      flip: () => { writeFlag(SURPRISE_KEY, !surprise); setSurprise(!surprise); },
    },
    {
      label: "Giọng ngẫu nhiên",
      hint: "Mỗi lần nói chuyện, người kia dùng một giọng khác.",
      on: voiceMix,
      icon: Shuffle,
      flip: () => { writeFlag(VOICE_KEY, !voiceMix); setVoiceMix(!voiceMix); },
    },
    ...(canSpeak
      ? [{ label: "Rảnh tay", hint: "Micro tự mở sau khi người kia nói, bạn không cần bấm.", on: handsFree, icon: Waves, flip: toggleHandsFree }]
      : []),
  ];

  return (
    <div className="flex flex-col h-full min-h-0 gap-3 px-3 pt-3 md:px-0">
      {/* Quiet top line: back, who you talk to, the options */}
      <div className="shrink-0 flex items-center gap-3">
        <button
          onClick={onBack}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
          aria-label="Về danh sách"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="w-10 h-10 shrink-0 rounded-full bg-teal-50 dark:bg-teal-400/10 flex items-center justify-center text-lg">
          {partnerEmoji}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100 truncate">{partnerName}</p>
          <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">{situation.title_vi}</p>
        </div>
        <button
          onClick={() => setLevelOpen((o) => !o)}
          className={`shrink-0 min-h-10 inline-flex items-center gap-1.5 text-sm font-semibold px-3 rounded-full border ${
            levelOpen
              ? "border-teal-700 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-400/10 dark:text-teal-300"
              : "border-slate-200 bg-white text-slate-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
          }`}
          aria-expanded={levelOpen}
        >
          <SlidersHorizontal className="w-4 h-4" /> Tùy chọn
        </button>
      </div>
      {levelOpen && (
        <div className="shrink-0 max-h-[55%] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3 shadow-[0_1px_3px_rgba(15,23,42,0.05)] dark:border-zinc-800 dark:bg-zinc-900 space-y-4">
          <div className="space-y-2">
            <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Cách trả lời</p>
            <div role="radiogroup" aria-label="Cách trả lời" className="flex flex-wrap gap-2">
              {levels.map((l) => (
                <button
                  key={l}
                  role="radio"
                  aria-checked={level === l}
                  onClick={() => changeLevel(l)}
                  className={`flex-1 min-w-[4.5rem] min-h-11 rounded-full px-3 text-sm font-semibold ${
                    level === l
                      ? "bg-teal-700 text-white dark:bg-teal-700"
                      : "border border-slate-200 bg-white text-slate-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                  }`}
                >
                  {LEVEL_LABEL[l]}
                </button>
              ))}
            </div>
            <p className="text-sm text-slate-500 dark:text-zinc-400">Tự động: app đổi cách trả lời theo mức bạn đã quen câu đó.</p>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Tùy chọn khác</p>
            {options.map((o) => (
              <button
                key={o.label}
                onClick={o.flip}
                role="switch"
                aria-checked={o.on}
                className={`w-full min-h-12 flex items-center gap-3 rounded-xl border px-3 py-2 text-left ${
                  o.on
                    ? "border-teal-600/40 bg-teal-50 text-teal-900 dark:border-teal-500/40 dark:bg-teal-400/10 dark:text-teal-100"
                    : "border-slate-200 bg-white text-slate-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                }`}
              >
                <o.icon className={`w-4 h-4 shrink-0 ${o.on ? "text-teal-700 dark:text-teal-300" : ""}`} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{o.label}</span>
                  <span className="block text-xs text-slate-500 dark:text-zinc-400">{o.hint}</span>
                </span>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${
                    o.on ? "bg-teal-700 text-white dark:bg-teal-700" : "bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-zinc-400"
                  }`}
                >
                  {o.on ? "Bật" : "Tắt"}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Messages: one white card */}
      <div className="flex-1 min-h-0 overflow-y-auto rounded-2xl border border-slate-200 bg-white px-3 py-4 shadow-[0_1px_3px_rgba(15,23,42,0.05)] dark:border-zinc-800 dark:bg-zinc-900 space-y-3">
        {steps.map((s, i) => {
          const spoken = lineFor(s);
          const mine = s.lineId ? lineOf.get(s.lineId) : undefined;
          const isLast = i === steps.length - 1;
          const hidden = isLast && pending; // the other person is still typing
          const key = `${round}-${i}`;
          const isAudio = speakable(spoken.en);
          const concealedMode = (listenOnly || challenge) && isAudio;
          const stage = revealStage[key];
          // Progressive listen-first reveal (B1):
          // - Challenge mode hides text until tapped ("Xem chữ")
          // - Listen-first hides EN until answered (mine) or tapped "Xem chữ"; VI only after tapping "Xem nghĩa"
          const showEn = !concealedMode || stage === "en" || stage === "vi" || (!challenge && !!mine);
          const showVi = !concealedMode || (!challenge && stage === "vi");
          return (
            <div key={key} className="space-y-3">
              {hidden ? (
                <TypingDots />
              ) : (
                <div className={`flex flex-wrap items-end gap-2 ${isLast ? "origin-bottom-left animate-bubble-in" : ""}`}>
                  <div className="w-8 h-8 shrink-0 rounded-full bg-teal-50 dark:bg-teal-400/10 flex items-center justify-center text-sm">
                    {partnerEmoji}
                  </div>
                  <button
                    onClick={() => {
                      if (isAudio) handleSpeak(spoken.en, slow ? PARTNER_SLOW : undefined, partnerVoice);
                    }}
                    className="max-w-[80%] min-w-0 break-words text-left rounded-2xl rounded-bl-sm bg-slate-100 dark:bg-zinc-800 px-4 py-2.5"
                  >
                    {!showEn ? (
                      <span className="inline-flex items-center gap-1.5 text-sm text-slate-700 dark:text-zinc-300">
                        <Volume2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Nghe rồi trả lời (chạm để nghe lại)</span>
                      </span>
                    ) : (
                      <>
                        <span className="block text-base font-medium text-slate-900 dark:text-zinc-100">
                          <TapText text={spoken.en} unlearned={words.unlearned} onWord={(w) => words.open(w, spoken.en)} tone="light" />
                        </span>
                        {showVi && <span className="block text-sm text-slate-500 dark:text-zinc-400">{spoken.vi}</span>}
                      </>
                    )}
                  </button>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isAudio && (
                      <button
                        type="button"
                        onClick={() => handleSpeak(spoken.en, PARTNER_SLOW, partnerVoice)}
                        aria-label="Nghe chậm"
                        className="min-h-10 rounded-full border border-slate-200 dark:border-zinc-700 px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:text-zinc-300 dark:hover:bg-zinc-800 inline-flex items-center gap-1"
                      >
                        <Turtle className="w-3.5 h-3.5" aria-hidden="true" /> Chậm
                      </button>
                    )}
                    {!showEn && (
                      <button
                        type="button"
                        onClick={() => setRevealStage((prev) => ({ ...prev, [key]: "en" }))}
                        className="min-h-10 px-2 text-xs font-semibold text-teal-800 dark:text-teal-300 hover:underline"
                      >
                        Xem chữ
                      </button>
                    )}
                    {showEn && !showVi && !challenge && (
                      <button
                        type="button"
                        onClick={() => setRevealStage((prev) => ({ ...prev, [key]: "vi" }))}
                        className="min-h-10 px-2 text-xs font-semibold text-teal-800 dark:text-teal-300 hover:underline"
                      >
                        Xem nghĩa
                      </button>
                    )}
                  </div>
                </div>
              )}
              {mine && (
                <div className="flex justify-end">
                  <div
                    className={`max-w-[80%] min-w-0 break-words rounded-2xl rounded-br-sm bg-teal-700 dark:bg-teal-700 text-white px-4 py-2.5 ${
                      i === newestMine ? "origin-bottom-right animate-bubble-in-mine" : ""
                    }`}
                  >
                    <span className="block text-base font-medium">
                      <TapText text={mine.en} unlearned={words.unlearned} onWord={(w) => words.open(w, mine.en)} tone="dark" />
                    </span>
                    <span className="block text-sm text-teal-50">{mine.vi}</span>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {finished && (
          <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 md:p-4 space-y-3">
            <p className="inline-flex items-center gap-2 text-lg font-semibold text-slate-900 dark:text-zinc-100">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-green-50 text-green-700 dark:bg-green-500/10 dark:text-green-300">
                <Trophy className="h-4 w-4" aria-hidden="true" />
              </span>
              Xong rồi! 🎉
            </p>
            <p className="text-sm text-slate-700 dark:text-zinc-300">Mục tiêu: {situation.goal_vi}</p>
            {summary && summary.turns > 0 && (
              <div className="rounded-xl bg-slate-50 dark:bg-zinc-800/50 p-3 space-y-1 text-sm text-slate-700 dark:text-zinc-300">
                {summary.stars && <p className="text-lg">{"⭐".repeat(summary.stars)}{"☆".repeat(3 - summary.stars)}</p>}
                <p>
                  Đúng ngay lần đầu: <span className="font-semibold">{summary.first}/{summary.turns} lượt</span> ({Math.round(summary.score * 100)}%)
                </p>
                {summary.prev !== undefined && (
                  <p className="text-sm text-slate-500 dark:text-zinc-400">
                    Lần trước {Math.round(summary.prev * 100)}%{" "}
                    {summary.score > summary.prev ? "→ bạn tiến bộ rồi 👏" : summary.score < summary.prev ? "→ lần này kém hơn một chút, thử lại nhé" : "→ giữ vững phong độ"}
                  </p>
                )}
              </div>
            )}
            {usedWords.length > 0 && (
              <p className="rounded-xl bg-green-50 dark:bg-green-950/30 px-3 py-2 text-sm text-green-800 dark:text-green-200">
                Bạn đã dùng đúng {usedWords.length} từ đang học: <span className="font-semibold">{usedWords.join(", ")}</span>. Các từ
                này được tính là đã ôn hôm nay.
              </p>
            )}
            {missed.size > 0 && (
              <div className="text-sm text-slate-700 dark:text-zinc-300">
                <p className="font-semibold text-slate-900 dark:text-zinc-100">Câu cần luyện thêm (sẽ quay lại trong phần ôn):</p>
                <ul className="mt-1 space-y-1">
                  {[...missed].map((id) => (
                    <li key={id} className="flex items-center gap-2">
                      <button onClick={() => handleSpeak(lineOf.get(id)?.en ?? "")} aria-label="Nghe câu" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-700 hover:bg-teal-100 dark:bg-teal-400/10 dark:text-teal-300">
                        <Volume2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <span>{lineOf.get(id)?.en}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {weakWords.current.size > 0 && (
              <div className="text-sm text-slate-700 dark:text-zinc-300">
                <p className="font-semibold text-slate-900 dark:text-zinc-100">Từ máy nghe chưa chắc, hãy nói rõ hơn:</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {[...weakWords.current].map((w) => (
                    <button key={w} onClick={() => handleSpeak(w)} className="min-h-10 px-3 rounded-full bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 text-sm font-semibold inline-flex items-center gap-1.5">
                      <Volume2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> {w}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Button variant={backLabel === "Tiếp tục" ? "secondary" : "primary"} size="lg" onClick={restart}>
                <RotateCcw className="w-5 h-5" aria-hidden="true" /> Nói lại
              </Button>
              <Button variant={backLabel === "Tiếp tục" ? "primary" : "secondary"} size="lg" onClick={onBack}>
                {backLabel}
              </Button>
            </div>
          </div>
        )}
        <div ref={bottom} />
      </div>

      {/* The learner's answer */}
      {waiting && target && (
        <div className="shrink-0 max-h-[60%] overflow-y-auto overflow-x-hidden rounded-t-2xl border border-b-0 border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-4 pt-4 space-y-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-1px_3px_rgba(15,23,42,0.05)]">
          {method === "tiles" || method === "choose" ? (
            <p className="text-base text-slate-700 dark:text-zinc-300">
              Nói:{" "}
              <span className="font-semibold text-slate-900 dark:text-zinc-100">
                «<ViText vi={target.vi} en={target.en} off={challenge} onHint={() => (lookedUp.current = true)} />»
              </span>
            </p>
          ) : (
            <div className="text-base text-slate-700 dark:text-zinc-300">
              <p>
                Bạn muốn nói:{" "}
                <span className="font-semibold text-slate-900 dark:text-zinc-100">
                  {replies.map((l, i) => (
                    <span key={l.id}>
                      {i > 0 && " hoặc "}«<ViText vi={l.vi} en={l.en} off={challenge} speak={false} onHint={() => (lookedUp.current = true)} />»
                    </span>
                  ))}
                </span>
              </p>
              {!challenge && !hint && <ViTextNote />}
              {hint ? (
                <ul className="mt-1 text-sm text-teal-800 dark:text-teal-300 list-disc pl-5">
                  {replies.map((l) => (
                    <li key={l.id}>{l.en}</li>
                  ))}
                </ul>
              ) : (
                !challenge && (
                  <button onClick={() => setHint(true)} className="mt-1 min-h-10 inline-flex items-center gap-1 text-sm font-semibold text-teal-700 dark:text-teal-300">
                    <Lightbulb className="w-4 h-4" aria-hidden="true" /> Xem gợi ý
                  </button>
                )
              )}
            </div>
          )}

          {/* The answer itself: shakes on a miss (transform only, no remount: typed text and focus stay) */}
          <div ref={answerMotion.ref} className="space-y-3">
            {method === "choose" && (
              <div className="space-y-2">
                {choices.map((c) => {
                  const bad = wrongPicks.has(c.line.id);
                  return (
                    <button
                      key={c.line.id}
                      onClick={() => pickChoice(c)}
                      disabled={bad}
                      className={`w-full min-h-12 text-left rounded-xl border px-4 py-2.5 ${
                        bad
                          ? "border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 opacity-70"
                          : "border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 hover:border-teal-600/50 hover:bg-teal-50/50 dark:hover:bg-teal-400/5"
                      }`}
                    >
                      <span className="block text-base font-semibold">{c.line.en}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {method === "tiles" && (
              <>
                <WordTileBoard
                  tiles={bank}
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
                  enterKeyHint="send"
                  placeholder="Gõ câu tiếng Anh…"
                  className="flex-1 min-w-0 min-h-12 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2.5 text-base text-slate-900 dark:text-zinc-100 focus:border-teal-600 focus:outline-none"
                />
                <Button type="submit" disabled={!typed.trim()} aria-label="Gửi" className="px-4">
                  <Send className="w-5 h-5" aria-hidden="true" />
                </Button>
              </form>
            )}

            {method === "self" && target && (
              <div className="space-y-3">
                {!selfRevealed ? (
                  <>
                    <p className="text-xs text-slate-600 dark:text-zinc-400">
                      Tự nói thành tiếng câu tiếng Anh (đáp án đang ẩn để bạn tự nhớ), rồi bấm Đã nói.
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
                        onClick={() => handleSpeak(target.en)}
                        aria-label="Nghe lại mẫu"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-teal-700 shadow-2xs dark:bg-zinc-900 dark:text-teal-300"
                      >
                        <Volume2 className="w-5 h-5" aria-hidden="true" />
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className="text-base font-bold text-slate-900 dark:text-zinc-100">{target.en}</p>
                        <p className="text-xs text-slate-600 dark:text-zinc-400">{target.vi}</p>
                      </div>
                    </div>
                    <p className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                      Nghe mẫu rồi tự đánh giá (kết quả được lưu vào lịch ôn):
                    </p>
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
            )}

            {method === "say" && (
              <>
                <MicButton mic={mic} onStart={() => say()} idleLabel="Bấm để nói" />
                {mic.problem && <p className="text-sm text-red-700 dark:text-red-300">{mic.problem}</p>}
              </>
            )}
          </div>

          {feedback && (
            <FeedbackNote motionKey={feedbackKey}>
              <p>{feedback}</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold">
                {method === "say" && canPlayRecording() && (
                  <button onClick={playRecording} className="min-h-10 underline underline-offset-2 inline-flex items-center gap-1">
                    <Volume2 className="w-4 h-4" aria-hidden="true" /> Nghe lại giọng mình
                  </button>
                )}
                {fails >= SHOW_ANSWER_AFTER && (
                  <button onClick={showAnswer} className="min-h-[40px] underline underline-offset-2">
                    Xem đáp án
                  </button>
                )}
              </div>
            </FeedbackNote>
          )}

          <div className="space-y-2 border-t border-slate-100 pt-2.5 dark:border-zinc-800">
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {primaryMethods.map((m) => {
                const Icon = METHOD_ICON[m];
                return (
                  <button
                    key={m}
                    onClick={() => changeMethod(m)}
                    aria-pressed={method === m}
                    className={`px-3 min-h-11 rounded-full text-sm font-semibold inline-flex items-center gap-1.5 ${
                      method === m
                        ? "bg-teal-50 dark:bg-teal-400/10 text-teal-800 dark:text-teal-300"
                        : "text-slate-600 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-800"
                    }`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" /> {LEVEL_LABEL[m]}
                  </button>
                );
              })}
              {hintMethods.length > 0 && (
                <button
                  type="button"
                  onClick={() => setHintsOpen((v) => !v)}
                  aria-expanded={hintsOpen || method === "choose" || method === "tiles"}
                  className={`px-3 min-h-11 rounded-full text-sm font-semibold inline-flex items-center gap-1.5 ${
                    method === "choose" || method === "tiles"
                      ? "bg-teal-50 dark:bg-teal-400/10 text-teal-800 dark:text-teal-300"
                      : "text-slate-600 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-800"
                  }`}
                >
                  <Lightbulb className="w-4 h-4" aria-hidden="true" /> Cần gợi ý
                </button>
              )}
              <button
                type="button"
                onClick={toggleQuietMode}
                aria-pressed={quietMode}
                className={`px-3 min-h-11 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 ${
                  quietMode
                    ? "bg-amber-50 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200"
                    : "text-slate-500 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-800"
                }`}
              >
                <VolumeX className="w-3.5 h-3.5" aria-hidden="true" /> Không nói to được lúc này
              </button>
            </div>
            {hintMethods.length > 0 && (hintsOpen || method === "choose" || method === "tiles") && (
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {hintMethods.map((m) => {
                  const Icon = METHOD_ICON[m];
                  return (
                    <button
                      key={m}
                      onClick={() => changeMethod(m)}
                      aria-pressed={method === m}
                      className={`px-3 min-h-11 rounded-full text-sm font-semibold inline-flex items-center gap-1.5 border ${
                        method === m
                          ? "border-teal-600 bg-teal-50 dark:bg-teal-400/10 text-teal-800 dark:text-teal-300"
                          : "border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-800"
                      }`}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" /> {LEVEL_LABEL[m]}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
      {words.sheet}
    </div>
  );
}
