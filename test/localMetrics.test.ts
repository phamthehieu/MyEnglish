import { describe, expect, it, beforeEach } from "vitest";
import { PATTERNS } from "@/data/patterns";
import { allSituations, getLine } from "@/data/situations";
import { SYNCED_KV } from "@/services/sync/keys";
import { buildStages, fastTrackProgress, fastTrackWeek } from "@/services/roadmap/stages";
import { getFastTrackStartDay, setLearningTrack } from "@/services/learnerProfile";
import { getRoadmap, markDone, skipStage } from "@/services/roadmap/state";
import {
  addSpeakingMinutes,
  getTodayUnlockedMilestones,
  LOCAL_METRICS_KEY,
  markBossWeekDone,
  pendingWeeklyBoss,
  recordFirstVoiceDialogue,
  summarizeLocalMetrics,
} from "@/services/localMetrics";

const mem = new Map<string, string>();

beforeEach(() => {
  mem.clear();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
    clear: () => mem.clear(),
    key: () => null,
    length: 0,
  } as Storage;
  (globalThis as unknown as { window: unknown }).window = { dispatchEvent: () => true };
});

describe("Phase D milestones, honest progress and local-only metrics (D1-D3)", () => {
  it("adds 'Tôi có thể…' today milestone when completing a stage and unlocks weekend boss every 2 stages (D1)", () => {
    const a1 = PATTERNS.filter((p) => p.level === "A1");
    const stages = buildStages(a1, "all");
    markDone(stages[0].id);
    expect(getTodayUnlockedMilestones().some((m) => m.stageId === stages[0].id && m.statement.includes("Tôi có thể"))).toBe(true);
    expect(pendingWeeklyBoss(stages, getRoadmap(), allSituations())).toBeNull();

    markDone(stages[1].id);
    const boss = pendingWeeklyBoss(stages, getRoadmap(), allSituations());
    expect(boss).not.toBeNull();
    expect(boss!.week).toBe(1);
    expect(boss!.situation.dialogue.length).toBeGreaterThan(2);

    markBossWeekDone(1);
    expect(pendingWeeklyBoss(stages, getRoadmap(), allSituations())).toBeNull();
  });

  it("keeps the real sentence ids in the boss conversation, so a miss there is reviewed as that sentence", () => {
    const a1 = PATTERNS.filter((p) => p.level === "A1");
    const stages = buildStages(a1, "all");
    markDone(stages[0].id);
    markDone(stages[1].id);
    const boss = pendingWeeklyBoss(stages, getRoadmap(), allSituations())!.situation;
    for (const line of boss.lines) expect(getLine(line.id)?.en).toBe(line.en);
    // Every reply points at a sentence of the boss and every next step at one of its nodes
    const lineIds = new Set(boss.lines.map((l) => l.id));
    const nodeIds = new Set(boss.dialogue.map((n) => n.id));
    expect(nodeIds.size).toBe(boss.dialogue.length);
    for (const node of boss.dialogue) {
      for (const r of node.replies) {
        expect(lineIds.has(r.lineId)).toBe(true);
        if (r.next) expect(nodeIds.has(r.next)).toBe(true);
      }
    }
  });

  it("formats honest fast-track progress without month ETAs (D2)", () => {
    expect(fastTrackProgress(4, 2).label).toBe("Tuần 2/12 · 4/24 tình huống");
    expect(fastTrackProgress(6, 3).label).toBe("Tuần 3/12 · 6/24 tình huống");
    expect(fastTrackProgress(6, 3).label).not.toContain("tháng");
    // The week is the time that passed, not the work done: behind the pace shows it, and week 13+ is not hidden
    expect(fastTrackProgress(2, 6).label).toBe("Tuần 6/12 · 2/24 tình huống");
    expect(fastTrackProgress(20, 14).label).toBe("Tuần 14 · 20/24 tình huống");
  });

  it("counts fast-track weeks from the day the track started (D2)", () => {
    expect(fastTrackWeek(null, new Date(2026, 11, 2))).toBe(1);
    expect(fastTrackWeek("2026-12-02", new Date(2026, 11, 2, 23))).toBe(1);
    expect(fastTrackWeek("2026-12-02", new Date(2026, 11, 8))).toBe(1);
    expect(fastTrackWeek("2026-12-02", new Date(2026, 11, 9))).toBe(2);
    expect(fastTrackWeek("2026-12-02", new Date(2027, 1, 24))).toBe(13);
    // A date before the start (clock changed) never gives week 0
    expect(fastTrackWeek("2026-12-02", new Date(2026, 10, 20))).toBe(1);

    setLearningTrack("fast", new Date(2026, 11, 2, 9));
    expect(getFastTrackStartDay()).toBe("2026-12-02");
    // Setting "fast" again keeps the start; leaving and coming back starts again
    setLearningTrack("fast", new Date(2026, 11, 20));
    expect(getFastTrackStartDay()).toBe("2026-12-02");
    setLearningTrack("full");
    expect(getFastTrackStartDay()).toBeNull();
    setLearningTrack("fast", new Date(2027, 0, 5));
    expect(getFastTrackStartDay()).toBe("2027-01-05");
  });

  it("never builds a weekly boss from skipped stages (D1)", () => {
    const stages = buildStages(PATTERNS.filter((p) => p.level === "A1"), "all");
    skipStage(stages[0].id);
    markDone(stages[1].id);
    expect(pendingWeeklyBoss(stages, getRoadmap(), allSituations())).toBeNull();
    markDone(stages[2].id);
    const boss = pendingWeeklyBoss(stages, getRoadmap(), allSituations());
    expect(boss?.stageTitles).toEqual([stages[1].title, stages[2].title]);
  });

  it("stores device-only metrics locally and never registers them in cloud sync allowlist (D3)", () => {
    expect(Object.prototype.hasOwnProperty.call(SYNCED_KV, LOCAL_METRICS_KEY)).toBe(false);
    // The track itself travels with the account: a second device shows the same path, week and invite state
    for (const k of [
      "myenglish_learning_track_v1",
      "myenglish_fast_track_started_v1",
      "myenglish_fast_track_invite_dismissed_v1",
      "myenglish_day1_quickwin_v1",
    ]) {
      expect(SYNCED_KV[k]).toBe("lww");
    }

    const d1 = new Date(2026, 11, 2, 10);
    const d2 = new Date(2026, 11, 3, 10);
    recordFirstVoiceDialogue(d2);
    recordFirstVoiceDialogue(d1);
    addSpeakingMinutes(12, d2);
    addSpeakingMinutes(5, d2);

    const a1 = PATTERNS.filter((p) => p.level === "A1");
    const stages = buildStages(a1, "all");
    markDone(stages[0].id);

    const summary = summarizeLocalMetrics(d2);
    expect(summary.firstVoiceDialogueDay).toBe("2026-12-02");
    expect(summary.todaySpeakingMinutes).toBe(17);
    expect(summary.stagesThisWeek).toBe(1);
  });
});
