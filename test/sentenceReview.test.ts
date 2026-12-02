import { beforeEach, describe, expect, it } from "vitest";
import { INTRODUCE_YOURSELF } from "@/data/situations/introduce-yourself";
import { completeStep, getPatternState, STEPS } from "@/services/patterns/progress";
import { scheduleMiss, dueLines } from "@/services/talk/review";
import { dueSentenceCount, loadDueSentenceReviews, recordSentenceReviewResult } from "@/services/sentenceReview";
import { setLearningTrack } from "@/services/learnerProfile";

const mem = new Map<string, string>();

beforeEach(() => {
  mem.clear();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
    clear: () => mem.clear(),
    key: () => null,
    length: 0,
  } as Storage;
  (globalThis as unknown as { window: unknown }).window = { dispatchEvent: () => true };
});

describe("unified sentence SRS (B2)", () => {
  it("combines missed conversation lines and due mastered patterns without creating a second schedule", () => {
    setLearningTrack("fast");
    const day0 = new Date(2026, 11, 1, 9);
    const day2 = new Date(2026, 11, 3, 9);

    // Master pattern up to STEPS (due in +2 days = day2)
    for (let s = 1; s <= STEPS; s++) completeStep("a1.my-name-is", s, day0);
    // Miss conversation line on day2 (due immediately on day2)
    const lineId = INTRODUCE_YOURSELF.lines[0].id;
    scheduleMiss(lineId, day2);

    expect(dueSentenceCount(day2)).toBe(2);
    const items = loadDueSentenceReviews(day2, 8);
    expect(items).toHaveLength(2);
    expect(items.map((x) => x.kind).sort()).toEqual(["pattern", "talk"]);
    expect(items.map((x) => x.promptMode)).toEqual(["listen_repeat", "vi_to_en"]);

    // Answering delegates back to existing talk & pattern schedules (no second sentence schedule key created)
    for (const item of items) {
      recordSentenceReviewResult(item, true, { unaided: true, now: day2 });
    }
    expect(dueSentenceCount(day2)).toBe(0);
    expect(dueLines(day2)).toEqual([]);
    expect(getPatternState("a1.my-name-is").box).toBe(1);
    const scheduleKeys = [...mem.keys()].filter((k) => k.includes("talk_review") || k.includes("patterns") || k.includes("sentence"));
    expect(scheduleKeys.sort()).toEqual(["myenglish_patterns_v1", "myenglish_talk_review_v1"]);
  });

  it("keeps the full track's review as it was: the missed conversation lines only", () => {
    const day0 = new Date(2026, 11, 1, 9);
    const day2 = new Date(2026, 11, 3, 9);
    for (let s = 1; s <= STEPS; s++) completeStep("a1.my-name-is", s, day0);
    scheduleMiss(INTRODUCE_YOURSELF.lines[0].id, day2);

    // No track chosen: the full track
    expect(dueSentenceCount(day2)).toBe(1);
    expect(loadDueSentenceReviews(day2, 8).map((x) => x.kind)).toEqual(["talk"]);
    setLearningTrack("full");
    expect(dueSentenceCount(day2)).toBe(1);
    // The fast track mixes the due mastered patterns in
    setLearningTrack("fast");
    expect(dueSentenceCount(day2)).toBe(2);
    expect(dueSentenceCount(day2, { patterns: false })).toBe(1);
  });
});
