/**
 * "Có thể nói" progress summary for AnalyticsView (#42):
 * Combines fluent situations (`talk/progress`), mastered sentence patterns (`patterns/progress`),
 * finished speaking stages (`roadmap/state`), and mastered IPA sounds (`pronunciationMastery`),
 * formatted as concrete CEFR "Tôi có thể..." statements with a desktop fallback when ASR isn't active.
 */
import { allSituations } from "@/data/situations";
import { PATTERNS } from "@/data/patterns";
import { PHONEME_LESSONS } from "@/data/phonemes";
import { allPatternStates, STEPS } from "./patterns/progress";
import { getLineProgress, getSituationProgress, summarize } from "./talk/progress";
import { buildStages } from "./roadmap/stages";
import { getRoadmap, isFinished } from "./roadmap/state";
import { DAY_ONE_CANDO_STATEMENT, isDayOneQuickWinDone } from "./roadmap/words";
import { getMastery, summarizeMastery } from "./pronunciationMastery";
import { getPronunciationProgress, isLessonPassed } from "./pronunciation";
import { asrAvailable } from "./pronunciationCheck";
import type { Situation, SituationGroup } from "@/types/situation";

export interface CanDoStatement {
  id: string;
  cefr: string;
  statement: string;
  source: "situation" | "stage";
  topic: SituationGroup | "patterns";
}

export interface SpeakingProgressSummary {
  /** Whether on-device speech recognition is active (Android/Web Speech); false on desktop */
  micAvailable: boolean;
  /** Situations spoken fluently (`ok > 0` on all lines + run finished), or completed via typing/tiles on desktop */
  situationsFluent: number;
  situationsTotal: number;
  patternsMastered: number;
  patternsTotal: number;
  soundsMastered: number;
  soundsPassed: number;
  soundsTotal: number;
  topics: Array<{
    group: SituationGroup;
    label: string;
    done: number;
    total: number;
  }>;
  canDo: CanDoStatement[];
}

const CEFR_RANK: Record<string, number> = { A1: 1, A2: 2, B1: 3, B2: 4, C1: 5, C2: 6 };

/** Turns a situation `goal_vi` or stage title into a natural Vietnamese "Tôi có thể..." sentence. */
export function formatCanDoStatement(raw: string): string {
  const clean = raw.trim().replace(/[.。]+$/, "");
  if (!clean) return "";
  if (/^tôi có thể(?:\s|$)/iu.test(clean)) return clean;
  const lowered = clean.charAt(0).toLowerCase() + clean.slice(1);
  return `Tôi có thể ${lowered}`;
}

export function isSituationAchieved(
  situation: Situation,
  micAvailable: boolean
): boolean {
  const sum = summarize(situation);
  if (sum.status === "done") return true;
  if (micAvailable) return false;
  // On desktop (!asrAvailable), learners complete situations via tiles/typing + completed runs (#42)
  const prog = getSituationProgress(situation.id);
  if (prog.runs <= 0) return false;
  return situation.lines.every((l) => {
    const lp = getLineProgress(l.id);
    return lp.ok > 0 || (lp.built ?? 0) > 0;
  });
}

export function summarizeSpeakingProgress(
  options: { micAvailable?: boolean } = {}
): SpeakingProgressSummary {
  const micAvailable = options.micAvailable ?? asrAvailable();
  const situations = allSituations();
  const canDo: CanDoStatement[] = [];

  const topicStats: Record<SituationGroup, { label: string; done: number; total: number }> = {
    daily: { label: "Đời sống & Du lịch", done: 0, total: 0 },
    work: { label: "Công việc & Công sở", done: 0, total: 0 },
  };

  let situationsFluent = 0;
  for (const s of situations) {
    topicStats[s.group].total++;
    if (isSituationAchieved(s, micAvailable)) {
      situationsFluent++;
      topicStats[s.group].done++;
      const text = formatCanDoStatement(s.goal_vi || s.title_vi);
      if (text) {
        canDo.push({
          id: `sit:${s.id}`,
          cefr: s.cefr,
          statement: text,
          source: "situation",
          topic: s.group,
        });
      }
    }
  }

  const pStates = allPatternStates();
  const patternsMastered = PATTERNS.filter((p) => (pStates[p.id]?.step ?? 0) >= STEPS).length;

  if (isDayOneQuickWinDone() && !canDo.some((c) => c.statement === DAY_ONE_CANDO_STATEMENT)) {
    canDo.push({
      id: "day1:introduce-yourself",
      cefr: "A1",
      statement: DAY_ONE_CANDO_STATEMENT,
      source: "situation",
      topic: "daily",
    });
  }

  const roadmap = getRoadmap();
  const allStages = buildStages(PATTERNS, "all");
  for (const st of allStages) {
    if (isFinished(roadmap, st.id)) {
      const text = formatCanDoStatement(`giao tiếp trong tình huống ${st.title}`);
      canDo.push({
        id: `stage:${st.id}`,
        cefr: st.level,
        statement: text,
        source: "stage",
        topic: "patterns",
      });
    }
  }

  const mastery = getMastery();
  const pronProgress = getPronunciationProgress();
  let soundsMastered = 0;
  let soundsPassed = 0;
  for (const l of PHONEME_LESSONS) {
    if (isLessonPassed(pronProgress[l.id])) soundsPassed++;
    if (summarizeMastery(mastery[l.id], l.examples.length).level === "mastered") soundsMastered++;
  }

  // Show newest/highest CEFR achievements cleanly without duplicate phrasing
  canDo.sort((a, b) => (CEFR_RANK[b.cefr] ?? 0) - (CEFR_RANK[a.cefr] ?? 0));

  return {
    micAvailable,
    situationsFluent,
    situationsTotal: situations.length,
    patternsMastered,
    patternsTotal: PATTERNS.length,
    soundsMastered,
    soundsPassed,
    soundsTotal: PHONEME_LESSONS.length,
    topics: [
      { group: "daily", ...topicStats.daily },
      { group: "work", ...topicStats.work },
    ],
    canDo,
  };
}
