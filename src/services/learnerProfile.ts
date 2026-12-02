/**
 * Who the learner is, beyond the CEFR level: settings that make the app fit an absolute beginner.
 *  - foundation mode ("A0 — mất gốc"): foundation grammar first, only function words
 *    count as already known in the reader, recall (typing) starts later
 *  - simple mode: no scheduling jargon (FSRS, S/D, leech), Vietnamese labels, fewer choices on screen
 *  - interface scale: bigger text for the main window
 * Kept in localStorage (mirrored to SQLite by storageBackup like every "myenglish_" key).
 */
import { persistKeyNow } from "./storageBackup";

const FOUNDATION_KEY = "myenglish_foundation_mode_v1";
const SIMPLE_KEY = "myenglish_simple_mode_v1";
const TRACK_KEY = "myenglish_learning_track_v1";
const FAST_INVITE_DISMISSED_KEY = "myenglish_fast_track_invite_dismissed_v1";
/** Local day ("YYYY-MM-DD") the learner (last) entered the fast track: "Tuần x/12" counts from it */
const FAST_START_KEY = "myenglish_fast_track_started_v1";
const SCALE_KEY = "myenglish_ui_scale_v1";
/** The level the learner chose (userProficiency reads and writes it; defined here to keep this module light) */
export const LEVEL_OVERRIDE_KEY = "myenglish_user_cefr_override_v1";

export type LearningTrack = "fast" | "full";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
    persistKeyNow(key);
    window.dispatchEvent(new CustomEvent("myenglish-profile-updated"));
  } catch {}
}

/** The level the learner chose (A1…C1), or null */
export function chosenLevel(): string | null {
  return read(LEVEL_OVERRIDE_KEY);
}

export function isFoundationMode(): boolean {
  return read(FOUNDATION_KEY) === "1";
}

export function setFoundationMode(on: boolean): void {
  write(FOUNDATION_KEY, on ? "1" : "0");
}

/** Beginners: foundation mode, or a chosen level of A1/A2, or no level at all */
export function isBeginner(): boolean {
  const level = chosenLevel();
  return isFoundationMode() || level === null || level === "A1" || level === "A2";
}

/** The learner's own choice when they made one; otherwise on for beginners */
export function isSimpleMode(): boolean {
  const stored = read(SIMPLE_KEY);
  if (stored === "1" || stored === "0") return stored === "1";
  return isBeginner();
}

export function setSimpleMode(on: boolean): void {
  write(SIMPLE_KEY, on ? "1" : "0");
}

/**
 * Learning track: "fast" (12-week spoken communication focus) or "full" (complete curriculum).
 * Existing learners who upgraded before this key existed stay on "full" until they opt in.
 */
export function getLearningTrack(): LearningTrack {
  return read(TRACK_KEY) === "fast" ? "fast" : "full";
}

export function isFastTrack(): boolean {
  return getLearningTrack() === "fast";
}

function localDay(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function setLearningTrack(track: LearningTrack, now: Date = new Date()): void {
  // Entering the fast track (from "full", or for the first time) starts its 12 weeks today
  if (track === "fast" && getLearningTrack() !== "fast") write(FAST_START_KEY, localDay(now));
  write(TRACK_KEY, track);
}

/**
 * The day the fast track started, or null on the full track. A fast-track learner from before this was recorded
 * starts counting today (saved quietly: no profile event, so it can be called while rendering).
 */
export function getFastTrackStartDay(now: Date = new Date()): string | null {
  if (getLearningTrack() !== "fast") return null;
  const stored = read(FAST_START_KEY);
  if (stored && /^\d{4}-\d{2}-\d{2}$/.test(stored)) return stored;
  const day = localDay(now);
  try {
    localStorage.setItem(FAST_START_KEY, day);
    persistKeyNow(FAST_START_KEY);
  } catch {}
  return day;
}

/** Whether the learner explicitly chose a track (onboarding or settings), vs inheriting legacy "full" */
export function hasChosenLearningTrack(): boolean {
  const stored = read(TRACK_KEY);
  return stored === "fast" || stored === "full";
}

export function isFastInviteDismissed(): boolean {
  return read(FAST_INVITE_DISMISSED_KEY) === "1";
}

export function dismissFastInvite(): void {
  write(FAST_INVITE_DISMISSED_KEY, "1");
}

/** Show the one-time upgrade invite on Today only for legacy users still on implicit "full" */
export function shouldShowFastTrackInvite(onboardingDone: boolean): boolean {
  if (!onboardingDone) return false;
  if (getLearningTrack() === "fast") return false;
  if (hasChosenLearningTrack()) return false;
  return !isFastInviteDismissed();
}

/** Recognition stability (days) a word needs before its typing (recall) drill starts */
export function productionUnlockDays(): number {
  return isFoundationMode() ? 7 : 3;
}

export const UI_SCALES = [1, 1.1, 1.25] as const;
export type UiScale = (typeof UI_SCALES)[number];

export function getUiScale(): UiScale {
  const n = Number(read(SCALE_KEY));
  return (UI_SCALES as readonly number[]).includes(n) ? (n as UiScale) : 1;
}

/** Changed from Settings, which is in the main window: apply right away */
export function setUiScale(scale: UiScale): void {
  write(SCALE_KEY, String(scale));
  applyUiScale();
}

/**
 * Bigger text for the main window. Most labels use fixed pixel sizes (text-[11px]), which a root font
 * size would not change, so the whole page is zoomed instead (WebKit and WebView2 both support `zoom`).
 * The main window must size itself with percentages (html, body, #root at height 100%, then h-full), never
 * with 100vh / h-screen: under zoom, 100vh is the window height times the scale and the bottom gets cut off.
 */
export function applyUiScale(): void {
  try {
    const scale = getUiScale();
    (document.documentElement.style as CSSStyleDeclaration & { zoom: string }).zoom = scale === 1 ? "" : String(scale);
    // index.css sizes the web app with 100dvh only when the page is not zoomed (dvh grows with the zoom like vh)
    document.documentElement.classList.toggle("zoomed", scale !== 1);
  } catch {}
}
