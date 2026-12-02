import { beforeEach, describe, expect, it } from "vitest";
import { allSituations } from "@/data/situations";
import { PATTERNS } from "@/data/patterns";
import { PHONEME_LESSONS } from "@/data/phonemes";
import { completeStep, STEPS } from "@/services/patterns/progress";
import { markDone, setGoal } from "@/services/roadmap/state";
import { buildStages } from "@/services/roadmap/stages";
import { recordLineBuilt, recordLineTry, recordRun } from "@/services/talk/progress";
import { recordMasteryAnswers } from "@/services/pronunciationMastery";
import { formatCanDoStatement, summarizeSpeakingProgress } from "@/services/speakingProgress";

beforeEach(() => {
  localStorage.clear();
});

describe("speaking progress / 'Có thể nói' summary (#42)", () => {
  it("normalizes Vietnamese can-do statements cleanly", () => {
    expect(formatCanDoStatement("Gọi món ở quán cà phê.")).toBe("Tôi có thể gọi món ở quán cà phê");
    expect(formatCanDoStatement("Tôi có thể hỏi đường.")).toBe("Tôi có thể hỏi đường");
    expect(formatCanDoStatement("")).toBe("");
  });

  it("counts fluent situations via voice when mic is available, and via completed built/run flow on desktop", () => {
    const sit = allSituations()[0];
    for (const line of sit.lines) {
      recordLineBuilt(line.id);
    }
    recordRun(sit.id, new Date(), { score: 0.9, stars: 3 });

    // Without spoken lines, mic-enabled treats voice-unspoken as not yet fluent,
    // whereas desktop fallback (!micAvailable) recognizes completed tile/typing conversations.
    const desktopSummary = summarizeSpeakingProgress({ micAvailable: false });
    expect(desktopSummary.micAvailable).toBe(false);
    expect(desktopSummary.situationsFluent).toBe(1);
    expect(desktopSummary.canDo.some((c) => c.id === `sit:${sit.id}` && c.cefr === sit.cefr)).toBe(true);

    const mobileBeforeSpeak = summarizeSpeakingProgress({ micAvailable: true });
    expect(mobileBeforeSpeak.situationsFluent).toBe(0);

    for (const line of sit.lines) {
      recordLineTry(line.id, true);
    }
    const mobileAfterSpeak = summarizeSpeakingProgress({ micAvailable: true });
    expect(mobileAfterSpeak.situationsFluent).toBe(1);
  });

  it("aggregates mastered patterns, finished roadmap stages, and mastered phoneme counts", () => {
    const firstPattern = PATTERNS[0];
    for (let s = 1; s <= STEPS; s++) completeStep(firstPattern.id, s);

    setGoal("all");
    const firstStage = buildStages(PATTERNS, "all")[0];
    markDone(firstStage.id);

    // Master one phoneme across >= 3 separate days and >= 80% of its example words
    const ph = PHONEME_LESSONS[0];
    const words = ph.examples.map((e) => e.text);
    for (const dayOffset of [0, 1, 2]) {
      recordMasteryAnswers([ph.id], 4, 4, words, new Date(2026, 11, 1 + dayOffset, 9, 0));
    }

    const summary = summarizeSpeakingProgress({ micAvailable: false });
    expect(summary.patternsMastered).toBe(1);
    expect(summary.patternsTotal).toBe(PATTERNS.length);
    expect(summary.soundsMastered).toBe(1);
    expect(summary.soundsTotal).toBe(PHONEME_LESSONS.length);
    expect(summary.canDo.some((c) => c.id === `stage:${firstStage.id}` && c.statement.startsWith("Tôi có thể "))).toBe(true);
  });
});
