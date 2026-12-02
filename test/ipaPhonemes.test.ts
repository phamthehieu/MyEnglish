import { describe, it, expect, beforeEach } from "vitest";
import {
  phonemeLessonIdForSymbol,
  tokenizeIpa,
  recordMetPhonemesFromIpa,
  getMetWordsForPhoneme,
  getAllMetPhonemeWords,
  MET_PHONEME_WORDS_KEY,
} from "@/services/ipaPhonemes";
import {
  pickDailyBeginnerSound,
  DAILY_SOUND_KEY,
  VIETNAMESE_SOUND_PRIORITY,
  type PronunciationProgress,
} from "@/services/pronunciation";
import { PHONEME_LESSONS } from "@/data/phonemes";

beforeEach(() => {
  localStorage.clear();
});

describe("IPA tokenizer & phoneme mapping (#36)", () => {
  it("greedily matches multi-char phonemes and strips tie bars while preserving delimiters", () => {
    const tokens = tokenizeIpa("/t͡ʃiːz/");
    const clickable = tokens.filter((t) => t.lessonId !== null);
    expect(clickable.map((t) => t.canonicalSym)).toEqual(["tʃ", "iː", "z"]);
    expect(tokens[0]).toMatchObject({ text: "/", canonicalSym: null, lessonId: null });
    expect(tokens[tokens.length - 1]).toMatchObject({ text: "/", canonicalSym: null, lessonId: null });
    expect(clickable[0].lessonId).toBe(phonemeLessonIdForSymbol("tʃ"));
    expect(clickable[1].lessonId).toBe(phonemeLessonIdForSymbol("iː"));
  });

  it("maps US & dictionary IPA aliases cleanly onto the 44 canonical lessons", () => {
    const tokens = tokenizeIpa("/ˈɡoʊt ˈbɝːd ˈfɑːðɚ/");
    const syms = tokens.filter((t) => t.canonicalSym).map((t) => t.canonicalSym);
    expect(syms).toContain("ɡ");
    expect(syms).toContain("əʊ");
    expect(syms).toContain("ɜː");
    expect(syms).toContain("ɑː");
    expect(syms).toContain("ð");
    expect(syms).toContain("ə");
    expect(phonemeLessonIdForSymbol("oʊ")).toBe(phonemeLessonIdForSymbol("əʊ"));
    expect(phonemeLessonIdForSymbol("g")).toBe(phonemeLessonIdForSymbol("ɡ"));
    expect(phonemeLessonIdForSymbol("ɹ")).toBe(phonemeLessonIdForSymbol("r"));
  });

  it("flags ending coda consonants (/s, z, t, d, k, p/) as Vietnamese pitfalls without flagging onsets", () => {
    const cat = tokenizeIpa("/kæt/").filter((t) => t.canonicalSym);
    expect(cat.find((t) => t.canonicalSym === "k")?.isPitfall).toBe(false);
    expect(cat.find((t) => t.canonicalSym === "æ")?.isPitfall).toBe(true);
    expect(cat.find((t) => t.canonicalSym === "t")?.isPitfall).toBe(true);

    const tea = tokenizeIpa("/tiː/").filter((t) => t.canonicalSym);
    expect(tea[0]).toMatchObject({ canonicalSym: "t", isPitfall: false });
  });

  it("records met phoneme words once (case-insensitive) and returns matched lesson ids", () => {
    const ids = recordMetPhonemesFromIpa("/θɪŋk/", "Think");
    const thetaId = phonemeLessonIdForSymbol("θ")!;
    expect(ids).toContain(thetaId);
    expect(getMetWordsForPhoneme(thetaId)).toEqual(["Think"]);

    recordMetPhonemesFromIpa("/θɪŋk/", "think");
    expect(getMetWordsForPhoneme(thetaId)).toEqual(["Think"]);

    recordMetPhonemesFromIpa("/θæŋk/", "thank");
    expect(getAllMetPhonemeWords()[thetaId]).toEqual(["thank", "Think"]);
    expect(localStorage.getItem(MET_PHONEME_WORDS_KEY)).toBeTruthy();
  });
});

describe("A0-A2 daily beginner sound selector (#37)", () => {
  it("prioritizes unpassed sounds present in the learner's met words over unmet sounds", () => {
    const schwaId = phonemeLessonIdForSymbol("ə")!;
    const vId = phonemeLessonIdForSymbol("v")!;
    const picked = pickDailyBeginnerSound(
      PHONEME_LESSONS,
      {},
      { [vId]: ["very", "visit"], [schwaId]: ["about"] },
      new Date(2026, 11, 2, 9, 0)
    );
    // /v/ ranks in VIETNAMESE_SOUND_PRIORITY while /ə/ does not, so /v/ wins among met sounds
    expect(picked?.id).toBe(vId);
  });

  it("breaks ties among met sounds using VIETNAMESE_SOUND_PRIORITY", () => {
    const thetaId = VIETNAMESE_SOUND_PRIORITY[0]; // /θ/
    const vId = phonemeLessonIdForSymbol("v")!;
    const picked = pickDailyBeginnerSound(
      PHONEME_LESSONS,
      {},
      { [vId]: ["very"], [thetaId]: ["think"] },
      new Date(2026, 11, 2, 9, 0)
    );
    expect(picked?.id).toBe(thetaId);
  });

  it("pins 1 sound for the local day, skips passed sounds, and rotates on the next day", () => {
    const thetaId = VIETNAMESE_SOUND_PRIORITY[0];
    const ethId = VIETNAMESE_SOUND_PRIORITY[1];
    const day1 = new Date(2026, 11, 2, 10, 0);
    const day2 = new Date(2026, 11, 3, 10, 0);

    const first = pickDailyBeginnerSound(PHONEME_LESSONS, {}, { [ethId]: ["this"] }, day1);
    expect(first?.id).toBe(ethId);

    // Same local day keeps the pin even if /θ/ is encountered later that day
    const sameDay = pickDailyBeginnerSound(
      PHONEME_LESSONS,
      {},
      { [ethId]: ["this"], [thetaId]: ["think"] },
      day1
    );
    expect(sameDay?.id).toBe(ethId);

    // Passing the pinned sound unlocks a fresh recommendation immediately
    const progress: PronunciationProgress = {
      [ethId]: { best: 5, total: 5, attempts: 1, passedAt: day1.toISOString() },
    };
    const afterPass = pickDailyBeginnerSound(
      PHONEME_LESSONS,
      progress,
      { [ethId]: ["this"], [thetaId]: ["think"] },
      day1
    );
    expect(afterPass?.id).toBe(thetaId);

    // Next local day rotates cleanly
    localStorage.setItem(DAILY_SOUND_KEY, JSON.stringify({ day: "2026-12-02", lessonId: "pron-ph-1" }));
    const nextDay = pickDailyBeginnerSound(PHONEME_LESSONS, progress, { [thetaId]: ["think"] }, day2);
    expect(nextDay?.id).toBe(thetaId);
  });

  it("returns null when all 44 phoneme lessons are passed", () => {
    const allPassed: PronunciationProgress = Object.fromEntries(
      PHONEME_LESSONS.map((l) => [l.id, { best: 5, total: 5, attempts: 1 }])
    );
    expect(pickDailyBeginnerSound(PHONEME_LESSONS, allPassed, {})).toBeNull();
  });
});
