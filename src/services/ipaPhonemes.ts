/**
 * IPA tokenizer & phoneme lookup for clickable pronunciation chips (#36) and met-word tracking (#37).
 * Maps dictionary US/UK transcriptions greedily onto the 44 canonical lessons in `src/data/phonemes.ts`.
 */
import { persistKeyNow } from "./storageBackup";

export const MET_PHONEME_WORDS_KEY = "myenglish_phoneme_words_v1";
const MAX_MET_WORDS_PER_PHONEME = 20;

/** Ordered list of all 44 canonical phoneme symbols from `src/data/phonemes.ts` (`pron-ph-1..44`). */
export const CANONICAL_PHONEMES: readonly string[] = [
  // Single vowels (1..12)
  "iː", "ɪ", "ʊ", "uː", "e", "ə", "ɜː", "ɔː", "æ", "ʌ", "ɑː", "ɒ",
  // Diphthongs (13..20)
  "ɪə", "eɪ", "ʊə", "ɔɪ", "əʊ", "eə", "aɪ", "aʊ",
  // Consonants (21..44)
  "p", "b", "t", "d", "tʃ", "dʒ", "k", "ɡ", "f", "v", "θ", "ð",
  "s", "z", "ʃ", "ʒ", "h", "m", "n", "ŋ", "l", "r", "w", "j",
];

const LESSON_BY_SYMBOL = new Map<string, string>(
  CANONICAL_PHONEMES.map((sym, idx) => [sym, `pron-ph-${idx + 1}`])
);

/** Common dictionary IPA aliases -> canonical phoneme symbol in `src/data/phonemes.ts`. */
const IPA_ALIASES: Record<string, string> = {
  "i:": "iː",
  "u:": "uː",
  "ɜ:": "ɜː",
  "ɔ:": "ɔː",
  "ɑ:": "ɑː",
  "oʊ": "əʊ",
  "ɝː": "ɜː",
  "ɝ:": "ɜː",
  "ɝ": "ɜː",
  "ɚ": "ə",
  "ɔ": "ɔː",
  "ɑ": "ɑː",
  "ɛ": "e",
  "eə": "eə",
  "ɛə": "eə",
  "ɪr": "ɪə",
  "ɛr": "eə",
  "ʊr": "ʊə",
  "ʧ": "tʃ",
  "ʤ": "dʒ",
  "g": "ɡ",
  "ɹ": "r",
  "i": "iː",
  "u": "uː",
  "a": "æ",
  "o": "ɒ",
};

const MATCH_KEYS: readonly string[] = Array.from(
  new Set([...CANONICAL_PHONEMES, ...Object.keys(IPA_ALIASES)])
).sort((a, b) => b.length - a.length);

const VOWEL_SET = new Set<string>([
  "iː", "ɪ", "ʊ", "uː", "e", "ə", "ɜː", "ɔː", "æ", "ʌ", "ɑː", "ɒ",
  "ɪə", "eɪ", "ʊə", "ɔɪ", "əʊ", "eə", "aɪ", "aʊ",
]);

/** Phonemes Vietnamese learners frequently confuse anywhere in a word. */
const CORE_VIETNAMESE_PITFALLS = new Set<string>([
  "θ", "ð", "ʃ", "ʒ", "tʃ", "dʒ", "æ", "e", "iː", "ɪ", "uː", "ʊ", "ɜː", "ɔː", "ŋ", "r",
]);

/** Stops/fricatives frequently dropped or devoiced by Vietnamese learners at the end of a syllable/word. */
const ENDING_PITFALL_CONSONANTS = new Set<string>(["s", "z", "t", "d", "k", "p"]);

export interface IpaToken {
  /** Exact slice to display (preserved verbatim). */
  text: string;
  /** Canonical symbol (`src/data/phonemes.ts`) when clickable; null for `/`, `ˈ`, spaces, etc. */
  canonicalSym: string | null;
  /** Corresponding lesson id (`pron-ph-1..44`), or null if separator/stress mark. */
  lessonId: string | null;
  /** Highlighted in amber as a common Vietnamese pronunciation pitfall. */
  isPitfall: boolean;
}

export function phonemeLessonIdForSymbol(sym: string): string | null {
  const canonical = IPA_ALIASES[sym] ?? sym;
  return LESSON_BY_SYMBOL.get(canonical) ?? null;
}

/**
 * Greedily splits an IPA string (e.g. `"/θɪŋk/"`, `"/dɪˈplɔɪ/"`) into clickable phoneme tokens and
 * untouched delimiter tokens (`/`, `ˈ`, `ˌ`, `.`, spaces), flagging Vietnamese trouble sounds & ending consonants.
 */
export function tokenizeIpa(rawIpa: string): IpaToken[] {
  // Strip IPA combining tie bars (`t͡ʃ` -> `tʃ`) so ligatured transcriptions match multi-char tokens cleanly
  const clean = rawIpa.replace(/[\u0361\u035c]/g, "");
  const tokens: IpaToken[] = [];
  let i = 0;

  while (i < clean.length) {
    let matched: string | null = null;
    for (const key of MATCH_KEYS) {
      if (clean.startsWith(key, i)) {
        matched = key;
        break;
      }
    }
    if (matched) {
      const canonicalSym = IPA_ALIASES[matched] ?? matched;
      const lessonId = LESSON_BY_SYMBOL.get(canonicalSym) ?? null;
      tokens.push({
        text: matched,
        canonicalSym,
        lessonId,
        isPitfall: CORE_VIETNAMESE_PITFALLS.has(canonicalSym),
      });
      i += matched.length;
    } else {
      tokens.push({
        text: clean[i],
        canonicalSym: null,
        lessonId: null,
        isPitfall: false,
      });
      i += 1;
    }
  }

  // Flag ending consonants (/s, z, t, d, k, p/) occurring in word/syllable codas (no vowel after them before separator)
  for (let idx = 0; idx < tokens.length; idx++) {
    const t = tokens[idx];
    if (!t.canonicalSym || t.isPitfall || !ENDING_PITFALL_CONSONANTS.has(t.canonicalSym)) continue;
    let inCoda = false;
    let hadVowelBefore = false;
    for (let back = idx - 1; back >= 0; back--) {
      const prev = tokens[back];
      if (prev.canonicalSym === null && /[\s/,;()[\]]/.test(prev.text)) break;
      if (prev.canonicalSym && VOWEL_SET.has(prev.canonicalSym)) {
        hadVowelBefore = true;
        break;
      }
    }
    if (hadVowelBefore) {
      inCoda = true;
      for (let fwd = idx + 1; fwd < tokens.length; fwd++) {
        const next = tokens[fwd];
        if (next.canonicalSym === null && /[\s/,;().[\]-]/.test(next.text)) break;
        if (next.canonicalSym && VOWEL_SET.has(next.canonicalSym)) {
          inCoda = false;
          break;
        }
      }
    }
    if (inCoda) tokens[idx] = { ...t, isPitfall: true };
  }

  return tokens;
}

export function getAllMetPhonemeWords(): Record<string, string[]> {
  try {
    const raw = JSON.parse(localStorage.getItem(MET_PHONEME_WORDS_KEY) || "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const out: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(raw)) {
      if (Array.isArray(v)) out[k] = v.filter((x): x is string => typeof x === "string");
    }
    return out;
  } catch {
    return {};
  }
}

export function getMetWordsForPhoneme(lessonId: string): string[] {
  return getAllMetPhonemeWords()[lessonId] ?? [];
}

/** Record that the learner met each phoneme in `ipa` inside `word` (#36/#37). */
export function recordMetPhonemesFromIpa(ipa: string | null | undefined, word: string | null | undefined): string[] {
  const cleanWord = word?.trim();
  if (!ipa?.trim() || !cleanWord) return [];
  const lessonIds = Array.from(
    new Set(
      tokenizeIpa(ipa)
        .map((t) => t.lessonId)
        .filter((id): id is string => Boolean(id))
    )
  );
  if (lessonIds.length === 0) return [];

  const store = getAllMetPhonemeWords();
  const normalized = cleanWord.toLowerCase();
  let changed = false;
  for (const id of lessonIds) {
    const prev = store[id] ?? [];
    if (prev.some((w) => w.toLowerCase() === normalized)) continue;
    store[id] = [cleanWord, ...prev].slice(0, MAX_MET_WORDS_PER_PHONEME);
    changed = true;
  }
  if (changed) {
    try {
      localStorage.setItem(MET_PHONEME_WORDS_KEY, JSON.stringify(store));
      persistKeyNow(MET_PHONEME_WORDS_KEY);
      window.dispatchEvent(new CustomEvent("myenglish-pronunciation-updated"));
    } catch {}
  }
  return lessonIds;
}
