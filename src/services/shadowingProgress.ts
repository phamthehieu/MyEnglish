/**
 * Per-lesson progress for Shadowing (#27): remembers where the learner stopped,
 * which dictation / cloze / spoken segments were completed, and syncs per-lesson
 * entries via `SPLIT_KV` (`myenglish_shadowing_progress_v1`).
 */
import { persistKeyNow } from "./storageBackup";

export const SHADOWING_PROGRESS_KEY = "myenglish_shadowing_progress_v1";
export const SHADOWING_UPDATED_EVENT = "myenglish-shadowing-updated";

export interface ShadowingLessonProgress {
  lastAt: number;
  /** Last active segment index (0-based) */
  lastIndex: number;
  doneDictation: number[];
  doneCloze: number[];
  doneShadow?: number[];
  totalSegments?: number;
}

export type ShadowingProgressMap = Record<string, ShadowingLessonProgress>;

function uniqueIndices(list: unknown): number[] {
  if (!Array.isArray(list)) return [];
  const out = new Set<number>();
  for (const x of list) {
    if (typeof x === "number" && Number.isInteger(x) && x >= 0) out.add(x);
  }
  return [...out].sort((a, b) => a - b);
}

function normalizeEntry(raw: unknown): ShadowingLessonProgress | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const lastAt = typeof r.lastAt === "number" && Number.isFinite(r.lastAt) ? r.lastAt : 0;
  const lastIndex = typeof r.lastIndex === "number" && Number.isInteger(r.lastIndex) && r.lastIndex >= 0 ? r.lastIndex : 0;
  const doneDictation = uniqueIndices(r.doneDictation);
  const doneCloze = uniqueIndices(r.doneCloze);
  const doneShadow = uniqueIndices(r.doneShadow);
  const totalSegments =
    typeof r.totalSegments === "number" && Number.isInteger(r.totalSegments) && r.totalSegments > 0
      ? r.totalSegments
      : undefined;
  return {
    lastAt,
    lastIndex,
    doneDictation,
    doneCloze,
    ...(doneShadow.length > 0 ? { doneShadow } : {}),
    ...(totalSegments ? { totalSegments } : {}),
  };
}

export function getAllShadowingProgress(): ShadowingProgressMap {
  try {
    const parsed = JSON.parse(localStorage.getItem(SHADOWING_PROGRESS_KEY) || "{}") as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: ShadowingProgressMap = {};
    for (const [id, entry] of Object.entries(parsed)) {
      const normalized = normalizeEntry(entry);
      if (normalized) out[id] = normalized;
    }
    return out;
  } catch {
    return {};
  }
}

export function getShadowingLessonProgress(lessonId: string): ShadowingLessonProgress | null {
  return getAllShadowingProgress()[lessonId] ?? null;
}

function writeAll(map: ShadowingProgressMap): void {
  try {
    localStorage.setItem(SHADOWING_PROGRESS_KEY, JSON.stringify(map));
    persistKeyNow(SHADOWING_PROGRESS_KEY);
    window.dispatchEvent(new CustomEvent(SHADOWING_UPDATED_EVENT));
  } catch {}
}

function ensureEntry(map: ShadowingProgressMap, lessonId: string, totalSegments?: number): ShadowingLessonProgress {
  const prev = map[lessonId];
  if (prev) {
    return {
      ...prev,
      totalSegments: totalSegments && totalSegments > 0 ? totalSegments : prev.totalSegments,
    };
  }
  return {
    lastAt: 0,
    lastIndex: 0,
    doneDictation: [],
    doneCloze: [],
    ...(totalSegments && totalSegments > 0 ? { totalSegments } : {}),
  };
}

/** Save the learner's latest segment position inside a shadowing video. */
export function recordShadowingPosition(
  lessonId: string,
  segmentIndex: number,
  totalSegments: number,
  now = Date.now()
): ShadowingLessonProgress {
  const map = getAllShadowingProgress();
  const safeIndex = Math.max(0, Math.floor(segmentIndex));
  const entry = ensureEntry(map, lessonId, totalSegments);
  entry.lastIndex = safeIndex;
  entry.lastAt = Math.max(entry.lastAt, now);
  map[lessonId] = entry;
  writeAll(map);
  return entry;
}

/** Record completion of one segment in dictation, cloze, or shadowing mic check. */
export function recordShadowingSegmentDone(
  lessonId: string,
  kind: "dictation" | "cloze" | "shadow",
  segmentIndex: number,
  totalSegments: number,
  now = Date.now()
): ShadowingLessonProgress {
  const map = getAllShadowingProgress();
  const safeIndex = Math.max(0, Math.floor(segmentIndex));
  const entry = ensureEntry(map, lessonId, totalSegments);
  const key = kind === "dictation" ? "doneDictation" : kind === "cloze" ? "doneCloze" : "doneShadow";
  const current = new Set(entry[key] ?? []);
  current.add(safeIndex);
  entry[key] = [...current].sort((a, b) => a - b);
  entry.lastIndex = Math.max(entry.lastIndex, safeIndex);
  entry.lastAt = Math.max(entry.lastAt, now);
  map[lessonId] = entry;
  writeAll(map);
  return entry;
}

export function countPracticedSegments(entry: ShadowingLessonProgress | undefined): number {
  if (!entry) return 0;
  return new Set([...entry.doneDictation, ...entry.doneCloze, ...(entry.doneShadow ?? [])]).size;
}

export function isShadowingLessonComplete(entry: ShadowingLessonProgress | undefined, count: number): boolean {
  if (!entry || count <= 0) return false;
  return countPracticedSegments(entry) >= count;
}

/** Short Vietnamese progress badge for a lesson card on the list screen. */
export function describeShadowingProgress(entry: ShadowingLessonProgress | undefined, count: number): string | null {
  if (!entry) return null;
  const practiced = countPracticedSegments(entry);
  if (practiced > 0 && count > 0 && practiced >= count) return "Đã hoàn thành";
  if (practiced > 0) return `Đã luyện ${practiced}/${Math.max(practiced, count)} câu`;
  if (entry.lastIndex > 0) return `Đang xem câu ${entry.lastIndex + 1}`;
  return null;
}

/**
 * Picks 1 lesson to suggest next on the Shadowing screen (#27):
 * 1) Most recently started but not yet finished lesson in `level` (if any),
 * 2) Otherwise the shortest unstarted lesson in `level` (preferring `hasVi: true`).
 */
export function pickNextShadowingLesson<
  T extends { id: string; level: string; duration: number; count: number; hasVi?: boolean },
>(entries: readonly T[], progress: ShadowingProgressMap, level?: string): { entry: T; inProgress: boolean } | null {
  const pool = level ? entries.filter((e) => e.level === level) : [...entries];
  if (pool.length === 0) return null;

  const inProgress = pool
    .filter((e) => {
      const p = progress[e.id];
      if (!p) return false;
      const started = p.lastIndex > 0 || countPracticedSegments(p) > 0;
      return started && !isShadowingLessonComplete(p, e.count);
    })
    .sort((a, b) => (progress[b.id]?.lastAt ?? 0) - (progress[a.id]?.lastAt ?? 0));

  if (inProgress.length > 0) {
    return { entry: inProgress[0], inProgress: true };
  }

  const unstarted = pool
    .filter((e) => !isShadowingLessonComplete(progress[e.id], e.count))
    .sort((a, b) => Number(Boolean(b.hasVi)) - Number(Boolean(a.hasVi)) || a.duration - b.duration);

  return unstarted.length > 0 ? { entry: unstarted[0], inProgress: false } : null;
}
