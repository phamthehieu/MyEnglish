import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { SECTION_ACCENT, type NavSectionId } from "@/components/dashboard/shared";

/**
 * The building blocks of the v2 look (docs/design/stitch/executive_focus/DESIGN.md): teal for the one main action,
 * white cards on a light grey page, 16px corners, 48px touch targets. Screens use these instead of their own classes.
 */

/**
 * How things leave (docs/design/animation-upgrade-plan.md M8): render them through usePresence (src/lib/motion.ts)
 * and swap their enter class for one of these while `exiting`. They let clicks through while they fade, and stay at
 * their end state until removed. Reduce Motion never shows them (usePresence removes at once).
 */
export const EXIT_MOTION = {
  /** A toast or a banner at the top: fades and rises a little */
  top: "animate-out fade-out slide-out-to-top-2 duration-fast ease-in-soft fill-mode-forwards pointer-events-none",
  /** A popup card in the middle of the screen */
  pop: "animate-out fade-out zoom-out-95 duration-fast ease-in-soft fill-mode-forwards pointer-events-none",
  /** The dark layer behind a popup or a sheet */
  fade: "animate-out fade-out duration-fast ease-in-soft fill-mode-forwards pointer-events-none",
} as const;

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

const BUTTON: Record<ButtonVariant, string> = {
  primary:
    "bg-teal-700 text-white shadow-[0_4px_0_0_#094c46] hover:brightness-[1.04] active:translate-y-[2px] active:shadow-[0_2px_0_0_#094c46] dark:bg-teal-700 dark:shadow-[0_4px_0_0_#073d38] dark:active:shadow-[0_2px_0_0_#073d38] transition-[transform,filter,background-color] duration-100 motion-reduce:active:translate-y-0 motion-reduce:transition-none",
  secondary:
    "border border-teal-700/30 bg-white text-teal-800 hover:bg-teal-50 active:translate-y-[1px] dark:border-teal-400/40 dark:bg-transparent dark:text-teal-300 dark:hover:bg-teal-400/10 motion-reduce:active:translate-y-0",
  ghost: "text-teal-700 hover:bg-teal-50 dark:text-teal-300 dark:hover:bg-teal-400/10",
  danger: "border border-red-200 bg-white text-red-700 hover:bg-red-50 dark:border-red-500/40 dark:bg-transparent dark:text-red-300 dark:hover:bg-red-500/10",
};

export function Button({
  variant = "primary",
  size = "md",
  block = false,
  className,
  type = "button",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: "sm" | "md" | "lg"; block?: boolean }) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-2xl font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/40 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-zinc-950 disabled:cursor-not-allowed disabled:opacity-60 disabled:active:translate-y-0",
        size === "lg" ? "min-h-14 px-6 text-[17px]" : size === "md" ? "min-h-12 px-5 text-base" : "min-h-10 px-3.5 text-sm",
        block && "w-full",
        BUTTON[variant],
        className
      )}
      {...rest}
    />
  );
}

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-slate-200 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.05)] dark:border-zinc-800 dark:bg-zinc-900 md:p-5",
        className
      )}
      {...rest}
    />
  );
}

/** A small rounded label: "🔥 12 ngày", "Đã xong" */
export function Badge({ tone = "neutral", className, ...rest }: HTMLAttributes<HTMLSpanElement> & { tone?: "neutral" | "teal" | "green" | "amber" | "red" }) {
  const look = {
    neutral: "bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300",
    teal: "bg-teal-50 text-teal-800 dark:bg-teal-400/10 dark:text-teal-300",
    green: "bg-green-50 text-green-700 dark:bg-green-500/10 dark:text-green-300",
    amber: "bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300",
    red: "bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300",
  }[tone];
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", look, className)} {...rest} />;
}

/** The sub-pages of a section, as a row of chips or an integrated underline bar under the header */
export function SubTabs<T extends string>({
  items,
  value,
  onChange,
  label,
  variant = "pills",
  accent = "today",
}: {
  items: Array<{ id: T; label: string; badge?: ReactNode }>;
  value: T;
  onChange: (id: T) => void;
  label: string;
  variant?: "pills" | "underline";
  accent?: NavSectionId;
}) {
  const tone = SECTION_ACCENT[accent];
  if (variant === "underline") {
    return <UnderlineTabs items={items} value={value} onChange={onChange} label={label} tone={tone} />;
  }
  return (
    <div role="tablist" aria-label={label} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-none md:mx-0 md:px-0">
      {items.map((item) => {
        const on = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(item.id)}
            className={cn(
              "inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/40",
              on
                ? tone.solid
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            )}
          >
            {item.label}
            {item.badge}
          </button>
        );
      })}
    </div>
  );
}

/** The underline is drawn this far in from each side of its tab (px) */
const UNDERLINE_INSET = 8;
/** Width of the underline before it is scaled to its tab (px): only transform moves, never the width */
const UNDERLINE_BASE = 64;

/**
 * The underline bar: one line under the tabs that slides to the tab chosen (translateX + scaleX, measured from the
 * tab). Until it is measured (first paint, or no layout as in tests) the chosen tab draws its own still line.
 */
function UnderlineTabs<T extends string>({
  items,
  value,
  onChange,
  label,
  tone,
}: {
  items: Array<{ id: T; label: string; badge?: ReactNode }>;
  value: T;
  onChange: (id: T) => void;
  label: string;
  tone: (typeof SECTION_ACCENT)[NavSectionId];
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState<{ left: number; width: number } | null>(null);
  const measure = useCallback(() => {
    const tab = listRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    // offsetLeft / offsetWidth: layout pixels, the same space as the transform (also under the interface zoom)
    const next = tab && tab.offsetWidth > UNDERLINE_INSET * 2 ? { left: tab.offsetLeft, width: tab.offsetWidth } : null;
    setBar((prev) => (prev === next || (prev && next && prev.left === next.left && prev.width === next.width) ? prev : next));
  }, []);
  // After every render (the tab chosen, a count badge or a label changed its width), before the paint
  useLayoutEffect(measure);
  // A narrower window, a bigger text size or the font arriving moves the tabs without a render
  const ids = items.map((i) => i.id).join("|");
  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(list);
    list.querySelectorAll('[role="tab"]').forEach((tab) => observer.observe(tab));
    return () => observer.disconnect();
  }, [ids, measure]);

  return (
    <div ref={listRef} role="tablist" aria-label={label} className="relative -mx-4 flex gap-1 overflow-x-auto px-4 scrollbar-none md:mx-0 md:px-0">
      {items.map((item) => {
        const on = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(item.id)}
            className={cn(
              "relative inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap px-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-600/40",
              on
                ? tone.text
                : "text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            )}
          >
            {item.label}
            {item.badge}
            {on && !bar && <span aria-hidden="true" className={cn("absolute inset-x-2 bottom-0 h-0.5 rounded-full", tone.underline)} />}
          </button>
        );
      })}
      {bar && (
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute bottom-0 left-0 h-0.5 origin-left rounded-full transition-transform duration-base ease-out-soft motion-reduce:transition-none",
            tone.underline
          )}
          style={{
            width: UNDERLINE_BASE,
            transform: `translateX(${bar.left + UNDERLINE_INSET}px) scaleX(${(bar.width - UNDERLINE_INSET * 2) / UNDERLINE_BASE})`,
          }}
        />
      )}
    </div>
  );
}

export function ProgressBar({ value, tone = "teal", className }: { value: number; tone?: "teal" | "green" | "amber"; className?: string }) {
  const fill = { teal: "bg-teal-700 dark:bg-teal-500", green: "bg-green-600", amber: "bg-amber-500" }[tone];
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800", className)}>
      <div className={cn("h-full rounded-full transition-[width] duration-300 ease-out motion-reduce:transition-none", fill)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

/** A ring that fills with the day's goal; the children sit in its middle */
export function ProgressRing({
  value,
  size = 56,
  stroke = 6,
  done = false,
  trackClassName,
  fillClassName,
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  done?: boolean;
  trackClassName?: string;
  fillClassName?: string;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  const shown = Math.max(0, Math.min(100, value));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className={cn("stroke-slate-100 dark:stroke-zinc-800", trackClassName)} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - shown / 100)}
          className={cn(
            "transition-[stroke-dashoffset] duration-slow ease-out-soft motion-reduce:transition-none",
            done ? "stroke-emerald-400 dark:stroke-emerald-400" : "stroke-teal-700 dark:stroke-teal-500",
            fillClassName
          )}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  );
}
