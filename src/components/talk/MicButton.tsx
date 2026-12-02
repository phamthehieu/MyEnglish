import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Loader2, Mic, Square, X } from "lucide-react";
import { Sheen } from "@/components/ui/Motion";
import { useSimpleMode } from "@/components/Jargon";
import type { MicHandle } from "./useMic";

/**
 * The quiet top line of a speaking practice (same as the review session's): a round back/close button, what is
 * being practised, how far along, and a thin teal bar. `right` replaces the count when there is no bar to show.
 */
export function PracticeTop({
  onBack,
  backLabel,
  close = false,
  label,
  count,
  percent,
  right,
}: {
  onBack?: () => void;
  backLabel: string;
  /** An X instead of an arrow (leaving a running practice) */
  close?: boolean;
  label: ReactNode;
  count?: ReactNode;
  percent?: number;
  right?: ReactNode;
}) {
  const simple = useSimpleMode();
  const width = percent == null ? undefined : Math.max(0, Math.min(100, percent));
  // The bar grew (a new sentence): a light passes once over it. A decoration: not in simple mode
  const lastWidth = useRef(width);
  const [sheen, setSheen] = useState(0);
  useEffect(() => {
    const before = lastWidth.current;
    lastWidth.current = width;
    if (width != null && before != null && width > before) setSheen((n) => n + 1);
  }, [width]);

  return (
    <div className="flex items-center gap-3">
      {onBack && (
        <button
          onClick={onBack}
          aria-label={backLabel}
          title={backLabel}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
        >
          {close ? <X className="h-5 w-5" /> : <ArrowLeft className="h-5 w-5" />}
        </button>
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center justify-between gap-2 text-xs font-semibold">
          <span className="min-w-0 truncate text-slate-500 dark:text-zinc-400">{label}</span>
          {count != null && <span className="shrink-0 text-teal-800 dark:text-teal-300">{count}</span>}
        </div>
        {width != null && (
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800">
            <div
              className="relative h-full overflow-hidden rounded-full bg-teal-700 transition-[width] duration-300 dark:bg-teal-500"
              style={{ width: `${width}%` }}
            >
              {!simple && <Sheen trigger={sheen} />}
            </div>
          </div>
        )}
      </div>
      {right}
    </div>
  );
}

/** The round mic in the middle, its label under it: the whole thing is one button */
const WRAP = "group mx-auto flex w-full flex-col items-center gap-2 rounded-2xl py-1 text-sm font-semibold disabled:cursor-not-allowed";
const CIRCLE =
  "relative flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-white shadow-sm transition-transform group-active:scale-95";
/**
 * A ring spreading out from behind the listening mic. Its own opacity and size are what stays under Reduce Motion
 * (the animation is switched off there): the first ring is a still halo, the second one is not seen.
 */
const RING = "pointer-events-none absolute inset-0 rounded-full bg-red-500 scale-[1.15] animate-ripple";

/** The one button for speaking: start, stop, and what it is doing meanwhile */
export default function MicButton({
  mic,
  onStart,
  idleLabel = "Bấm để nói",
}: {
  mic: MicHandle;
  onStart: () => void;
  idleLabel?: string;
}) {
  const listening = mic.phase === "listening";
  const busy = !listening && mic.phase !== "idle";
  // A new phase fades its icon in (keyed: the same icon in two phases does not fade again)
  const icon = listening ? (
    <Square className="h-6 w-6 fill-white" aria-hidden="true" />
  ) : busy ? (
    <Loader2 className="h-7 w-7 animate-spin" aria-hidden="true" />
  ) : (
    <Mic className="h-7 w-7" aria-hidden="true" />
  );
  return (
    <button onClick={listening ? mic.stop : onStart} disabled={busy} className={WRAP}>
      <span className="relative flex h-16 w-16 shrink-0">
        {listening && (
          <>
            <span aria-hidden="true" className={`${RING} opacity-25`} />
            <span aria-hidden="true" className={`${RING} opacity-0`} style={{ animationDelay: "600ms" }} />
          </>
        )}
        <span
          className={`${CIRCLE} ${
            listening
              ? "bg-red-600 group-hover:bg-red-700"
              : busy
                ? "bg-teal-700/60 dark:bg-teal-700/60"
                : "bg-teal-700 group-hover:bg-teal-800 dark:bg-teal-700 dark:group-hover:bg-teal-800"
          }`}
        >
          <span key={listening ? "stop" : busy ? "busy" : "mic"} className="flex animate-in fade-in duration-fast">
            {icon}
          </span>
        </span>
      </span>
      {/* Positioned: drawn above the spreading rings */}
      <span className={`relative text-center ${listening ? "max-w-xs text-red-700 dark:text-red-300" : "text-teal-800 dark:text-teal-300"}`}>
        {listening
          ? "Đang nghe… Đọc xong thì dừng lại, máy sẽ tự chấm (hoặc bấm để dừng)"
          : busy
            ? mic.phase === "preparing"
              ? "Đang chuẩn bị (lần đầu hơi lâu)…"
              : "Đang chấm…"
            : idleLabel}
      </span>
    </button>
  );
}
