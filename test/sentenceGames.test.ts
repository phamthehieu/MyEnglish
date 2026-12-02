import { describe, expect, it } from "vitest";
import { PATTERNS } from "@/data/patterns";
import { allSituations } from "@/data/situations";
import { buildAskAnswerGame, buildOrderDialogueGame, buildSpeedSpeakGame } from "@/services/sentenceGames";
import { fillPattern, type Pattern } from "@/types/pattern";

const fillPatternEn = (p: Pattern, slot: Pattern["slots"][number]) => fillPattern(p, slot).en;

describe("sentence mini-games (C4)", () => {
  it("builds Hỏi – đáp questions from pattern asks with 3 distinct options", () => {
    const items = buildAskAnswerGame(PATTERNS.filter((p) => p.level === "A1"), 5);
    expect(items.length).toBe(5);
    for (const item of items) {
      expect(item.askEn.length).toBeGreaterThan(0);
      expect(item.options).toHaveLength(3);
      expect(item.options.filter((o) => o.correct)).toHaveLength(1);
    }
  });

  it("never offers a wrong option that also answers the question (same pattern, same question or same topic)", () => {
    const a1 = PATTERNS.filter((p) => p.level === "A1");
    const byEn = new Map(a1.flatMap((p) => p.slots.map((s) => [fillPatternEn(p, s), p] as const)));
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let round = 0; round < 300; round++) {
      for (const item of buildAskAnswerGame(a1, 5, random)) {
        const asked = new Set(item.pattern.asks.map((a) => a.en.toLowerCase()));
        for (const opt of item.options.filter((o) => !o.correct)) {
          const from = byEn.get(opt.en);
          expect(from).toBeDefined();
          expect(from!.id).not.toBe(item.pattern.id);
          expect(from!.topic).not.toBe(item.pattern.topic);
          expect(from!.asks.some((a) => asked.has(a.en.toLowerCase()))).toBe(false);
        }
      }
    }
  });

  it("builds Xếp hội thoại rounds in shuffled non-trivial order", () => {
    const round = buildOrderDialogueGame(allSituations(), "A1");
    expect(round).not.toBeNull();
    expect(round!.stepsInOrder.length).toBeGreaterThanOrEqual(3);
    expect(round!.shuffledSteps).toHaveLength(round!.stepsInOrder.length);
    expect(round!.stepsInOrder.map((s) => s.order)).toEqual(round!.stepsInOrder.map((_, i) => i));
  });

  it("keeps Nói nhanh prompts at the learner's level", () => {
    const a1 = PATTERNS.filter((p) => p.level === "A1");
    const a1Lines = new Set(allSituations().filter((s) => s.cefr === "A1").flatMap((s) => s.lines.map((l) => l.id)));
    for (let i = 0; i < 50; i++) {
      for (const item of buildSpeedSpeakGame(a1, allSituations(), 5, Math.random, "A1")) {
        if (item.id.startsWith("sit:")) expect(a1Lines.has(item.line.id)).toBe(true);
        else expect(item.situation.cefr).toBe("A1");
      }
    }
  });

  it("builds Nói nhanh timed prompts from existing patterns and situations", () => {
    const items = buildSpeedSpeakGame(PATTERNS.filter((p) => p.level === "A1"), allSituations(), 5);
    expect(items).toHaveLength(5);
    for (const item of items) {
      expect(item.vi.length).toBeGreaterThan(0);
      expect(item.en.length).toBeGreaterThan(0);
    }
  });
});
