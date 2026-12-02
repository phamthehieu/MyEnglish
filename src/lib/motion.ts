/**
 * Motion for the whole app (docs/design/animation-upgrade-plan.md): the tokens, Reduce Motion, and the few hooks
 * the screens share. Only transform and opacity move; nothing here makes the learner wait.
 * The pure parts (easing, count-up frames, presence steps, FLIP offsets) are tested in test/motion.test.ts.
 */
import { useCallback, useEffect, useRef, useState } from "react";

/** Durations in ms: the same as tailwind.config.js (duration-fast…) and the --motion-* variables of index.css */
export const MOTION = { instant: 80, fast: 150, base: 220, slow: 320, celebrate: 700 } as const;

export const EASE = {
  outSoft: "cubic-bezier(0.22, 1, 0.36, 1)",
  inSoft: "cubic-bezier(0.4, 0, 1, 1)",
  pop: "cubic-bezier(0.34, 1.56, 0.64, 1)",
} as const;

const REDUCE_QUERY = "(prefers-reduced-motion: reduce)";

/** The learner asked the system for less motion (iOS / macOS / Android / Windows setting) */
export function prefersReducedMotion(): boolean {
  try {
    return typeof window !== "undefined" && !!window.matchMedia?.(REDUCE_QUERY).matches;
  } catch {
    return false;
  }
}

/** Same, kept up to date while the app is open (the setting can change at any time) */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(prefersReducedMotion);
  useEffect(() => {
    let query: MediaQueryList | undefined;
    try {
      query = window.matchMedia?.(REDUCE_QUERY);
    } catch {
      return;
    }
    if (!query) return;
    const update = () => setReduced(query!.matches);
    update();
    query.addEventListener?.("change", update);
    return () => query!.removeEventListener?.("change", update);
  }, []);
  return reduced;
}

// ─── Count-up ────────────────────────────────────────────────────────────────

export const easeOutCubic = (t: number): number => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

/** The number shown `elapsed` ms into a count from `from` to `to` (whole numbers; the end is exact) */
export function countUpFrame(from: number, to: number, elapsed: number, duration: number): number {
  if (duration <= 0 || elapsed >= duration) return to;
  return Math.round(from + (to - from) * easeOutCubic(elapsed / duration));
}

/**
 * A number that counts up to `value` when it grows (XP, streak, "3/5 việc"). A smaller number, the first value,
 * Reduce Motion or `disabled` (simple mode) show the value at once.
 */
export function useCountUp(value: number, { duration = 600, disabled = false }: { duration?: number; disabled?: boolean } = {}): number {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(value);
  const shownRef = useRef(value);
  shownRef.current = shown;
  useEffect(() => {
    const from = shownRef.current;
    if (value <= from || reduced || disabled || typeof requestAnimationFrame === "undefined") {
      setShown(value);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const next = countUpFrame(from, value, now - start, duration);
      setShown(next);
      if (next !== value) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, reduced, disabled, duration]);
  return shown;
}

// ─── Presence (exit animations) ──────────────────────────────────────────────

export interface Presence<T> {
  /** What to render: the value, or the last one while it leaves */
  value: T | null;
  /** Leaving: render it with its exit animation, then it is gone */
  exiting: boolean;
}

/** The presence after the value changed to `next` (null: hidden) */
export function presenceOnChange<T>(prev: Presence<T>, next: T | null, reduced: boolean): Presence<T> {
  if (next !== null) return prev.value === next && !prev.exiting ? prev : { value: next, exiting: false };
  if (prev.value === null) return prev;
  if (reduced) return { value: null, exiting: false };
  return prev.exiting ? prev : { value: prev.value, exiting: true };
}

/** The presence once the exit animation ended (a value shown again meanwhile stays) */
export function presenceOnExitEnd<T>(prev: Presence<T>): Presence<T> {
  return prev.exiting ? { value: null, exiting: false } : prev;
}

/**
 * Keeps a toast, a popup or a sheet on screen `exitMs` more after it is closed, so it can leave with an animation
 * instead of vanishing. `value`: what is shown (null / undefined / false: nothing); keep it stable (a state value),
 * the last one is rendered while it leaves. Reduce Motion: removed at once.
 */
export function usePresence<T>(value: T | null | undefined | false, exitMs: number = MOTION.fast): Presence<T> {
  const reduced = useReducedMotion();
  const next = value === undefined || value === false || value === null ? null : value;
  const [state, setState] = useState<Presence<T>>(() => ({ value: next, exiting: false }));
  // Updated during the render (not in an effect): an opened popup shows on the same frame
  const updated = presenceOnChange(state, next, reduced);
  if (updated !== state) setState(updated);
  useEffect(() => {
    if (!state.exiting) return;
    const timer = setTimeout(() => setState(presenceOnExitEnd), exitMs);
    return () => clearTimeout(timer);
  }, [state.exiting, exitMs]);
  return updated;
}

// ─── FLIP: an element that moves glides from where it was ────────────────────

export interface RectLike {
  left: number;
  top: number;
}

/** How far back an element must be drawn to look where it was; null when it did not move */
export function flipOffset(from: RectLike, to: RectLike): { dx: number; dy: number } | null {
  const dx = from.left - to.left;
  const dy = from.top - to.top;
  return Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 ? null : { dx, dy };
}

/**
 * FLIP for elements that move between two places (a word tile from the bank into the answer and back):
 * `capture(key, element)` right before the state change, `land(key)` as the ref of the element where it arrives.
 * The arriving element is drawn at the old place and glides to the new one (Web Animations, transform only).
 * A new tap cancels a glide still running on that element.
 */
export function useFlip() {
  const pending = useRef(new Map<string, RectLike>());
  const capture = useCallback((key: string, from: Element | null | undefined) => {
    if (!from || prefersReducedMotion()) return;
    const r = from.getBoundingClientRect();
    pending.current.set(key, { left: r.left, top: r.top });
  }, []);
  const land = useCallback(
    (key: string) => (el: HTMLElement | null) => {
      if (!el) return;
      const from = pending.current.get(key);
      if (!from) return;
      pending.current.delete(key);
      const to = el.getBoundingClientRect();
      const offset = flipOffset(from, to);
      if (!offset || typeof el.animate !== "function") return;
      el.getAnimations?.().forEach((a) => a.cancel());
      el.animate([{ transform: `translate(${offset.dx}px, ${offset.dy}px)` }, { transform: "translate(0, 0)" }], {
        duration: MOTION.base,
        easing: EASE.outSoft,
      });
    },
    []
  );
  return { capture, land };
}

// ─── Answer feedback ─────────────────────────────────────────────────────────

export type AnswerKind = "ok" | "close" | "wrong";

/** Right: a small pop; close: a softer one; wrong: a short shake. Transform only. */
const ANSWER_FRAMES: Record<AnswerKind, { frames: Keyframe[]; duration: number; easing: string }> = {
  ok: {
    frames: [{ transform: "scale(1)" }, { transform: "scale(1.03)" }, { transform: "scale(1)" }],
    duration: 200,
    easing: EASE.pop,
  },
  close: {
    frames: [{ transform: "scale(1)" }, { transform: "scale(1.012)" }, { transform: "scale(1)" }],
    duration: 200,
    easing: EASE.outSoft,
  },
  wrong: {
    frames: [
      { transform: "translateX(0)" },
      { transform: "translateX(-5px)" },
      { transform: "translateX(5px)" },
      { transform: "translateX(-3px)" },
      { transform: "translateX(0)" },
    ],
    duration: 240,
    easing: "ease-in-out",
  },
};

/** Plays the right / close / wrong motion on `el` (no class, no remount: typed text and focus stay) */
export function playAnswerMotion(el: Element | null | undefined, kind: AnswerKind): void {
  if (!el || typeof (el as HTMLElement).animate !== "function" || prefersReducedMotion()) return;
  const { frames, duration, easing } = ANSWER_FRAMES[kind];
  el.getAnimations?.().forEach((a) => a.cancel());
  (el as HTMLElement).animate(frames, { duration, easing });
}

/** `ref` for the answer area, `play(kind)` when the answer is judged */
export function useAnswerMotion<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T>(null);
  const play = useCallback((kind: AnswerKind) => playAnswerMotion(ref.current, kind), []);
  return { ref, play };
}
