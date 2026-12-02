import { beforeEach, describe, expect, it, vi } from "vitest";
import { PATTERNS } from "@/data/patterns";
import { INTRODUCE_YOURSELF } from "@/data/situations/introduce-yourself";
import { buildStages, fastTrackProgress } from "./stages";
import type { Stage } from "./stages";
import { getRoadmap, markDone } from "./state";

// The word bank lives in the app's database: the test gives its own
vi.mock("@/services/vocabFeed", () => ({ pullWordFromDeck: vi.fn() }));
import {
  addStageWords,
  buildCompactDayOneSituation,
  DAY_ONE_CANDO_STATEMENT,
  DAY_ONE_PATTERN_IDS,
  getCurrentAndNextStageWordContexts,
  markDayOneQuickWinDone,
  shouldRunFastDayOne,
} from "./words";
import { summarizeSpeakingProgress } from "@/services/speakingProgress";
import { getPattern } from "@/data/patterns";
import { getPatternState } from "@/services/patterns/progress";
import { applySession, buildCompactDayOneTasks } from "@/services/patterns/session";
import { getLocalMetrics } from "@/services/localMetrics";
import { recordRun } from "@/services/talk/progress";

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

const stage = { id: "food", words: ["coffee", "tea", "xyzzy", "water", "bread"] } as unknown as Stage;

describe("adding the words of a stage", () => {
  it("adds the words the deck has, skips the others, and does it once", async () => {
    const pulled: string[] = [];
    const pull = async (word: string) => {
      pulled.push(word);
      return { status: word === "xyzzy" ? "not_in_deck" : word === "tea" ? "studied" : "added", word };
    };
    expect(await addStageWords(stage, { pull })).toBe(3);
    expect(getRoadmap().wordsAdded).toEqual(["food"]);
    expect(await addStageWords(stage, { pull })).toBe(0);
    expect(pulled).toHaveLength(5);
  });

  it("stops at the maximum", async () => {
    const pull = async (word: string) => ({ status: "added", word });
    expect(await addStageWords(stage, { pull, max: 2 })).toBe(2);
  });

  it("does not throw, and does not mark the stage, when the bank fails", async () => {
    const pull = async () => {
      throw new Error("no database");
    };
    expect(await addStageWords(stage, { pull })).toBe(0);
    expect(getRoadmap().wordsAdded).toEqual([]);
  });

  it("passes stage sentence context, Vietnamese translation, and origin metadata (#35)", async () => {
    const calls: Array<{ word: string; context?: string | null; opts?: unknown }> = [];
    const richStage = {
      id: "food-drink-ordering",
      words: ["coffee"],
      wordContexts: [{ word: "coffee", en: "Can I have a coffee, please?", vi: "Cho tôi một ly cà phê nhé?" }],
    } as unknown as Stage;
    await addStageWords(richStage, {
      pull: async (word, context, opts) => {
        calls.push({ word, context, opts });
        return { status: "added", word };
      },
    });
    expect(calls).toEqual([
      {
        word: "coffee",
        context: "Can I have a coffee, please?",
        opts: { sentenceVn: "Cho tôi một ly cà phê nhé?", origin: "stage", stageId: "food-drink-ordering" },
      },
    ]);
  });

  it("collects current and next stage wordContexts and formats Tuần x/12 · y/24 progress (A4)", () => {
    const stages = buildStages(PATTERNS.filter((p) => p.level === "A1"), "all");
    markDone(stages[0].id);
    const contexts = getCurrentAndNextStageWordContexts(stages, getRoadmap());
    const fromCur = new Set((stages[1].wordContexts ?? []).map((w) => w.word.toLowerCase()));
    expect(contexts.length).toBeGreaterThan(0);
    expect(contexts.every((c) => c.stageId === stages[1].id || c.stageId === stages[2].id)).toBe(true);
    expect(contexts.some((c) => fromCur.has(c.word.toLowerCase()))).toBe(true);
    expect(fastTrackProgress(0).label).toBe("Tuần 1/12 · 0/24 tình huống");
    expect(fastTrackProgress(6, 3).label).toBe("Tuần 3/12 · 6/24 tình huống");
  });

  it("counts a conversation as spoken only when it was answered aloud (D3)", () => {
    const day = new Date(2026, 11, 2, 10);
    recordRun("introduce-yourself", day, { score: 1, spoken: false });
    expect(getLocalMetrics().firstVoiceDialogueDay).toBeNull();
    expect(getLocalMetrics().speakingMinutesByDay["2026-12-02"]).toBeUndefined();
    recordRun("introduce-yourself", day, { score: 1, spoken: true });
    expect(getLocalMetrics().firstVoiceDialogueDay).toBe("2026-12-02");
  });

  it("provides Day-1 quick win (3 patterns + trimmed introduce-yourself + CanSpeak entry) (A5)", () => {
    expect(shouldRunFastDayOne("greetings-introductions", "fast", 0)).toBe(true);
    expect(shouldRunFastDayOne("greetings-introductions", "full", 0)).toBe(false);
    expect(DAY_ONE_PATTERN_IDS).toEqual(["a1.my-name-is", "a1.im-from", "a1.i-work-as"]);
    const compact = buildCompactDayOneSituation(INTRODUCE_YOURSELF);
    expect(compact.dialogue.map((n) => n.id)).toEqual(["n1", "n2", "n3"]);
    expect(compact.dialogue[compact.dialogue.length - 1].replies.every((r) => r.next === null)).toBe(true);

    // A passed Day-1 sitting teaches steps 1 and 2 together: both are recorded, so day 2 goes on from step 3
    const pattern = getPattern(DAY_ONE_PATTERN_IDS[0])!;
    const tasks = buildCompactDayOneTasks(pattern);
    const results = tasks.map((t) => ({ patternId: pattern.id, kind: t.kind, ok: true }));
    expect(applySession("ladder", pattern, 2, tasks, results, 1)).toBe(true);
    expect(getPatternState(pattern.id).step).toBe(2);
    // Without `fromStep` a step-2 sitting on a fresh pattern records nothing (the ladder only moves one step)
    const other = getPattern(DAY_ONE_PATTERN_IDS[1])!;
    applySession("ladder", other, 2, buildCompactDayOneTasks(other), results.map((r) => ({ ...r, patternId: other.id })));
    expect(getPatternState(other.id).step).toBe(0);

    markDayOneQuickWinDone();
    // The win itself does not claim a spoken conversation: only a run answered aloud does
    expect(getLocalMetrics().firstVoiceDialogueDay).toBeNull();
    expect(shouldRunFastDayOne("greetings-introductions", "fast", 0)).toBe(false);
    expect(summarizeSpeakingProgress({ micAvailable: false }).canDo.some((c) => c.statement === DAY_ONE_CANDO_STATEMENT)).toBe(true);
  });
});
