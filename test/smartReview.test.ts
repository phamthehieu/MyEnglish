import { describe, it, expect } from "vitest";
import { Rating } from "ts-fsrs";
import {
  deriveRating,
  matchTypedAnswer,
  buildReviewSession,
  smartSortReviewQueue,
  escapeRegExp,
  maskWordInSentence,
  wordForms,
  formInSentence,
  normalizeTypedText,
  prepareContextMatch,
  prepareMeaningMatch,
  batchMeaningMatchGroup,
  contractionVariants,
  fillPromptBlanks,
  isGrammarAnswerCorrect,
  prepareSentenceBuilder,
  isWordKnown,
  getStudiedWords,
  getUnmasteredWords,
  MAX_UNMASTERED_WORDS,
  KNOWN_WORD_MIN_STABILITY,
} from "@/services/smartReview";
import { saveStudyLimits } from "@/services/srs";
import { makeWord, reviewSrs, freshServices } from "./helpers";

describe("deriveRating", () => {
  const base = { responseTimeMs: 2000 };

  it("grades any wrong attempt as Again", () => {
    expect(deriveRating({ ...base, exerciseType: "multiple_choice", wrongAttempts: 1 })).toBe(Rating.Again);
    expect(deriveRating({ ...base, exerciseType: "spelling", wrongAttempts: 2 })).toBe(Rating.Again);
    // A synonym tried first does not soften a later wrong answer
    expect(
      deriveRating({ ...base, exerciseType: "spelling", wrongAttempts: 1, confusedWithSynonym: true })
    ).toBe(Rating.Again);
    expect(deriveRating({ ...base, exerciseType: "spelling", wrongAttempts: 0, confusedWithSynonym: true })).toBe(
      Rating.Hard
    );
  });

  it("caps recognition exercises at Good", () => {
    expect(deriveRating({ ...base, exerciseType: "multiple_choice", wrongAttempts: 0, srs: { state: 2 } })).toBe(
      Rating.Good
    );
  });

  it("grades hints and near misses as Hard", () => {
    expect(deriveRating({ ...base, exerciseType: "spelling", wrongAttempts: 0, usedHint: true })).toBe(Rating.Hard);
    expect(deriveRating({ ...base, exerciseType: "spelling", wrongAttempts: 0, nearMiss: true })).toBe(Rating.Hard);
  });

  it("never gives Easy automatically; slow correct answers stay Good", () => {
    expect(deriveRating({ ...base, exerciseType: "spelling", wrongAttempts: 0, srs: { state: 2 } })).toBe(Rating.Good);
    expect(deriveRating({ exerciseType: "spelling", wrongAttempts: 0, responseTimeMs: 25000 })).toBe(Rating.Good);
    expect(deriveRating({ exerciseType: "multiple_choice", wrongAttempts: 0, responseTimeMs: 60000 })).toBe(Rating.Good);
  });
});

describe("matchTypedAnswer", () => {
  it.each([
    ["latency", "latency", "exact"],
    ["  Latency ", "latency", "exact"],
    ["latancy", "latency", "near"],
    ["deploys", "deploy", "exact"],
    ["deployed", "deploy", "exact"],
    ["dependencies", "dependency", "exact"],
    ["wrote", "write", "exact"],
    ["children", "child", "exact"],
    ["deployd", "deploy", "near"],
    ["dependencys", "dependency", "near"],
    ["dep", "deploy", "wrong"],
    ["lat", "lot", "wrong"],
    ["", "deploy", "wrong"],
  ])("%s vs %s -> %s", (input, target, expected) => {
    expect(matchTypedAnswer(input, target)).toBe(expected);
  });
});

describe("matchTypedAnswer leniency", () => {
  it("treats contractions and curly quotes as the same plain word", () => {
    expect(matchTypedAnswer("do not", "don't")).toBe("exact");
    expect(matchTypedAnswer("don’t", "don't")).toBe("exact");
  });

  it("keeps symbols strict", () => {
    expect(matchTypedAnswer("c", "c++")).toBe("wrong");
  });

  it("never takes another real word for a typo", () => {
    expect(matchTypedAnswer("date", "data")).toBe("wrong");
    expect(matchTypedAnswer("effect", "affect", undefined, ["effect"])).toBe("wrong");
    expect(matchTypedAnswer("efect", "effect")).toBe("near");
    expect(matchTypedAnswer("card", "car")).toBe("wrong");
  });

  it("accepts the whole context sentence", () => {
    const sentence = "We deploy every Friday.";
    expect(matchTypedAnswer("we deploy every friday", "deploy", sentence)).toBe("exact");
    expect(matchTypedAnswer("we ship every friday", "deploy", sentence)).toBe("wrong");
  });
});

describe("fillPromptBlanks", () => {
  it("fills brackets, hinted blanks and several blanks in order", () => {
    expect(fillPromptBlanks("She [not work] on Sunday.", "doesn't work")).toBe("She doesn't work on Sunday.");
    expect(fillPromptBlanks("It usually _____ (take) five minutes.", "takes")).toBe("It usually takes five minutes.");
    expect(fillPromptBlanks("Send me _____ link to _____ docs.", "the / the")).toBe("Send me the link to the docs.");
    expect(fillPromptBlanks("Send me _____ link to _____ docs.", "the")).toBeNull();
    expect(fillPromptBlanks("Rewrite this sentence.", "x")).toBeNull();
  });
});

describe("isGrammarAnswerCorrect", () => {
  const ex = { type: "conjugation", promptEn: "She [not work] on Sunday.", correctAnswer: "doesn't work" };

  it.each([
    "doesn't work",
    "does not work",
    "she does not work on sunday",
    "She doesn’t work on Sunday.",
  ])("accepts %s", (input) => {
    expect(isGrammarAnswerCorrect(input, ex)).toBe(true);
  });

  it.each(["", "don't work", "she do not work on sunday", "she does not works on sunday"])("rejects %s", (input) => {
    expect(isGrammarAnswerCorrect(input, ex)).toBe(false);
  });

  it("reads 's and 'd both ways, but never confuses it's with its", () => {
    const knock = { type: "conjugation", promptEn: "Listen! Someone _____ (knock) on the door.", correctAnswer: "is knocking" };
    expect(isGrammarAnswerCorrect("Listen! Someone's knocking on the door.", knock)).toBe(true);
    expect(isGrammarAnswerCorrect("is knocking", knock)).toBe(true);
    const would = { type: "conjugation", promptEn: "I _____ (like) a coffee.", correctAnswer: "would like" };
    expect(isGrammarAnswerCorrect("I'd like a coffee", would)).toBe(true);
    const its = { type: "multiple_choice", promptEn: "The app lost _____ data.", correctAnswer: "its" };
    expect(isGrammarAnswerCorrect("it's", its)).toBe(false);
    expect(isGrammarAnswerCorrect("its", its)).toBe(true);
  });

  it("does not treat error-spotting tokens as blanks", () => {
    const spot = { type: "error_spotting", promptEn: "My team [lead] [don't] [approve] code.", correctAnswer: "don't", errorWord: "don't" };
    expect(isGrammarAnswerCorrect("don't", spot)).toBe(true);
    expect(isGrammarAnswerCorrect("My team don't don't don't code", spot)).toBe(false);
  });
});

describe("buildReviewSession", () => {
  it("puts due reviews first, limits new cards by the daily budget and spreads them out", async () => {
    await freshServices();
    saveStudyLimits({ newCardsPerDay: 10, maxSessionSize: 30 });
    const reviews = Array.from({ length: 6 }, (_, i) => makeWord(`r${i}`, { srs: reviewSrs(2, i + 2) }));
    const fresh = Array.from({ length: 15 }, (_, i) => makeWord(`n${i}`, { createdDaysAgo: i }));

    const session = buildReviewSession([...fresh, ...reviews], 4);
    const ids = session.map((w) => w.id);

    expect(ids.filter((id) => id.startsWith("n"))).toHaveLength(6); // 10 - 4 already introduced today
    expect(ids.filter((id) => id.startsWith("r"))).toHaveLength(6);
    expect(ids.indexOf("n14")).toBeGreaterThan(-1); // oldest new word is introduced first
    expect(ids[0].startsWith("r")).toBe(true);
  });

  it("caps the session size", async () => {
    await freshServices();
    saveStudyLimits({ newCardsPerDay: 50, maxSessionSize: 5 });
    const words = Array.from({ length: 20 }, (_, i) => makeWord(`r${i}`, { srs: reviewSrs(2, 3) }));
    expect(buildReviewSession(words, 0)).toHaveLength(5);
  });

  it("excludes words still waiting for AI analysis", async () => {
    await freshServices();
    const pending = makeWord("pending", { meaning_vn: "Đang phân tích nghĩa & cấu trúc ngữ pháp..." });
    const ready = makeWord("ready");
    expect(buildReviewSession([pending, ready], 0).map((w) => w.id)).toEqual(["ready"]);
  });
});

describe("smartSortReviewQueue", () => {
  it("orders the most forgotten word first", async () => {
    await freshServices();
    const fading = makeWord("fading", { srs: reviewSrs(2, 20) });
    const fresh = makeWord("fresh", { srs: reviewSrs(30, 1) });
    expect(smartSortReviewQueue([fresh, fading])[0].id).toBe("fading");
  });

  it("avoids three words in a row from the same topic when an alternative exists", async () => {
    await freshServices();
    const words = [
      ...["a1", "a2", "a3", "a4"].map((id) => makeWord(id, { topic: "A", srs: reviewSrs(2, 10) })),
      makeWord("b1", { topic: "B", srs: reviewSrs(30, 1) }),
    ];
    const topics = smartSortReviewQueue(words).map((w) => w.topic).join("");
    expect(topics).not.toContain("AAA");
  });
});

describe("text helpers", () => {
  it("escapes regex metacharacters", () => {
    expect(() => new RegExp(escapeRegExp("(re)try c++ .net"))).not.toThrow();
  });

  it("inflects by the spelling rules, without producing other words", () => {
    const forms = (w: string) => wordForms(w);
    expect(forms("car")).not.toContain("card");
    expect(forms("hop")).toEqual(expect.arrayContaining(["hopped", "hopping", "hops"]));
    expect(forms("hop")).not.toContain("hoped");
    expect(forms("hope")).toEqual(expect.arrayContaining(["hoped", "hoping", "hopes"]));
    expect(forms("us")).toEqual(["us"]);
    expect(forms("plan")).not.toContain("planes");
    expect(forms("fix")).toEqual(expect.arrayContaining(["fixes", "fixed", "fixing"]));
    expect(forms("dependency")).toContain("dependencies");
    expect(forms("commit")).toEqual(expect.arrayContaining(["committed", "committing"]));
    expect(forms("agree")).toContain("agreeing");
    expect(forms("write")).toEqual(expect.arrayContaining(["wrote", "written", "writes", "writing"]));
    expect(forms("write")).not.toContain("writed");
    expect(forms("be")).toEqual(expect.arrayContaining(["is", "was", "been"]));
    expect(forms("person")).toContain("people");
    expect(forms("follow up")).toEqual(expect.arrayContaining(["followed up", "follows up"]));
  });

  it("finds the form a sentence uses", () => {
    expect(formInSentence("We deployed it yesterday.", "deploy")).toBe("deployed");
    expect(formInSentence("She wrote the docs.", "write")).toBe("wrote");
    expect(formInSentence("Nothing here.", "deploy")).toBeNull();
    expect(maskWordInSentence("Run npm install to download all dependencies.", "dependency")).toBe(
      "Run npm install to download all ______."
    );
  });

  it("masks only the first occurrence, including inflections and special characters", () => {
    expect(maskWordInSentence("We deployed it and deployed again.", "deploy")).toBe("We ______ it and deployed again.");
    expect(maskWordInSentence("I write c++ code.", "c++")).toBe("I write ______ code.");
    expect(maskWordInSentence("Nothing here.", "deploy")).toBeNull();
  });

  it("normalizes contractions, quotes and spacing", () => {
    expect(normalizeTypedText("It  didn’t crash")).toBe(normalizeTypedText("it did not crash"));
  });

  it.each([
    ["doesn't", "does not"],
    ["does not", "doesn't"],
    ["He doesn't  like it", "he does not like it"],
    ["can't", "cannot"],
    ["won't", "will not"],
    ["They’re ready", "they are ready"],
    ["didn't crash", "did not crash."],
  ])("treats %s and %s as the same typed answer", (a, b) => {
    expect(normalizeTypedText(a)).toBe(normalizeTypedText(b));
  });

  it("lists equivalent contracted/full answer forms", () => {
    expect(contractionVariants("does not")).toEqual(["doesn't"]);
    expect(contractionVariants("didn't crash")).toEqual(["did not crash"]);
    expect(contractionVariants("Doesn't work")).toEqual(["Does not work"]);
    expect(contractionVariants("works")).toEqual([]);
    for (const v of contractionVariants("can't")) expect(normalizeTypedText(v)).toBe(normalizeTypedText("can't"));
  });

  it("builds context-match pairs without leaking the answer", async () => {
    await freshServices();
    const mk = (word: string, sentence: string, meaning: string) =>
      // Words already studied: words never introduced are left out of the pairs (M16)
      makeWord(word, { meaning_vn: meaning, srs: reviewSrs(5, 2), examples: [{ id: word, word_id: word, sentence_en: sentence, grammar_analysis: "" }] });
    const pairs = prepareContextMatch(mk("cache", "We cache the result.", "bộ nhớ đệm"), [
      mk("queue", "Jobs wait in a queue.", "hàng đợi"),
      mk("mutex", "Lock the mutex first.", "khóa"),
      mk("c++", "The engine is written in c++ today.", "ngôn ngữ"),
    ]);
    expect(pairs.length).toBeGreaterThanOrEqual(3);
    for (const p of pairs) {
      expect(p.maskedSentence).toContain("______");
      expect(p.maskedSentence.toLowerCase()).not.toContain(p.word.toLowerCase());
    }
  });
});

describe("new-card budget", () => {
  it("counts first reviews today but not practice-only answers", async () => {
    const { db, smart, srs } = await freshServices();
    const studied = await db.insertEnrichedWord({ word: "shard", meaning_vn: "phân mảnh", synonyms: [], antonyms: [], examples: [] });
    const practiced = await db.insertEnrichedWord({ word: "replica", meaning_vn: "bản sao", synonyms: [], antonyms: [], examples: [] });

    await srs.recordReview(studied, Rating.Good);
    const log = (wordId: string, isScheduled: boolean) =>
      smart.saveReviewLog({
        wordId,
        exerciseType: "flip",
        responseTimeMs: 1000,
        isCorrect: true,
        wrongAttempts: 0,
        rating: Rating.Good,
        xpEarned: 0,
        timestamp: new Date().toISOString(),
        isScheduled,
      });
    await log(studied, true);
    await log(practiced, false);

    expect(await smart.getNewCardsIntroducedToday()).toEqual({ recognition: 1, production: 0 });
  });
});

describe("prepareSentenceBuilder", () => {
  it("never slices sentences > 10 words and provides all tokens needed for full sentence", () => {
    const longSentence = "Developers should omit sensitive credentials from production log outputs to prevent security leaks.";
    const meaningVn = "Các lập trình viên nên lược bỏ thông tin xác thực nhạy cảm khỏi log môi trường production để ngăn chặn rò rỉ bảo mật.";
    const word = makeWord("omit", {
      meaning_vn: "lược bỏ",
      examples: [
        {
          id: "ex-1",
          word_id: "omit",
          sentence_en: longSentence,
          sentence_vn: meaningVn,
          grammar_analysis: "",
        },
      ],
    });

    const data = prepareSentenceBuilder(word);
    expect(data).not.toBeNull();
    if (!data) return;

    // Sentence must not be truncated
    expect(data.fullSentence).toBe(longSentence);
    expect(data.meaningVN).toBe(meaningVn);

    // Number of tokens must exactly match the number of words in the full sentence (13 words)
    const rawWords = longSentence.split(/\s+/).filter(Boolean);
    expect(data.tokens).toHaveLength(rawWords.length);

    // All original words must be present in tokens
    const tokenTexts = data.tokens.map((t) => t.text).sort();
    const expectedTexts = [...rawWords].sort();
    expect(tokenTexts).toEqual(expectedTexts);

    // Tokens must be reconstructed and normalized to match full sentence
    const reconstructed = rawWords.join(" ");
    expect(normalizeTypedText(reconstructed)).toBe(normalizeTypedText(data.fullSentence));
  });

  it("handles 18-word example sentences completely without dropping any words", () => {
    const sentence18 = "He decided to omit the painful details of the car accident when recounting the story to his parents.";
    const word = makeWord("omit", {
      examples: [
        {
          id: "ex-2",
          word_id: "omit",
          sentence_en: sentence18,
          sentence_vn: "Anh ấy quyết định không đề cập đến những chi tiết đau lòng...",
          grammar_analysis: "",
        },
      ],
    });

    const data = prepareSentenceBuilder(word);
    expect(data).not.toBeNull();
    expect(data?.tokens).toHaveLength(18);
    expect(data?.fullSentence).toBe(sentence18);
  });

  it("prefers concise examples if multiple examples are available", () => {
    const word = makeWord("release", {
      examples: [
        {
          id: "ex-long",
          word_id: "release",
          sentence_en: "The DevOps team configured the CI/CD pipeline to release the hotfix directly to production after automated checks pass.",
          sentence_vn: "Dài",
          grammar_analysis: "",
        },
        {
          id: "ex-short",
          word_id: "release",
          sentence_en: "We release updates weekly.",
          sentence_vn: "Chúng tôi phát hành cập nhật hàng tuần.",
          grammar_analysis: "",
        },
      ],
    });

    const data = prepareSentenceBuilder(word);
    expect(data).not.toBeNull();
    // Should prefer the concise 4-word sentence
    expect(data?.fullSentence).toBe("We release updates weekly.");
    expect(data?.tokens).toHaveLength(4);
  });

  it("returns null when sentence is too short (< 3 words) or has no examples", () => {
    expect(prepareSentenceBuilder(makeWord("test", { examples: [] }))).toBeNull();
    expect(
      prepareSentenceBuilder(
        makeWord("test", {
          examples: [{ id: "1", word_id: "test", sentence_en: "Hi there", grammar_analysis: "" }],
        })
      )
    ).toBeNull();
  });
});

describe("word mastery & unmastered limit helpers", () => {
  it("determines whether a word is known (stability or interval >= 7 days)", () => {
    const brandNew = makeWord("alpha", { srs: { reps: 0, state: 0, stability: 0, interval: 0 } });
    const learning = makeWord("beta", { srs: { reps: 2, state: 1, stability: 3, interval: 3 } });
    const earlyReview = makeWord("gamma", { srs: { reps: 3, state: 2, stability: 5, interval: 5 } });
    const knownFSRS = makeWord("delta", { srs: { reps: 4, state: 2, stability: 7.5, interval: 7 } });
    const knownInterval = makeWord("epsilon", { srs: { reps: 3, state: 2, stability: 4, interval: 8 } });

    expect(isWordKnown(brandNew)).toBe(false);
    expect(isWordKnown(learning)).toBe(false);
    expect(isWordKnown(earlyReview)).toBe(false);
    expect(isWordKnown(knownFSRS)).toBe(true);
    expect(isWordKnown(knownInterval)).toBe(true);
  });

  it("filters studied words and unmastered words correctly", () => {
    const unreadCatalog = makeWord("cat1", { catalog_id: "c1", srs: { reps: 0, state: 0, last_review: null } });
    const introCatalog = makeWord("cat2", { catalog_id: "c2", srs: { reps: 0, state: 0, last_review: new Date().toISOString() } });
    const userAdded = makeWord("user1", { catalog_id: null, srs: { reps: 0, state: 0, last_review: null } });
    const knownWord = makeWord("known1", { srs: { reps: 5, state: 2, stability: 12 } });

    const words = [unreadCatalog, introCatalog, userAdded, knownWord];
    const studied = getStudiedWords(words);
    expect(studied.map((w) => w.id)).toEqual(["cat2", "user1", "known1"]);

    const unmastered = getUnmasteredWords(words);
    expect(unmastered.map((w) => w.id)).toEqual(["cat2", "user1"]);
  });

  it("verifies MAX_UNMASTERED_WORDS constant is set to 20", () => {
    expect(MAX_UNMASTERED_WORDS).toBe(20);
    expect(KNOWN_WORD_MIN_STABILITY).toBe(7);
  });

  it("ignores legacy fake 'Let's look up the meaning of' dictionary sentences (#17)", async () => {
    const { isUsableExample, pickExample, selectExerciseType } = await import("@/services/smartReview");
    const fakeOnly = makeWord("quasar", {
      examples: [
        {
          id: "ex-fake",
          word_id: "quasar",
          sentence_en: 'Let\'s look up the meaning of "quasar".',
          grammar_analysis: "",
        },
      ],
      srs: { state: 2, reps: 5, stability: 10, interval: 10 },
    });
    expect(isUsableExample(fakeOnly.examples![0], "quasar")).toBe(false);
    expect(pickExample(fakeOnly)).toBeUndefined();
    expect(["listening", "multiple_choice", "letter_tiles"]).toContain(selectExerciseType(fakeOnly));
    expect(["cloze", "reverse_cloze", "context_match"]).not.toContain(
      selectExerciseType({ ...fakeOnly, direction: "production" })
    );
  });

  it("separates review-only, 5-word new batches, and reviews-first focus sessions (#33)", async () => {
    const { buildNewWordsSession, NEW_WORDS_BATCH_SIZE, isNewCard } = await import("@/services/smartReview");
    const reviews = Array.from({ length: 4 }, (_, i) =>
      makeWord(`rev_${i}`, { srs: { state: 2, reps: 4, stability: 5, next_review_date: new Date(Date.now() - 1000).toISOString() } })
    );
    const fresh = Array.from({ length: 8 }, (_, i) =>
      makeWord(`new_${i}`, {
        created_at: new Date(Date.now() + i * 1000).toISOString(),
        srs: { state: 0, reps: 0, next_review_date: new Date(Date.now() - 1000 + i).toISOString() },
      })
    );
    const revOnly = buildReviewSession([...reviews, ...fresh], 0, new Date(), { noNewCards: true });
    expect(revOnly.every((c) => !isNewCard(c))).toBe(true);
    expect(revOnly).toHaveLength(4);

    const newBatch = buildNewWordsSession([...reviews, ...fresh], 0, new Date());
    expect(NEW_WORDS_BATCH_SIZE).toBe(5);
    expect(newBatch.every((c) => isNewCard(c))).toBe(true);
    expect(newBatch).toHaveLength(5);

    const focusQueue = buildReviewSession([...reviews, ...fresh], 0, new Date(), { reviewsFirst: true });
    const firstNewIdx = focusQueue.findIndex((c) => isNewCard(c));
    expect(firstNewIdx).toBe(4); // all 4 reviews precede all new words
  });
});


describe("new-word groups end with a meaning match (C1)", () => {
  const none = new Set<number>();
  const recallsOf = (...counts: number[]) => new Map(counts.map((c, i) => [`w${i}:recognition`, c] as const));

  it("takes the second recall of the group's last word, once the other four had both recalls", () => {
    const recalls = recallsOf(2, 2, 2, 2, 1);
    expect(batchMeaningMatchGroup(recalls, "w4:recognition", { matched: none, moreNewComing: false })).toEqual({
      index: 0,
      keys: ["w0:recognition", "w1:recognition", "w2:recognition", "w3:recognition", "w4:recognition"],
    });
    // Another word still waits for its second recall: not the end of the group yet
    expect(batchMeaningMatchGroup(recallsOf(2, 1, 2, 2, 1), "w4:recognition", { matched: none, moreNewComing: false })).toBeNull();
    // Its first recall is not the turn
    expect(batchMeaningMatchGroup(recallsOf(2, 2, 2, 2, 0), "w4:recognition", { matched: none, moreNewComing: false })).toBeNull();
  });

  it("closes the word missed in the group when it comes back last, and only once", () => {
    // w1 failed its second recall (still 1) while the others finished: its return is the group's end
    const recalls = recallsOf(2, 1, 2, 2, 2);
    expect(batchMeaningMatchGroup(recalls, "w1:recognition", { matched: none, moreNewComing: false })?.index).toBe(0);
    expect(batchMeaningMatchGroup(recalls, "w1:recognition", { matched: new Set([0]), moreNewComing: false })).toBeNull();
  });

  it("counts groups of five in the order the words were introduced", () => {
    const recalls = recallsOf(2, 2, 2, 2, 2, 2, 2, 2, 2, 1);
    expect(batchMeaningMatchGroup(recalls, "w9:recognition", { matched: new Set([0]), moreNewComing: false })).toEqual({
      index: 1,
      keys: ["w5:recognition", "w6:recognition", "w7:recognition", "w8:recognition", "w9:recognition"],
    });
  });

  it("closes a short last group (3+ words) only when no new word is still to come", () => {
    const three = recallsOf(2, 2, 1);
    expect(batchMeaningMatchGroup(three, "w2:recognition", { matched: none, moreNewComing: true })).toBeNull();
    expect(batchMeaningMatchGroup(three, "w2:recognition", { matched: none, moreNewComing: false })?.keys).toHaveLength(3);
    expect(batchMeaningMatchGroup(recallsOf(2, 1), "w1:recognition", { matched: none, moreNewComing: false })).toBeNull();
  });

  it("matches the group's own words first, even when the pool's copies look unmet", () => {
    const met = { srs: reviewSrs(5, 2) };
    const group = ["g0", "g1", "g2", "g3", "g4"].map((id, i) => makeWord(id, { ...met, meaning_vn: `nhóm ${i}` }));
    const others = Array.from({ length: 8 }, (_, i) => makeWord(`o${i}`, { ...met, meaning_vn: `khác ${i}` }));
    // The pool holds stale copies of the group's words (never reviewed): they would be skipped as unmet
    const pool = [...group.map((w) => makeWord(w.id, { meaning_vn: w.meaning_vn })), ...others];
    for (let round = 0; round < 20; round++) {
      const pairs = prepareMeaningMatch(group[4], pool, new Set(), 5, group);
      expect(pairs.map((p) => p.wordId).sort()).toEqual(["g0", "g1", "g2", "g3", "g4"]);
    }
    // A word still to come in the session is never shown, even from the group
    const pairs = prepareMeaningMatch(group[4], pool, new Set(["g2"]), 5, group);
    expect(pairs.map((p) => p.wordId)).not.toContain("g2");
    expect(pairs).toHaveLength(5);
  });
});
