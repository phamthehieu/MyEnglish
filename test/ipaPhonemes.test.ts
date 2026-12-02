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
  FAST_TRACK_SOUND_PRIORITY,
  matchedStageWordsForLesson,
  VIETNAMESE_SOUND_PRIORITY,
  type PronunciationProgress,
} from "@/services/pronunciation";
import { FAST_TRACK_EXTRA_LESSONS, PRONUNCIATION_LESSONS } from "@/data/pronunciation";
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

  it("orders fast-track pronunciation by intelligibility: endings -> stress -> clusters -> vowels -> linking -> pairs -> /θ,ð/ last (A7)", () => {
    const pool = [...PRONUNCIATION_LESSONS, ...FAST_TRACK_EXTRA_LESSONS, ...PHONEME_LESSONS];
    const progress: PronunciationProgress = {};
    const order: string[] = [];
    const expectedOrder = [
      "pron-final-sounds",
      "pron-s-endings",
      "pron-ed-endings",
      "pron-ph-23",
      "pron-ph-24",
      "pron-ph-27",
      "pron-ph-33",
      "pron-ph-34",
      "pron-word-stress",
      "pron-ph-6",
      "pron-consonant-clusters",
      "pron-long-short-vowels",
    ];
    for (let i = 0; i < expectedOrder.length; i++) {
      const pick = pickDailyBeginnerSound(pool, progress, { "pron-ph-31": ["think"], "pron-ph-32": ["this"] }, new Date(2026, 11, 2 + i), {
        track: "fast",
        stageWords: ["student", "work", "name", "from"],
      });
      expect(pick?.id).toBe(expectedOrder[i]);
      if (pick) {
        order.push(pick.id);
        progress[pick.id] = { best: 5, total: 5, attempts: 1, passedAt: "2026-12-02T00:00:00.000Z" };
      }
    }
    expect(order).toEqual(expectedOrder);
    // /θ/ and /ð/ are pushed to the very end of the fast-track priority list
    const idxEndings = FAST_TRACK_SOUND_PRIORITY.indexOf("pron-final-sounds");
    const idxStress = FAST_TRACK_SOUND_PRIORITY.indexOf("pron-word-stress");
    const idxClusters = FAST_TRACK_SOUND_PRIORITY.indexOf("pron-consonant-clusters");
    const idxVowels = FAST_TRACK_SOUND_PRIORITY.indexOf("pron-long-short-vowels");
    const idxLinking = FAST_TRACK_SOUND_PRIORITY.indexOf("pron-linking");
    // Every id of the priority list is a real lesson, and the /l/–/r/ pair is really /l/ (pron-ph-41) and /r/ (pron-ph-42)
    const poolIds = new Set(pool.map((l) => l.id));
    expect(FAST_TRACK_SOUND_PRIORITY.filter((id) => !poolIds.has(id))).toEqual([]);
    expect(PHONEME_LESSONS.find((l) => l.id === "pron-ph-41")?.title).toContain("/l/");
    expect(PHONEME_LESSONS.find((l) => l.id === "pron-ph-42")?.title).toContain("/r/");
    const idxPairs = FAST_TRACK_SOUND_PRIORITY.indexOf("pron-ph-41");
    const idxTh = FAST_TRACK_SOUND_PRIORITY.indexOf("pron-th");
    expect(idxEndings).toBeLessThan(idxStress);
    expect(idxStress).toBeLessThan(idxClusters);
    expect(idxClusters).toBeLessThan(idxVowels);
    expect(idxVowels).toBeLessThan(idxLinking);
    expect(idxLinking).toBeLessThan(idxPairs);
    expect(idxPairs).toBeLessThan(idxTh);

    // /θ/ and /ð/ come after every other lesson, including ones not on the priority list
    const allButTh: PronunciationProgress = Object.fromEntries(
      pool
        .filter((l) => !["pron-th", "pron-ph-31", "pron-ph-32"].includes(l.id))
        .slice(0, -1)
        .map((l) => [l.id, { best: 5, total: 5, attempts: 1, passedAt: "2026-12-02T00:00:00.000Z" }])
    );
    const lastNonTh = pool.filter((l) => !["pron-th", "pron-ph-31", "pron-ph-32"].includes(l.id)).at(-1)!;
    const beforeTh = pickDailyBeginnerSound(pool, allButTh, {}, new Date(2027, 0, 20), { track: "fast" });
    expect(beforeTh?.id).toBe(lastNonTh.id);

    const clusterLesson = FAST_TRACK_EXTRA_LESSONS[0];
    expect(matchedStageWordsForLesson(clusterLesson, ["student", "from", "hello"])).toEqual(["student", "from"]);
  });

  it("returns null when all 44 phoneme lessons are passed", () => {
    const allPassed: PronunciationProgress = Object.fromEntries(
      PHONEME_LESSONS.map((l) => [l.id, { best: 5, total: 5, attempts: 1 }])
    );
    expect(pickDailyBeginnerSound(PHONEME_LESSONS, allPassed, {})).toBeNull();
  });
});
