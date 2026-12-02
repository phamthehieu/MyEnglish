import { pullWordFromDeck, type PullWordOptions } from "@/services/vocabFeed";
import { recordStageMilestone } from "@/services/localMetrics";
import type { Situation } from "@/types/situation";
import type { Stage, StageWord } from "./stages";
import { currentStage, getRoadmap, isFinished, markWordsAdded, ROADMAP_EVENT, type RoadmapState } from "./state";

const DAY_ONE_WIN_KEY = "myenglish_day1_quickwin_v1";
export const DAY_ONE_PATTERN_IDS = ["a1.my-name-is", "a1.im-from", "a1.i-work-as"] as const;
export const DAY_ONE_CANDO_STATEMENT = "Tôi có thể giới thiệu bản thân";

export function isDayOneQuickWinDone(): boolean {
  try {
    return localStorage.getItem(DAY_ONE_WIN_KEY) === "1";
  } catch {
    return false;
  }
}

export function markDayOneQuickWinDone(): void {
  try {
    localStorage.setItem(DAY_ONE_WIN_KEY, "1");
    // The first spoken dialogue is recorded by the conversation itself, only when it was answered aloud
    recordStageMilestone("day1:introduce-yourself", "Chào hỏi và giới thiệu", DAY_ONE_CANDO_STATEMENT, new Date(), false);
    window.dispatchEvent(new Event(ROADMAP_EVENT));
  } catch {}
}

/** Whether a fast-track beginner should run the <=15m Day-1 quick-win flow for stage 1 */
export function shouldRunFastDayOne(stageId: string, track: "fast" | "full", runsOfIntro: number): boolean {
  if (track !== "fast") return false;
  if (stageId !== "greetings-introductions") return false;
  if (isDayOneQuickWinDone() || runsOfIntro > 0) return false;
  return !isFinished(getRoadmap(), "greetings-introductions");
}

/** Trimmed 3-turn Day-1 conversation (name, origin, job) finishing quickly under 15m */
export function buildCompactDayOneSituation(base: Situation): Situation {
  const n3 = base.dialogue.find((n) => n.id === "n3");
  const firstNodes = base.dialogue
    .filter((n) => n.id === "n1" || n.id === "n2" || n.id === "n3")
    .map((n) =>
      n.id === "n3"
        ? { ...n, replies: (n3?.replies ?? n.replies).map((r) => ({ ...r, next: null })) }
        : n
    );
  const usedLineIds = new Set(firstNodes.flatMap((n) => n.replies.map((r) => r.lineId)));
  return {
    ...base,
    lines: base.lines.filter((l) => usedLineIds.has(l.id)),
    dialogue: firstNodes,
  };
}

/** Returns word contexts from the current stage and the immediate next stage, preserving example sentences */
export function getCurrentAndNextStageWordContexts(
  stages: readonly Stage[],
  road: RoadmapState
): Array<StageWord & { stageId: string }> {
  const cur = currentStage(stages, road);
  if (!cur) return [];
  const idx = stages.indexOf(cur);
  const next = stages.slice(idx + 1).find((s) => !isFinished(road, s.id));
  const seen = new Set<string>();
  const out: Array<StageWord & { stageId: string }> = [];
  for (const st of [cur, next]) {
    if (!st) continue;
    const entries = st.wordContexts ?? st.words.map((word) => ({ word, en: undefined, vi: undefined }));
    for (const item of entries) {
      const key = item.word.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ ...item, stageId: st.id });
    }
  }
  return out;
}

/** At most this many words of a stage are put in the word bank: enough to meet them again, not a flood of new cards */
export const MAX_STAGE_WORDS = 12;

type Pull = (
  word: string,
  context?: string | null,
  options?: PullWordOptions
) => Promise<{ status: string; word: string }>;

/**
 * Puts the words of a stage in the learner's word bank (the next new words to learn), once per stage, so the words of
 * the sentences they are practising come back as cards too. Only words of the Oxford deck can be added; the others are
 * skipped. Returns how many were added. Never throws: a stage whose words could not be added is not marked, and is
 * tried again the next time it starts.
 */
export async function addStageWords(stage: Stage, options: { pull?: Pull; max?: number } = {}): Promise<number> {
  if (getRoadmap().wordsAdded.includes(stage.id)) return 0;
  const pull = options.pull ?? pullWordFromDeck;
  const max = options.max ?? MAX_STAGE_WORDS;
  const entries = stage.wordContexts ?? stage.words.map((word) => ({ word, en: undefined, vi: undefined }));
  let added = 0;
  try {
    for (const item of entries) {
      if (added >= max) break;
      const result = await pull(item.word, item.en ?? null, {
        sentenceVn: item.vi ?? null,
        origin: "stage",
        stageId: stage.id,
      });
      // "studied": the learner has the word already; "not_in_deck": not an Oxford word
      if (result.status === "added" || result.status === "moved") added++;
    }
    markWordsAdded(stage.id);
  } catch {
    /* the words are only a bonus: the session goes on without them */
  }
  return added;
}
