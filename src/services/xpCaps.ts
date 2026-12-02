/** Daily XP cap ledger helper backed by localStorage and mirrored into SQLite via persistKeyNow. */
import { persistKeyNow } from "./storageBackup";
import { getLocalDateString } from "./streak";

export interface DailyXpCapResult {
  awardedXP: number;
  capped: boolean;
  usedToday: number;
  remaining: number;
}

/** Reads `{ YYYY-MM-DD: number }` safely from localStorage. */
export function readDailyXpMap(storageKey: string): Record<string, number> {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/** Returns XP recorded under `storageKey` for `day` (YYYY-MM-DD). */
export function dailyXpForDay(storageKey: string, day: string = getLocalDateString()): number {
  return Math.max(0, Number(readDailyXpMap(storageKey)[day]) || 0);
}

/**
 * Applies a daily XP cap for `storageKey`.
 * Stores only today's entry so synced `maxMap` payloads stay compact, and flushes via persistKeyNow.
 */
export function capDailyXP(
  storageKey: string,
  dailyCap: number,
  amount: number,
  now: Date = new Date()
): DailyXpCapResult {
  const day = getLocalDateString(now);
  const usedBefore = dailyXpForDay(storageKey, day);
  const requested = Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0;
  const remainingBefore = Math.max(0, dailyCap - usedBefore);
  const awardedXP = Math.min(requested, remainingBefore);
  const usedToday = usedBefore + awardedXP;
  if (awardedXP > 0) {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ [day]: usedToday }));
      persistKeyNow(storageKey);
    } catch {}
  }
  return {
    awardedXP,
    capped: awardedXP < requested,
    usedToday,
    remaining: Math.max(0, dailyCap - usedToday),
  };
}
