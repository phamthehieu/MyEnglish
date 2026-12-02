/**
 * Unified sentence SRS view (B2): combines missed conversation lines (`talk/review.ts`) and mastered
 * sentence patterns (`patterns/progress.ts`) into a single daily review queue without creating a duplicate schedule.
 * Supports two active speaking prompts: "nghe EN → nói lại" and "thấy VI → nói EN".
 */
import { getPattern } from "@/data/patterns";
import { allSituations, getLine } from "@/data/situations";
import type { Situation, SituationLine } from "@/types/situation";
import { fillPattern, type Pattern } from "@/types/pattern";
import { dueLines, recordReview as recordLineReview } from "./talk/review";
import { duePatterns, getPatternState, recordReview as recordPatternReview, STEPS } from "./patterns/progress";
import { answeredSentence } from "./learningLinks";
import { isFastTrack } from "./learnerProfile";

export type SentencePromptMode = "listen_repeat" | "vi_to_en";

export interface SentenceReviewItem {
  id: string;
  kind: "talk" | "pattern";
  en: string;
  vi: string;
  accept: string[];
  note?: string;
  title: string;
  promptMode: SentencePromptMode;
  line: SituationLine;
  situation: Situation;
}

function deterministicSlotIndex(pattern: Pattern, today: string): number {
  let h = 0;
  for (let i = 0; i < pattern.id.length; i++) h = (h * 31 + pattern.id.charCodeAt(i)) | 0;
  for (let i = 0; i < today.length; i++) h = (h * 31 + today.charCodeAt(i)) | 0;
  return Math.abs(h) % Math.max(1, pattern.slots.length);
}

function patternToReviewItem(pattern: Pattern, index: number, today: string): SentenceReviewItem | null {
  if (pattern.slots.length === 0) return null;
  const idx = (deterministicSlotIndex(pattern, today) + index) % pattern.slots.length;
  const chosenSlot = pattern.slots[idx];
  const filled = fillPattern(pattern, chosenSlot);
  const accept = [
    ...(pattern.examples ?? []).map((e) => e.en).filter((e) => e.toLowerCase() === filled.en.toLowerCase()),
  ];
  const primaryLine: SituationLine = {
    id: `pat:${pattern.id}`,
    en: filled.en,
    vi: filled.vi,
    accept,
    note: pattern.note_vi,
  };
  const decoyLines: SituationLine[] = pattern.slots
    .filter((_, sIdx) => sIdx !== idx)
    .slice(0, 4)
    .map((slot, dIdx) => {
      const alt = fillPattern(pattern, slot);
      return { id: `pat:${pattern.id}:d${dIdx}`, en: alt.en, vi: alt.vi, accept: [] };
    });
  const syntheticSituation: Situation = {
    id: `pattern-srs:${pattern.id}`,
    group: pattern.goals.includes("work") ? "work" : "daily",
    title_vi: pattern.topic_vi || pattern.frame_en,
    title_en: pattern.frame_en,
    cefr: pattern.level,
    goal_vi: pattern.frame_vi,
    partner_vi: "Ôn mẫu câu",
    partner_emoji: "💬",
    lines: [primaryLine, ...decoyLines],
    dialogue: [],
  };
  return {
    id: pattern.id,
    kind: "pattern",
    en: filled.en,
    vi: filled.vi,
    accept,
    note: pattern.note_vi,
    title: pattern.topic_vi || pattern.frame_en,
    promptMode: index % 2 === 0 ? "listen_repeat" : "vi_to_en",
    line: primaryLine,
    situation: syntheticSituation,
  };
}

export interface SentenceReviewOptions {
  /**
   * Whether mastered patterns join the conversation lines. Only on the fast track (B2): the full track keeps "Ôn câu"
   * as it was, the missed conversation lines alone (its patterns come back in the path's day).
   */
  patterns?: boolean;
}

/** Count of due sentences: conversation lines, plus mastered patterns on the fast track */
export function dueSentenceCount(now: Date = new Date(), { patterns = isFastTrack() }: SentenceReviewOptions = {}): number {
  const talkDue = dueLines(now).filter((id) => !!getLine(id)).length;
  if (!patterns) return talkDue;
  const patternDue = duePatterns(now).filter((id) => {
    const pat = getPattern(id);
    return !!pat && getPatternState(id).step >= STEPS && pat.slots.length > 0;
  }).length;
  return talkDue + patternDue;
}

/** Interleaved review session mixing due conversation lines and (fast track) mastered patterns */
export function loadDueSentenceReviews(
  now: Date = new Date(),
  limit = 8,
  { patterns = isFastTrack() }: SentenceReviewOptions = {}
): SentenceReviewItem[] {
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const situations = allSituations();

  const talkItems: SentenceReviewItem[] = [];
  for (const id of dueLines(now, limit * 2)) {
    const line = getLine(id);
    const situation = line ? situations.find((s) => s.lines.some((l) => l.id === id)) : undefined;
    if (!line || !situation) continue;
    talkItems.push({
      id: line.id,
      kind: "talk",
      en: line.en,
      vi: line.vi,
      accept: line.accept,
      note: line.note,
      title: situation.title_vi,
      promptMode: talkItems.length % 2 === 0 ? "vi_to_en" : "listen_repeat",
      line,
      situation,
    });
  }

  const patternItems: SentenceReviewItem[] = [];
  for (const id of patterns ? duePatterns(now) : []) {
    if (getPatternState(id).step < STEPS) continue;
    const pat = getPattern(id);
    if (!pat) continue;
    const built = patternToReviewItem(pat, patternItems.length, today);
    if (built) patternItems.push(built);
    if (patternItems.length >= limit * 2) break;
  }

  const out: SentenceReviewItem[] = [];
  let ti = 0;
  let pi = 0;
  while (out.length < limit && (ti < talkItems.length || pi < patternItems.length)) {
    if (ti < talkItems.length) {
      const next = talkItems[ti++];
      out.push({ ...next, promptMode: out.length % 2 === 0 ? "listen_repeat" : "vi_to_en" });
    }
    if (out.length < limit && pi < patternItems.length) {
      const next = patternItems[pi++];
      out.push({ ...next, promptMode: out.length % 2 === 0 ? "listen_repeat" : "vi_to_en" });
    }
  }
  return out;
}

/** Updates whichever schedule owns `item` without creating a second schedule */
export function recordSentenceReviewResult(
  item: Pick<SentenceReviewItem, "id" | "kind" | "en">,
  ok: boolean,
  options: { unaided?: boolean; now?: Date } = {}
): void {
  const { unaided = true, now = new Date() } = options;
  if (item.kind === "talk") {
    recordLineReview(item.id, ok, now);
    answeredSentence("talk", item.en, { ok, unaided }, now);
    return;
  }
  recordPatternReview(item.id, ok, now);
  answeredSentence("patterns", item.en, { ok, unaided }, now);
}
