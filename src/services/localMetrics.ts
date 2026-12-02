/**
 * Strictly local-only speaking metrics & milestone celebrations (D1, D3).
 * Never added to cloud sync allowlists (`src/services/sync/keys.ts`) so nothing leaves the device.
 */
import type { Stage } from "./roadmap/stages";
import { STAGE_CONVERSATION } from "./roadmap/stages";
import type { RoadmapState } from "./roadmap/state";
import { getLocalDateString } from "./streak";
import { weekKey } from "./progress";
import type { DialogueNode, Situation, SituationLine } from "@/types/situation";

export const LOCAL_METRICS_KEY = "myenglish_local_speaking_metrics_v1";
export const LOCAL_METRICS_EVENT = "myenglish-local-metrics-updated";

export interface StageMilestoneEntry {
  stageId: string;
  title: string;
  statement: string;
  day: string;
}

export interface LocalSpeakingMetrics {
  firstVoiceDialogueDay: string | null;
  speakingMinutesByDay: Record<string, number>;
  stagesDoneByWeek: Record<string, number>;
  stageMilestones: StageMilestoneEntry[];
  bossWeeksDone: number[];
}

function empty(): LocalSpeakingMetrics {
  return {
    firstVoiceDialogueDay: null,
    speakingMinutesByDay: {},
    stagesDoneByWeek: {},
    stageMilestones: [],
    bossWeeksDone: [],
  };
}

export function getLocalMetrics(): LocalSpeakingMetrics {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_METRICS_KEY) || "null");
    if (!raw || typeof raw !== "object") return empty();
    return {
      firstVoiceDialogueDay: typeof raw.firstVoiceDialogueDay === "string" ? raw.firstVoiceDialogueDay : null,
      speakingMinutesByDay:
        raw.speakingMinutesByDay && typeof raw.speakingMinutesByDay === "object" ? raw.speakingMinutesByDay : {},
      stagesDoneByWeek: raw.stagesDoneByWeek && typeof raw.stagesDoneByWeek === "object" ? raw.stagesDoneByWeek : {},
      stageMilestones: Array.isArray(raw.stageMilestones) ? raw.stageMilestones : [],
      bossWeeksDone: Array.isArray(raw.bossWeeksDone) ? raw.bossWeeksDone : [],
    };
  } catch {
    return empty();
  }
}

function save(metrics: LocalSpeakingMetrics): void {
  try {
    localStorage.setItem(LOCAL_METRICS_KEY, JSON.stringify(metrics));
    window.dispatchEvent(new Event(LOCAL_METRICS_EVENT));
  } catch {}
}

/** Records the earliest calendar date the learner finished a spoken/voice dialogue */
export function recordFirstVoiceDialogue(now: Date = new Date()): void {
  const day = getLocalDateString(now);
  const m = getLocalMetrics();
  if (m.firstVoiceDialogueDay && m.firstVoiceDialogueDay <= day) return;
  save({ ...m, firstVoiceDialogueDay: day });
}

/** Accumulates active speaking/listening minutes for a local calendar day */
export function addSpeakingMinutes(minutes: number, now: Date = new Date()): void {
  if (!Number.isFinite(minutes) || minutes <= 0) return;
  const day = getLocalDateString(now);
  const m = getLocalMetrics();
  const prev = m.speakingMinutesByDay[day] ?? 0;
  save({
    ...m,
    speakingMinutesByDay: {
      ...m.speakingMinutesByDay,
      [day]: Math.round((prev + minutes) * 10) / 10,
    },
  });
}

/** Records a completed speaking stage's "Tôi có thể…" milestone & increments this week's count */
export function recordStageMilestone(
  stageId: string,
  title: string,
  statement: string,
  now: Date = new Date(),
  countTowardWeek = true
): void {
  const day = getLocalDateString(now);
  const wk = weekKey(now);
  const m = getLocalMetrics();
  const already = m.stageMilestones.some((e) => e.stageId === stageId);
  const stageMilestones = already
    ? m.stageMilestones
    : [...m.stageMilestones, { stageId, title, statement, day }];
  const stagesDoneByWeek =
    countTowardWeek && !already
      ? { ...m.stagesDoneByWeek, [wk]: (m.stagesDoneByWeek[wk] ?? 0) + 1 }
      : m.stagesDoneByWeek;
  save({ ...m, stageMilestones, stagesDoneByWeek });
}

/** Milestones earned today for the Today banner (D1) */
export function getTodayUnlockedMilestones(now: Date = new Date()): StageMilestoneEntry[] {
  const today = getLocalDateString(now);
  return getLocalMetrics().stageMilestones.filter((m) => m.day === today);
}

export function getBossWeeksDone(): number[] {
  return getLocalMetrics().bossWeeksDone;
}

export function markBossWeekDone(week: number): void {
  const m = getLocalMetrics();
  if (m.bossWeeksDone.includes(week)) return;
  save({ ...m, bossWeeksDone: [...m.bossWeeksDone, week] });
}

export interface LocalMetricsSummary {
  firstVoiceDialogueDay: string | null;
  todaySpeakingMinutes: number;
  avgDailySpeakingMinutes7d: number;
  totalSpeakingMinutes: number;
  stagesThisWeek: number;
  recentWeeks: Array<{ week: string; count: number }>;
}

/** Summarizes device-only speaking metrics for Tôi > Tiến độ (D3) */
export function summarizeLocalMetrics(now: Date = new Date()): LocalMetricsSummary {
  const m = getLocalMetrics();
  const today = getLocalDateString(now);
  const wk = weekKey(now);
  const todaySpeakingMinutes = Math.round(m.speakingMinutesByDay[today] ?? 0);

  let sum7d = 0;
  for (let i = 0; i < 7; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    sum7d += m.speakingMinutesByDay[getLocalDateString(d)] ?? 0;
  }
  const avgDailySpeakingMinutes7d = Math.round((sum7d / 7) * 10) / 10;
  const totalSpeakingMinutes = Math.round(Object.values(m.speakingMinutesByDay).reduce((a, b) => a + b, 0));

  const recentWeeks = Object.entries(m.stagesDoneByWeek)
    .sort(([a], [b]) => (a > b ? -1 : a < b ? 1 : 0))
    .slice(0, 4)
    .map(([week, count]) => ({ week, count }));

  return {
    firstVoiceDialogueDay: m.firstVoiceDialogueDay,
    todaySpeakingMinutes,
    avgDailySpeakingMinutes7d,
    totalSpeakingMinutes,
    stagesThisWeek: m.stagesDoneByWeek[wk] ?? 0,
    recentWeeks,
  };
}

export interface WeeklyBossChallenge {
  week: number;
  stageTitles: [string, string];
  situation: Situation;
}

/**
 * Merges two situations of a completed week into one combined boss conversation (no-hint mode by default, D1).
 */
export function buildCombinedBossSituation(week: number, first: Situation, second: Situation): Situation {
  // Only the dialogue nodes are renamed (both situations have an "n1"...). The sentences keep their own ids, unique
  // across all situations: a sentence missed in the boss is scheduled for review as itself, not as a "boss…" id
  // that no conversation knows.
  const prefix = (p: string, sit: Situation) => {
    const lines: SituationLine[] = sit.lines;
    const dialogue: DialogueNode[] = sit.dialogue.map((n) => ({
      ...n,
      id: `${p}:${n.id}`,
      replies: n.replies.map((r) => ({
        lineId: r.lineId,
        next: r.next ? `${p}:${r.next}` : null,
      })),
    }));
    return { lines, dialogue };
  };

  const part1 = prefix(`boss${week}_1`, first);
  const part2 = prefix(`boss${week}_2`, second);
  const part2Start = part2.dialogue[0]?.id ?? null;

  const chainedPart1 = part1.dialogue.map((node) => ({
    ...node,
    replies: node.replies.map((r) => (r.next === null ? { ...r, next: part2Start } : r)),
  }));

  return {
    id: `boss-week-${week}`,
    group: first.group,
    title_vi: `Thử thách trùm Tuần ${week}: ${first.title_vi} + ${second.title_vi}`,
    title_en: `Week ${week} Boss: ${first.title_en} & ${second.title_en}`,
    cefr: first.cefr,
    goal_vi: `Nói trọn 2 tình huống Tuần ${week} (${first.title_vi} và ${second.title_vi}) không cần gợi ý.`,
    partner_vi: `Thử thách Tuần ${week}`,
    partner_emoji: "🏆",
    lines: [...part1.lines, ...part2.lines],
    dialogue: [...chainedPart1, ...part2.dialogue],
  };
}

/**
 * Returns the earliest uncompleted weekend boss (pair of finished stages 1..2, 3..4, ...) if unlocked.
 */
export function pendingWeeklyBoss(
  stages: readonly Stage[],
  road: RoadmapState,
  situations: readonly Situation[]
): WeeklyBossChallenge | null {
  // Stages finished by speaking them: a skipped stage has no conversation of the learner's to bring back
  const completedStages = stages.filter((s) => road.done.includes(s.id) && (s.conversationId || STAGE_CONVERSATION[s.id]));
  const totalUnlockedWeeks = Math.floor(completedStages.length / 2);
  if (totalUnlockedWeeks < 1) return null;

  const doneWeeks = new Set(getBossWeeksDone());
  const byId = new Map(situations.map((s) => [s.id, s] as const));

  for (let w = 1; w <= totalUnlockedWeeks; w++) {
    if (doneWeeks.has(w)) continue;
    const s1Stage = completedStages[(w - 1) * 2];
    const s2Stage = completedStages[(w - 1) * 2 + 1];
    const sit1 = byId.get(s1Stage.conversationId ?? STAGE_CONVERSATION[s1Stage.id] ?? "");
    const sit2 = byId.get(s2Stage.conversationId ?? STAGE_CONVERSATION[s2Stage.id] ?? "");
    if (!sit1 || !sit2) continue;
    return {
      week: w,
      stageTitles: [s1Stage.title, s2Stage.title],
      situation: buildCombinedBossSituation(w, sit1, sit2),
    };
  }
  return null;
}
