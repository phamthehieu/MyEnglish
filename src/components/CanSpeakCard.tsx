import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { CheckCircle2, Mic, MessageSquare } from "lucide-react";
import { Card } from "./ui/kit";
import { summarizeSpeakingProgress, type SpeakingProgressSummary } from "@/services/speakingProgress";
import { TALK_UPDATED_EVENT } from "@/services/talk/progress";
import { PATTERNS_UPDATED_EVENT } from "@/services/patterns/progress";
import { ROADMAP_EVENT } from "@/services/roadmap/state";

/**
 * The "Tôi có thể…" items already on screen in this run of the app (memory only, no storage): one gained since the
 * learner last looked (a stage or a situation finished meanwhile) rises in when the card shows again (M10).
 * Null until the card is first shown, so nothing animates on the first visit.
 */
let seenCanDo: Set<string> | null = null;

/**
 * Progress card answering "What can I already say?" (#42):
 * fluent situations, mastered sentence patterns, solid sounds, topic breakdown,
 * and concrete CEFR "Tôi có thể..." statements.
 */
export default function CanSpeakCard() {
  const [summary, setSummary] = useState<SpeakingProgressSummary>(() => summarizeSpeakingProgress());

  useEffect(() => {
    const refresh = () => setSummary(summarizeSpeakingProgress());
    window.addEventListener(TALK_UPDATED_EVENT, refresh);
    window.addEventListener(PATTERNS_UPDATED_EVENT, refresh);
    window.addEventListener(ROADMAP_EVENT, refresh);
    window.addEventListener("myenglish-pronunciation-updated", refresh);
    return () => {
      window.removeEventListener(TALK_UPDATED_EVENT, refresh);
      window.removeEventListener(PATTERNS_UPDATED_EVENT, refresh);
      window.removeEventListener(ROADMAP_EVENT, refresh);
      window.removeEventListener("myenglish-pronunciation-updated", refresh);
    };
  }, []);

  const {
    micAvailable,
    situationsFluent,
    situationsTotal,
    patternsMastered,
    patternsTotal,
    soundsMastered,
    soundsPassed,
    soundsTotal,
    topics,
    canDo,
  } = summary;

  // First visit in this run: everything counts as seen. Later, what is new is marked once it has been shown
  if (seenCanDo === null) seenCanDo = new Set(canDo.map((c) => c.id));
  const seen = seenCanDo;
  useEffect(() => {
    for (const c of summary.canDo) seenCanDo?.add(c.id);
  }, [summary]);

  return (
    <Card className="space-y-3" aria-label="Có thể nói">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-zinc-100">
          <MessageSquare className="h-5 w-5 text-teal-700 dark:text-teal-300" />
          <span>Có thể nói</span>
        </div>
        {!micAvailable && (
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-zinc-800 dark:text-zinc-400">
            <Mic className="h-3 w-3" /> Tính theo bài hoàn thành
          </span>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="min-w-0 rounded-xl bg-slate-50 p-3 dark:bg-zinc-800/50">
          <div className="text-xl font-bold tabular-nums text-slate-900 dark:text-zinc-100">
            {situationsFluent}
            <span className="text-xs font-normal text-slate-500 dark:text-zinc-400">/{situationsTotal}</span>
          </div>
          <div className="text-xs font-medium text-slate-700 dark:text-zinc-300">Tình huống giao tiếp được</div>
        </div>
        <div className="min-w-0 rounded-xl bg-slate-50 p-3 dark:bg-zinc-800/50">
          <div className="text-xl font-bold tabular-nums text-slate-900 dark:text-zinc-100">
            {patternsMastered}
            <span className="text-xs font-normal text-slate-500 dark:text-zinc-400">/{patternsTotal}</span>
          </div>
          <div className="text-xs font-medium text-slate-700 dark:text-zinc-300">Mẫu câu đã vững</div>
        </div>
        <div className="min-w-0 rounded-xl bg-slate-50 p-3 dark:bg-zinc-800/50">
          <div className="text-xl font-bold tabular-nums text-slate-900 dark:text-zinc-100">
            {soundsMastered}
            <span className="text-xs font-normal text-slate-500 dark:text-zinc-400">/{soundsTotal}</span>
          </div>
          <div className="text-xs font-medium text-slate-700 dark:text-zinc-300">
            Âm đã vững{soundsPassed > soundsMastered ? ` (${soundsPassed} đã học)` : ""}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {topics.map((t) => (
          <div
            key={t.group}
            className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2 text-xs dark:border-zinc-800"
          >
            <span className="font-medium text-slate-700 dark:text-zinc-300">{t.label}</span>
            <span className="tabular-nums font-semibold text-teal-700 dark:text-teal-300">
              {t.done}/{t.total} tình huống
            </span>
          </div>
        ))}
      </div>

      {canDo.length > 0 ? (
        <div className="space-y-1.5 pt-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
            Những điều bạn đã nói được
          </p>
          <ul className="space-y-1.5">
            {canDo.slice(0, 6).map((item) => (
              <li
                key={item.id}
                className={cn("flex items-start gap-2 text-sm text-slate-700 dark:text-zinc-300", !seen.has(item.id) && "animate-rise-in")}
                style={seen.has(item.id) ? undefined : { animationDelay: "120ms" }}
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span className="min-w-0 flex-1">{item.statement}</span>
                <span className="shrink-0 rounded-md bg-teal-50 px-1.5 py-0.5 text-[11px] font-bold text-teal-700 dark:bg-teal-500/15 dark:text-teal-300">
                  {item.cefr}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-xs text-slate-500 dark:text-zinc-400">
          Hoàn thành một tình huống ở mục Hội thoại hoặc một chặng ở Lộ trình nói để mở khóa các mốc "Tôi có thể...".
        </p>
      )}
    </Card>
  );
}
