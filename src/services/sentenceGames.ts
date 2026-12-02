/**
 * Pure builders for 3 short (<= 2 minute) speaking/listening mini-games using existing pattern
 * `asks` and dialogue data (C4): Hỏi – đáp, Xếp hội thoại, and Nói nhanh.
 */
import { fillPattern, type Pattern } from "@/types/pattern";
import type { Situation, SituationLine } from "@/types/situation";
import { nextNodeId } from "./talk/engine";

export type SentenceGameId = "ask_answer" | "order_dialogue" | "speed_speak";

export interface AskAnswerOption {
  en: string;
  vi: string;
  correct: boolean;
}

export interface AskAnswerItem {
  id: string;
  askEn: string;
  askVi: string;
  targetEn: string;
  targetVi: string;
  ipa?: string;
  pattern: Pattern;
  line: SituationLine;
  situation: Situation;
  options: AskAnswerOption[];
}

export interface DialogueOrderStep {
  id: string;
  order: number;
  speaker: "partner" | "you";
  en: string;
  vi: string;
}

export interface OrderDialogueRound {
  id: string;
  titleVi: string;
  stepsInOrder: DialogueOrderStep[];
  shuffledSteps: DialogueOrderStep[];
}

export interface SpeedSpeakItem {
  id: string;
  vi: string;
  en: string;
  accept: string[];
  ipa?: string;
  note?: string;
  line: SituationLine;
  situation: Situation;
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const norm = (text: string) => text.trim().toLowerCase();

/**
 * Two wrong answers for a "Hỏi – đáp" question. A wrong answer must really be wrong: never the same pattern with
 * another word ("My name is Nam" for "What's your name?"), never a pattern asked by the same question, and, when there
 * are enough, never one of the same topic (two ways of saying where you are from would both be right).
 */
function pickDistractors(
  pattern: Pattern,
  answerEn: string,
  pool: ReadonlyArray<{ pattern: Pattern; en: string; vi: string }>,
  random: () => number
): Array<{ en: string; vi: string }> {
  const asked = new Set((pattern.asks ?? []).map((a) => norm(a.en)));
  const safe = pool.filter(
    (f) =>
      f.pattern.id !== pattern.id &&
      norm(f.en) !== norm(answerEn) &&
      !(f.pattern.asks ?? []).some((a) => asked.has(norm(a.en)))
  );
  const otherTopic = safe.filter((f) => f.pattern.topic !== pattern.topic);
  const source = otherTopic.length >= 2 ? otherTopic : safe;
  return shuffled(source, random)
    .slice(0, 2)
    .map((f) => ({ en: f.en, vi: f.vi }));
}

/**
 * Builds up to `size` questions for "Hỏi – đáp": hear an `ask` question and answer using the pattern.
 */
export function buildAskAnswerGame(
  patterns: readonly Pattern[],
  size = 5,
  random: () => number = Math.random
): AskAnswerItem[] {
  const eligible = patterns.filter((p) => (p.asks?.length ?? 0) > 0 && p.slots.length > 0);
  if (eligible.length === 0) return [];

  const chosenPatterns = shuffled(eligible, random).slice(0, size);
  const allFilled = eligible.map((p) => ({ pattern: p, ...fillPattern(p, p.slots[0]) }));

  return chosenPatterns.map((pattern, idx) => {
    const asks = pattern.asks!;
    const ask = asks[Math.floor(random() * asks.length)];
    const slot = pattern.slots[Math.floor(random() * pattern.slots.length)];
    const filled = fillPattern(pattern, slot);

    const distractors = pickDistractors(pattern, filled.en, allFilled, random);
    const options = shuffled(
      [
        { en: filled.en, vi: filled.vi, correct: true },
        ...distractors.map((d) => ({ en: d.en, vi: d.vi, correct: false })),
      ],
      random
    );

    const line: SituationLine = {
      id: `game-ask:${pattern.id}:${idx}`,
      en: filled.en,
      vi: filled.vi,
      accept: (pattern.examples ?? []).map((e) => e.en),
    };
    const situation: Situation = {
      id: `game-ask-sit:${pattern.id}`,
      group: pattern.goals.includes("work") ? "work" : "daily",
      title_vi: pattern.topic_vi || pattern.frame_en,
      title_en: pattern.frame_en,
      cefr: pattern.level,
      goal_vi: pattern.frame_vi,
      partner_vi: "Hỏi – đáp",
      partner_emoji: "💬",
      lines: [line],
      dialogue: [],
    };
    return {
      id: `${pattern.id}:${idx}`,
      askEn: ask.en,
      askVi: ask.vi,
      targetEn: filled.en,
      targetVi: filled.vi,
      ipa: slot.ipa,
      pattern,
      line,
      situation,
      options,
    };
  });
}

/**
 * Picks a short conversation path (<= 5 turns) and shuffles it for "Xếp hội thoại".
 */
export function buildOrderDialogueGame(
  situations: readonly Situation[],
  preferredCefr?: string,
  random: () => number = Math.random
): OrderDialogueRound | null {
  const candidates = situations.filter((s) => s.dialogue.length >= 2 && s.lines.length >= 2);
  if (candidates.length === 0) return null;

  const matching = preferredCefr ? candidates.filter((s) => s.cefr === preferredCefr) : [];
  const pool = matching.length > 0 ? matching : candidates;
  const sit = pool[Math.floor(random() * pool.length)];

  const lineOf = new Map(sit.lines.map((l) => [l.id, l] as const));
  const steps: DialogueOrderStep[] = [];
  const visited = new Set<string>();
  let nodeId: string | null | undefined = sit.dialogue[0]?.id;

  while (nodeId && !visited.has(nodeId) && steps.length < 4) {
    visited.add(nodeId);
    const node = sit.dialogue.find((n) => n.id === nodeId);
    if (!node) break;
    if (/[a-z]/i.test(node.npc_en)) {
      steps.push({
        id: `${sit.id}:${node.id}:npc`,
        order: steps.length,
        speaker: "partner",
        en: node.npc_en,
        vi: node.npc_vi,
      });
    }
    const validReplies = node.replies.filter((r) => lineOf.has(r.lineId));
    const reply = validReplies[0];
    if (!reply || steps.length >= 4) break;
    const line = lineOf.get(reply.lineId)!;
    steps.push({
      id: `${sit.id}:${node.id}:${line.id}`,
      order: steps.length,
      speaker: "you",
      en: line.en,
      vi: line.vi,
    });
    nodeId = nextNodeId(sit, node.id, reply.lineId);
  }

  if (steps.length < 3) return null;
  // Guarantee non-trivial order when shuffling >= 3 items
  let mixed = shuffled(steps, random);
  for (let attempt = 0; attempt < 5; attempt++) {
    if (mixed.some((s, i) => s.order !== i)) break;
    mixed = shuffled(steps, random);
  }
  return {
    id: sit.id,
    titleVi: sit.title_vi,
    stepsInOrder: steps,
    shuffledSteps: mixed,
  };
}

/**
 * Builds up to `size` quick timed prompts for "Nói nhanh" using patterns and situation lines.
 */
export function buildSpeedSpeakGame(
  patterns: readonly Pattern[],
  situations: readonly Situation[],
  size = 5,
  random: () => number = Math.random,
  preferredCefr?: string
): SpeedSpeakItem[] {
  // Only sentences of the learner's level: a beginner must not be asked for a C1 line in 12 seconds
  if (preferredCefr) situations = situations.filter((s) => s.cefr === preferredCefr);
  const pool: SpeedSpeakItem[] = [];
  for (const p of patterns) {
    if (p.slots.length === 0) continue;
    const slot = p.slots[Math.floor(random() * p.slots.length)];
    const filled = fillPattern(p, slot);
    const line: SituationLine = {
      id: `speed:pat:${p.id}`,
      en: filled.en,
      vi: filled.vi,
      accept: [],
      note: p.note_vi,
    };
    const situation: Situation = {
      id: `speed-sit:${p.id}`,
      group: p.goals.includes("work") ? "work" : "daily",
      title_vi: p.topic_vi,
      title_en: p.frame_en,
      cefr: p.level,
      goal_vi: p.frame_vi,
      partner_vi: "Nói nhanh",
      partner_emoji: "⚡",
      lines: [line],
      dialogue: [],
    };
    pool.push({
      id: `pat:${p.id}`,
      vi: filled.vi,
      en: filled.en,
      accept: [],
      ipa: slot.ipa,
      note: p.note_vi,
      line,
      situation,
    });
  }
  for (const s of situations) {
    const l = s.lines[0];
    if (!l) continue;
    pool.push({
      id: `sit:${l.id}`,
      vi: l.vi,
      en: l.en,
      accept: l.accept,
      note: l.note,
      line: l,
      situation: s,
    });
  }
  return shuffled(pool, random).slice(0, size);
}
