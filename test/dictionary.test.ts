import { describe, expect, it, beforeEach } from "vitest";
import {
  candidateBaseForms,
  lookupDictionaryWord,
  searchEnglishDictionary,
  searchVietnameseDictionary,
  recordDictLookup,
  getDictHistory,
  clearDictHistory,
  toggleBookmarkWord,
  isWordBookmarked,
  getBookmarkedWords,
  type DictEntry,
} from "../src/services/dictionary";

describe("Multi-purpose Dictionary Service (EN-VI, EN-EN, VI-EN)", () => {
  beforeEach(() => {
    clearDictHistory();
    for (const item of getBookmarkedWords()) {
      toggleBookmarkWord({ w: item.word });
    }
  });

  it("extracts morphological base forms (irregular & regular inflections)", () => {
    expect(candidateBaseForms("went")).toContain("go");
    expect(candidateBaseForms("children")).toContain("child");
    expect(candidateBaseForms("studies")).toContain("study");
    expect(candidateBaseForms("debugging")).toContain("debug");
    expect(candidateBaseForms("happier")).toContain("happy");
  });

  it("looks up common words with both Vietnamese and English-English definitions", async () => {
    const entry = await lookupDictionaryWord("develop", { allowOnlineFallback: false });
    expect(entry).not.toBeNull();
    expect(entry!.w).toBe("develop");
    expect(entry!.i).toBeTruthy();
    const senses = entry!.m || [];
    expect(senses.length).toBeGreaterThan(0);

    const hasVi = senses.some((s) => Boolean(s.v && s.v.length > 0));
    const hasEn = senses.some((s) => Boolean(s.e && s.e.length > 0));
    expect(hasVi).toBe(true);
    expect(hasEn).toBe(true);
  });

  it("resolves irregular and regular inflected forms to their dictionary entries", async () => {
    const wentEntry = await lookupDictionaryWord("went", { allowOnlineFallback: false });
    expect(wentEntry).not.toBeNull();
    expect(["go", "went"]).toContain(wentEntry!.w);
    expect((wentEntry!.m || []).length).toBeGreaterThan(0);

    const runningEntry = await lookupDictionaryWord("running", { allowOnlineFallback: false });
    expect(runningEntry).not.toBeNull();
    expect((runningEntry!.m || []).length).toBeGreaterThan(0);
  });

  it("looks up specialized/extended words outside the 5,000 Oxford deck (161k corpus)", async () => {
    const entry = await lookupDictionaryWord("photosynthesis", { allowOnlineFallback: false });
    expect(entry).not.toBeNull();
    expect(entry!.w).toBe("photosynthesis");
    expect((entry!.m || []).length).toBeGreaterThan(0);
  });

  it("searches English dictionary prefix and substring matches quickly", async () => {
    const results = await searchEnglishDictionary("algorith", 10);
    expect(results.length).toBeGreaterThan(0);
    expect(results.some((r) => r.w === "algorithm")).toBe(true);
  });

  it("searches Vietnamese-to-English index (accented and unaccented)", async () => {
    const accented = await searchVietnameseDictionary("lập trình", 10);
    expect(accented.length).toBeGreaterThan(0);

    const unaccented = await searchVietnameseDictionary("lap trinh", 10);
    expect(unaccented.length).toBeGreaterThan(0);
  });

  it("tracks lookup history and bookmarks", () => {
    const algo: DictEntry = { w: "algorithm", i: "/ˈælɡərɪðəm/", m: [{ p: "n", v: "thuật toán" }] };
    const db: DictEntry = { w: "database", i: "/ˈdeɪtəbeɪs/", m: [{ p: "n", v: "cơ sở dữ liệu" }] };

    recordDictLookup(algo);
    recordDictLookup(db);
    recordDictLookup(algo);

    const history = getDictHistory();
    expect(history.length).toBe(2);
    expect(history[0].word).toBe("algorithm");
    expect(history[0].count).toBe(2);

    expect(isWordBookmarked("algorithm")).toBe(false);
    const savedAfterAdd = toggleBookmarkWord(algo);
    expect(savedAfterAdd.bookmarked).toBe(true);
    expect(isWordBookmarked("algorithm")).toBe(true);

    const savedAfterRemove = toggleBookmarkWord(algo);
    expect(savedAfterRemove.bookmarked).toBe(false);
    expect(isWordBookmarked("algorithm")).toBe(false);
  });

  it("keeps pronoun 'it' and acronym 'IT' separate across EN-VI, case-sensitive lookup, and VI-EN search (#22)", async () => {
    const viNo = await searchVietnameseDictionary("nó", 5);
    const exactNo = viNo.find((m) => m.vi === "nó");
    expect(exactNo).toBeDefined();
    expect(exactNo!.words[0].word).toBe("it");
    expect(exactNo!.words[0].pos).toBe("pron");

    const viIt = await searchVietnameseDictionary("công nghệ thông tin", 5);
    expect(viIt.some((m) => m.words.some((w) => w.word === "IT"))).toBe(true);

    const lowerIt = await lookupDictionaryWord("it", { allowOnlineFallback: false });
    expect(lowerIt?.w).toBe("it");
    expect(lowerIt?.i).toBe("/ɪt/");
    expect(lowerIt?.m?.some((s) => s.p === "pron" && s.v?.includes("nó"))).toBe(true);

    const upperIT = await lookupDictionaryWord("IT", { allowOnlineFallback: false });
    expect(upperIT?.w).toBe("IT");
    expect(upperIT?.i).toBe("/ˌaɪ ˈtiː/");
    expect(upperIT?.m?.some((s) => s.v?.includes("công nghệ thông tin"))).toBe(true);

    // Sentence-case "It" falls back to the common pronoun rather than the acronym
    const titleIt = await lookupDictionaryWord("It", { allowOnlineFallback: false });
    expect(titleIt?.w).toBe("it");

    const searched = await searchEnglishDictionary("it", 5);
    expect(searched.map((e) => e.w).slice(0, 2)).toEqual(["it", "IT"]);
  });
});
