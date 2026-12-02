/**
 * Small motion pieces shared by the screens (docs/design/animation-upgrade-plan.md). Each one only uses the
 * animate-* utilities of tailwind.config.js, which Reduce Motion switches off (index.css).
 */
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { prefersReducedMotion, useCountUp } from "@/lib/motion";

/** A check mark drawn stroke by stroke (the lucide "check" path); a still check under Reduce Motion */
export function DrawCheck({ className, strokeWidth = 3 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("h-5 w-5", className)}
      aria-hidden="true"
    >
      <path d="M20 6 9 17l-5-5" pathLength={1} className="motion-draw-path animate-draw" />
    </svg>
  );
}

/**
 * The content of one step of a session (a card, a question, a screen of the day): it comes in from the right, or
 * from the left going back. Enter only: the old step is not kept on screen, so heights never jump.
 */
export function StepIn({
  stepKey,
  back = false,
  className,
  children,
}: {
  stepKey: string | number;
  back?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div key={stepKey} className={cn(back ? "animate-step-in-left" : "animate-step-in-right", className)}>
      {children}
    </div>
  );
}

const NOTE_TONE = {
  warn: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200",
  wrong: "border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200",
  ok: "border-success-border bg-success-soft text-success-fg",
} as const;

/**
 * A hint or a verdict under an answer ("Chưa đúng rồi…"): rises in. `motionKey` changes for a new message, so a
 * second miss is seen as new even with the same words.
 */
export function FeedbackNote({
  tone = "warn",
  motionKey,
  className,
  children,
}: {
  tone?: keyof typeof NOTE_TONE;
  motionKey?: string | number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div key={motionKey} role="status" className={cn("animate-rise-in rounded-xl border px-3 py-2 text-sm space-y-1", NOTE_TONE[tone], className)}>
      {children}
    </div>
  );
}

/** A number that counts up when it grows (simple mode: `disabled`, shown at once) */
export function CountUp({ value, disabled, className }: { value: number; disabled?: boolean; className?: string }) {
  const shown = useCountUp(value, { disabled });
  return <span className={cn("tabular-nums", className)}>{shown}</span>;
}

/** A grey block in the shape of what is loading, a light passing over it (still under Reduce Motion) */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("relative overflow-hidden rounded-xl bg-slate-100 dark:bg-zinc-800", className)}>
      <span className="absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-white/60 to-transparent dark:via-white/5" />
    </div>
  );
}

/** A list of skeleton rows while a list loads */
export function SkeletonList({ rows = 3, className, rowClassName = "h-16" }: { rows?: number; className?: string; rowClassName?: string }) {
  return (
    <div className={cn("space-y-2.5", className)} role="status" aria-label="Đang tải">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className={rowClassName} />
      ))}
    </div>
  );
}

/**
 * A light passing once over a bar that just grew. Put it inside a `relative overflow-hidden` bar; `trigger` changes
 * each time the bar grows (0: nothing).
 */
export function Sheen({ trigger }: { trigger: number }) {
  if (!trigger) return null;
  return (
    <span
      key={trigger}
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 left-0 w-full animate-sheen bg-gradient-to-r from-transparent via-white/70 to-transparent opacity-0 dark:via-white/30"
    />
  );
}

/** "+10 XP" floating up and away; `burstKey` changes for each gain (one badge at a time) */
export function XpBurst({ amount, burstKey, className }: { amount: number; burstKey: string | number; className?: string }) {
  // Under Reduce Motion the badge would stay on screen (its animation is what hides it): the XP shows elsewhere
  if (amount <= 0 || prefersReducedMotion()) return null;
  return (
    <span
      key={burstKey}
      aria-hidden="true"
      className={cn(
        "pointer-events-none rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-extrabold text-amber-950 shadow-sm animate-xp-float",
        className
      )}
    >
      +{amount} XP
    </span>
  );
}
