import { beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import SHADOWING_INDEX from "@/data/shadowing/index.json";
import { bareWord, countWords, gradeBlanks, gradeDictation, pickBlanks } from "@/services/shadowingPractice";
import {
  describeShadowingProgress,
  getAllShadowingProgress,
  getShadowingLessonProgress,
  pickNextShadowingLesson,
  recordShadowingPosition,
  recordShadowingSegmentDone,
  SHADOWING_PROGRESS_KEY,
} from "@/services/shadowingProgress";
import { isSyncedKvKey, parseSplitRowKey, splitEntries, splitRowKey } from "@/services/sync/keys";

describe("dictation", () => {
  const target = "Pressure, releasing a flood of decomposing corpses.";

  it("accepts the sentence typed without capitals or punctuation", () => {
    expect(gradeDictation(target, "pressure releasing a flood of decomposing corpses").correct).toBe(true);
  });

  it("is not correct with a wrong, a missing or an extra word, and says which", () => {
    const wrong = gradeDictation(target, "pressure releasing a flute of decomposing corpses");
    expect(wrong.correct).toBe(false);
    expect(wrong.check.words.find((w) => w.status === "wrong")).toMatchObject({ text: "flood", heard: "flute" });

    const missing = gradeDictation(target, "pressure releasing a flood of corpses");
    expect(missing.correct).toBe(false);
    expect(missing.check.words.filter((w) => w.status === "missing").map((w) => w.text)).toEqual(["decomposing"]);

    expect(gradeDictation(target, "pressure releasing a big flood of decomposing corpses").correct).toBe(false);
  });

  it("does not hold a figure against the learner", () => {
    expect(gradeDictation("It's 1780 in Paris", "it's 1780 in paris").correct).toBe(true);
  });

  it("nothing typed is never correct", () => {
    expect(gradeDictation(target, "   ").correct).toBe(false);
  });

  it("counts the words typed", () => {
    expect(countWords("  a flood,  of corpses ")).toBe(4);
    expect(countWords("")).toBe(0);
  });
});

describe("blanks", () => {
  const sentence = "releasing a flood of decomposing corpses, remains from the neighboring cemetery of the Innocents.".split(" ");

  it("takes 1 to 4 words, in order, and none of the small ones", () => {
    const blanks = pickBlanks(sentence, () => false);
    expect(blanks.length).toBeGreaterThanOrEqual(1);
    expect(blanks.length).toBeLessThanOrEqual(4);
    expect([...blanks].sort((a, b) => a - b)).toEqual(blanks);
    for (const i of blanks) expect(bareWord(sentence[i]).length).toBeGreaterThanOrEqual(4);
  });

  it("blanks learned words and never blanks words the learner has not learned (#34)", () => {
    const blanks = pickBlanks(sentence, (w) => bareWord(w) === "flood");
    const picked = blanks.map((i) => bareWord(sentence[i]));
    expect(picked.length).toBeGreaterThanOrEqual(1);
    expect(picked).not.toContain("flood");
    expect(pickBlanks(sentence, () => true)).toEqual([]);
  });

  it("is the same every time for the same sentence", () => {
    expect(pickBlanks(sentence, () => false)).toEqual(pickBlanks(sentence, () => false));
  });

  it("leaves a sentence of small words without blanks", () => {
    expect(pickBlanks("it is so big".split(" "), () => false)).toEqual([]);
  });

  it("grades each blank on its own, ignoring case and spaces", () => {
    expect(gradeBlanks(["Flood ", "", "cemetery"], ["flood", "corpses", "cemetry"])).toEqual([true, false, false]);
  });
});

describe("shadowing index integrity (#20)", () => {
  it("contains only unique videos with matching lesson files and accurate hasVi/count metadata", () => {
    const entries = SHADOWING_INDEX as Array<{
      id: string;
      youtubeId: string;
      level: string;
      count: number;
      hasVi?: boolean;
    }>;
    const ids = new Set<string>();
    const yts = new Set<string>();
    const lessonsDir = path.resolve(process.cwd(), "src/data/shadowing/lessons");

    for (const e of entries) {
      expect(ids.has(e.id)).toBe(false);
      expect(yts.has(e.youtubeId)).toBe(false);
      ids.add(e.id);
      yts.add(e.youtubeId);

      const lessonPath = path.join(lessonsDir, `${e.id}.json`);
      expect(fs.existsSync(lessonPath)).toBe(true);
      const lesson = JSON.parse(fs.readFileSync(lessonPath, "utf8")) as {
        segments: Array<{ vi?: string }>;
      };
      expect(e.count).toBe(lesson.segments.length);
      expect(Boolean(e.hasVi)).toBe(lesson.segments.some((s) => Boolean(s.vi)));
    }
    expect(entries.length).toBe(fs.readdirSync(lessonsDir).filter((f) => f.endsWith(".json")).length);
  });
});

describe("shadowing per-lesson progress & sync (#27)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("saves segment position and dictation/cloze/shadow completions per lesson without duplicate indices", () => {
    recordShadowingPosition("vid-a", 4, 20, 1_000);
    recordShadowingSegmentDone("vid-a", "dictation", 2, 20, 2_000);
    recordShadowingSegmentDone("vid-a", "dictation", 2, 20, 2_100);
    recordShadowingSegmentDone("vid-a", "cloze", 5, 20, 3_000);
    recordShadowingSegmentDone("vid-a", "shadow", 2, 20, 4_000);

    const p = getShadowingLessonProgress("vid-a");
    expect(p).toMatchObject({
      lastIndex: 5,
      doneDictation: [2],
      doneCloze: [5],
      doneShadow: [2],
      totalSegments: 20,
      lastAt: 4_000,
    });
    expect(describeShadowingProgress(p!, 20)).toBe("Đã luyện 2/20 câu");
    expect(describeShadowingProgress({ lastAt: 1, lastIndex: 3, doneDictation: [], doneCloze: [] }, 10)).toBe(
      "Đang xem câu 4"
    );
  });

  it("picks the most recent unfinished lesson first, else prefers short unstarted hasVi lessons", () => {
    const sample = [
      { id: "v1", level: "A1", duration: 600, count: 10 },
      { id: "v2", level: "A1", duration: 300, count: 10, hasVi: true },
      { id: "v3", level: "A1", duration: 400, count: 5 },
    ];
    expect(pickNextShadowingLesson(sample, {}, "A1")).toMatchObject({ entry: { id: "v2" }, inProgress: false });

    recordShadowingPosition("v3", 2, 5, 5_000);
    expect(pickNextShadowingLesson(sample, getAllShadowingProgress(), "A1")).toMatchObject({
      entry: { id: "v3" },
      inProgress: true,
    });
  });

  it("splits and parses per-lesson progress cleanly via SPLIT_KV", () => {
    recordShadowingSegmentDone("vid-sync", "dictation", 1, 10, 9_000);
    const raw = localStorage.getItem(SHADOWING_PROGRESS_KEY);
    const rows = splitEntries(SHADOWING_PROGRESS_KEY, raw);
    const expectedKey = splitRowKey(SHADOWING_PROGRESS_KEY, null, "vid-sync");
    expect(rows.has(expectedKey)).toBe(true);
    expect(isSyncedKvKey(expectedKey)).toBe(true);
    expect(parseSplitRowKey(expectedKey)).toEqual({ key: SHADOWING_PROGRESS_KEY, map: null, entry: "vid-sync" });
  });
});
