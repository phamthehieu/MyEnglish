import { describe, it, expect } from "vitest";
import {
  applyDailyPlan,
  DAILY_PLANS,
  defaultDailyMinutesForTrack,
  defaultLearningTrackForLevel,
  isOnboardingDone,
  shouldShowOnboarding,
} from "@/services/onboarding";
import {
  dismissFastInvite,
  getLearningTrack,
  setLearningTrack,
  shouldShowFastTrackInvite,
} from "@/services/learnerProfile";
import { getStudyLimits } from "@/services/srs";
import { getDailyGoal } from "@/services/streak";
import { getReminderSettings } from "@/services/reminderSettings";
import { GOALS, GOAL_HINT, GOAL_LABEL, type RoadmapGoal } from "@/services/roadmap/stages";
import { getRoadmap, setGoal } from "@/services/roadmap/state";

describe("onboarding", () => {
  it("is shown once to a learner without words; learners with words skip it for good", () => {
    expect(shouldShowOnboarding(0, true)).toBe(false); // still loading
    expect(shouldShowOnboarding(0, false)).toBe(true);
    expect(shouldShowOnboarding(12, false)).toBe(false);
    expect(isOnboardingDone()).toBe(true);
    expect(shouldShowOnboarding(0, false)).toBe(false);
  });

  it("the minutes per day set new words, session size, daily goal and reminders", () => {
    applyDailyPlan(5, true);
    expect(getStudyLimits()).toEqual({ newCardsPerDay: 3, maxSessionSize: 20 });
    expect(getDailyGoal()).toBe(DAILY_PLANS[5].dailyGoal);
    expect(getReminderSettings()).toMatchObject({ enabled: true, intervalMinutes: 60, triggerCondition: "due_only" });
    applyDailyPlan(15, false, { anchors: [], transitions: false }, "due_then_random");
    expect(getStudyLimits().newCardsPerDay).toBe(8);
    expect(getReminderSettings()).toMatchObject({ enabled: false, intervalMinutes: 0, triggerCondition: "due_then_random" });
  });

  it("supports all onboarding speaking goal choices with labels and persisted roadmap state (#23)", () => {
    for (const g of GOALS) {
      expect(GOAL_LABEL[g].length).toBeGreaterThan(0);
      expect(GOAL_HINT[g].length).toBeGreaterThan(0);
    }
    for (const g of [...GOALS, "all"] as RoadmapGoal[]) {
      expect(GOAL_LABEL[g].length).toBeGreaterThan(0);
      setGoal(g);
      expect(getRoadmap().goal).toBe(g);
    }
  });

  it("defaults A0/A1 to fast track and 20m, keeps legacy users on full track with dismissible invite (A1/A3)", () => {
    expect(defaultLearningTrackForLevel("A0")).toBe("fast");
    expect(defaultLearningTrackForLevel("A1")).toBe("fast");
    expect(defaultLearningTrackForLevel("A2")).toBe("full");
    expect(defaultLearningTrackForLevel("B1")).toBe("full");
    expect(defaultDailyMinutesForTrack("fast")).toBe(20);
    expect(defaultDailyMinutesForTrack("full")).toBe(10);
    expect(DAILY_PLANS[20].minutes).toBe(20);
    expect(DAILY_PLANS[30].minutes).toBe(30);

    // Legacy user: no explicit track key saved yet
    expect(getLearningTrack()).toBe("full");
    expect(shouldShowFastTrackInvite(true)).toBe(true);
    dismissFastInvite();
    expect(shouldShowFastTrackInvite(true)).toBe(false);

    // Explicit choice disables legacy invite cleanly
    setLearningTrack("fast");
    expect(getLearningTrack()).toBe("fast");
    expect(shouldShowFastTrackInvite(true)).toBe(false);
  });
});
