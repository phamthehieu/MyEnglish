import { afterEach, describe, expect, it } from "vitest";
import {
  countUpFrame,
  easeOutCubic,
  flipOffset,
  MOTION,
  prefersReducedMotion,
  presenceOnChange,
  presenceOnExitEnd,
  type Presence,
} from "@/lib/motion";

const g = globalThis as unknown as { window?: unknown };
afterEach(() => {
  delete g.window;
});

function withReduceMotion(on: boolean) {
  g.window = { matchMedia: (q: string) => ({ matches: on && q.includes("reduce"), media: q }) };
}

describe("motion tokens and Reduce Motion", () => {
  it("keeps the durations of the plan, shortest to longest", () => {
    expect(MOTION).toEqual({ instant: 80, fast: 150, base: 220, slow: 320, celebrate: 700 });
  });

  it("reads the system setting, and is off without a window or matchMedia", () => {
    expect(prefersReducedMotion()).toBe(false);
    withReduceMotion(true);
    expect(prefersReducedMotion()).toBe(true);
    withReduceMotion(false);
    expect(prefersReducedMotion()).toBe(false);
    g.window = {};
    expect(prefersReducedMotion()).toBe(false);
  });
});

describe("count-up", () => {
  it("eases out from 0 to 1 and stays in bounds", () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
    expect(easeOutCubic(-1)).toBe(0);
    expect(easeOutCubic(2)).toBe(1);
  });

  it("shows whole numbers on the way and the exact value at the end", () => {
    const frames = [0, 100, 200, 300, 400, 500, 600].map((t) => countUpFrame(10, 50, t, 600));
    expect(frames[0]).toBe(10);
    expect(frames[frames.length - 1]).toBe(50);
    for (let i = 1; i < frames.length; i++) expect(frames[i]).toBeGreaterThanOrEqual(frames[i - 1]);
    expect(frames.every(Number.isInteger)).toBe(true);
    expect(countUpFrame(10, 50, 9999, 600)).toBe(50);
    expect(countUpFrame(10, 50, 0, 0)).toBe(50);
  });
});

describe("presence (exit animations)", () => {
  const hidden: Presence<string> = { value: null, exiting: false };

  it("shows at once, leaves with an exit, then is gone", () => {
    const shown = presenceOnChange(hidden, "Đã lưu", false);
    expect(shown).toEqual({ value: "Đã lưu", exiting: false });
    const leaving = presenceOnChange(shown, null, false);
    expect(leaving).toEqual({ value: "Đã lưu", exiting: true });
    // Closing again while it leaves changes nothing
    expect(presenceOnChange(leaving, null, false)).toBe(leaving);
    expect(presenceOnExitEnd(leaving)).toEqual(hidden);
  });

  it("is removed at once under Reduce Motion", () => {
    expect(presenceOnChange({ value: "x", exiting: false }, null, true)).toEqual(hidden);
  });

  it("comes back when opened again during its exit, and the end of the old exit does not remove it", () => {
    const leaving: Presence<string> = { value: "a", exiting: true };
    const again = presenceOnChange(leaving, "b", false);
    expect(again).toEqual({ value: "b", exiting: false });
    expect(presenceOnExitEnd(again)).toBe(again);
  });

  it("keeps the same object while nothing changes (no extra render)", () => {
    const shown: Presence<string> = { value: "a", exiting: false };
    expect(presenceOnChange(shown, "a", false)).toBe(shown);
    expect(presenceOnChange(hidden, null, false)).toBe(hidden);
  });
});

describe("FLIP offsets", () => {
  it("draws the element back where it was, or not at all when it did not move", () => {
    expect(flipOffset({ left: 40, top: 300 }, { left: 10, top: 120 })).toEqual({ dx: 30, dy: 180 });
    expect(flipOffset({ left: 10.2, top: 120.3 }, { left: 10, top: 120 })).toBeNull();
  });
});
