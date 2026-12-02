import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, MessageCircle, Snail, Volume2 } from "lucide-react";
import type { Situation } from "@/types/situation";
import { handleSpeak, SLOW_RATE } from "@/components/review/speech";
import { asrAvailable, playRecording, canPlayRecording, speechUnavailableText } from "@/services/pronunciationCheck";
import { judgeSpoken, type SpokenVerdict } from "@/services/talk/engine";
import { recordLineTry } from "@/services/talk/progress";
import { answeredSentence } from "@/services/learningLinks";
import { Button, Card } from "@/components/ui/kit";
import { FeedbackNote, StepIn } from "@/components/ui/Motion";
import { useAnswerMotion, type AnswerKind } from "@/lib/motion";
import MicButton, { PracticeTop } from "./MicButton";
import { useMic } from "./useMic";

/** The colour of the verdict: right (green), unsure or another sentence (amber), not heard clearly (grey), the mic (red) */
const NEUTRAL = "border-slate-200 bg-slate-50 text-slate-700 dark:border-zinc-700 dark:bg-zinc-800/50 dark:text-zinc-300";
const TONE: Record<SpokenVerdict["kind"], { tone: "ok" | "warn" | "wrong"; className?: string }> = {
  ok: { tone: "ok" },
  shaky: { tone: "warn" },
  other: { tone: "warn" },
  unclear: { tone: "warn", className: NEUTRAL },
  silent: { tone: "warn", className: NEUTRAL },
  error: { tone: "wrong" },
};
/** How the answer moves: a pop when right, a smaller one when unsure, a shake for a miss; none for the microphone */
// "unclear" stays still: the note says the machine did not hear clearly, a shake would say the learner was wrong
const ANSWER_MOTION: Partial<Record<SpokenVerdict["kind"], AnswerKind>> = { ok: "ok", shaky: "close", other: "wrong" };

/** Step 1: hear each sentence of the situation and say it, before the conversation */
export default function WarmUp({
  situation,
  onBack,
  onChat,
}: {
  situation: Situation;
  onBack: () => void;
  onChat: () => void;
}) {
  const [index, setIndex] = useState(0);
  /** Going back a sentence: it comes in from the left */
  const [back, setBack] = useState(false);
  const [verdict, setVerdict] = useState<SpokenVerdict | null>(null);
  /** Changes with each try: the new verdict rises in even with the same words */
  const [verdictKey, setVerdictKey] = useState(0);
  const answerMotion = useAnswerMotion();
  const mic = useMic();
  const canSpeak = asrAvailable();
  const line = situation.lines[index];
  const last = index === situation.lines.length - 1;

  // A new sentence: forget the last answer, stop listening, and say it once
  useEffect(() => {
    setVerdict(null);
    mic.cancel();
    const timer = window.setTimeout(() => handleSpeak(line.en), 400);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [line.id]);

  const say = () =>
    mic.begin(situation, [line], (result, grammar) => {
      const v = judgeSpoken(result, grammar, new Set([line.id]));
      console.info(
        "[talk] warmup",
        line.id,
        v.kind,
        `raw="${result.text ?? ""}"`,
        `peak=${(result.peak ?? 0).toFixed(2)}`,
        `conf=${v.conf?.toFixed(2) ?? "-"}`,
        result.error ?? ""
      );
      recordLineTry(line.id, v.kind === "ok", v.heard);
      // Said after reading it: practice of the day, not a recall of its words (and a miss is the voice, not memory)
      if (v.kind === "ok") answeredSentence("talk", line.en, { ok: true, unaided: false });
      setVerdict(v);
      setVerdictKey((k) => k + 1);
      const motion = ANSWER_MOTION[v.kind];
      if (motion) answerMotion.play(motion);
    });

  return (
    <div className="space-y-4">
      <PracticeTop
        onBack={onBack}
        backLabel="Danh sách"
        label={situation.title_vi}
        count={`Khởi động · câu ${index + 1}/${situation.lines.length}`}
        percent={((index + 1) / situation.lines.length) * 100}
      />

      <StepIn stepKey={index} back={back}>
        <Card className="space-y-4">
          <div className="space-y-2">
            <p className="text-2xl font-bold leading-snug text-slate-900 dark:text-zinc-100">{line.en}</p>
            <p className="text-base text-slate-700 dark:text-zinc-300">{line.vi}</p>
            {line.note && <p className="text-sm text-teal-800 dark:text-teal-300">{line.note}</p>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => handleSpeak(line.en)}>
              <Volume2 className="w-4 h-4" aria-hidden="true" /> Nghe
            </Button>
            <Button variant="secondary" onClick={() => handleSpeak(line.en, SLOW_RATE)}>
              <Snail className="w-4 h-4" aria-hidden="true" /> Nghe chậm
            </Button>
          </div>

          {canSpeak ? (
            <div ref={answerMotion.ref} className="space-y-3 border-t border-slate-100 pt-4 dark:border-zinc-800">
              <MicButton mic={mic} onStart={say} idleLabel="Nói câu này" />
              {mic.problem && <p className="text-sm text-red-700 dark:text-red-300">{mic.problem}</p>}
              {verdict && (
                <FeedbackNote motionKey={verdictKey} tone={TONE[verdict.kind].tone} className={`space-y-2 p-3 ${TONE[verdict.kind].className ?? ""}`}>
                  <p>{verdict.message}</p>
                  {(verdict.kind === "ok" || verdict.kind === "shaky" || verdict.kind === "other") && canPlayRecording() && (
                    <button onClick={playRecording} className="min-h-10 text-sm font-semibold underline underline-offset-2 inline-flex items-center gap-1">
                      <Volume2 className="w-4 h-4" aria-hidden="true" /> Nghe lại giọng mình
                    </button>
                  )}
                </FeedbackNote>
              )}
            </div>
          ) : (
            <p className="text-sm text-slate-500 dark:text-zinc-400">{speechUnavailableText()}</p>
          )}
        </Card>
      </StepIn>

      <div className="flex gap-2">
        <Button
          variant="secondary"
          size="lg"
          onClick={() => {
            setBack(true);
            setIndex((i) => Math.max(0, i - 1));
          }}
          disabled={index === 0}
          aria-label="Câu trước"
          className="px-5"
        >
          <ArrowLeft className="w-5 h-5" />
        </Button>
        {last ? (
          <Button size="lg" className="flex-1" onClick={onChat}>
            <MessageCircle className="w-5 h-5" /> Vào trò chuyện
          </Button>
        ) : (
          <Button
            size="lg"
            className="flex-1"
            onClick={() => {
              setBack(false);
              setIndex((i) => i + 1);
            }}
          >
            Câu tiếp <ArrowRight className="w-5 h-5" aria-hidden="true" />
          </Button>
        )}
      </div>
    </div>
  );
}
