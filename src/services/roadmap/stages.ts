import { fillPattern, type Pattern, type PatternGoal, type PatternLevel } from "@/types/pattern";

/** "Lộ trình nói": the sentence patterns of a level as a path of stages, one topic per stage */

export type RoadmapGoal = PatternGoal | "all";

/** The goals a learner picks from (the first run, the speaking tab) */
export const GOALS: RoadmapGoal[] = ["travel", "work", "daily", "social"];
export const GOAL_HINT: Record<RoadmapGoal, string> = {
  travel: "Gọi món, hỏi đường, mua vé, khách sạn",
  work: "Giới thiệu, nghề nghiệp, giờ giấc, nhờ giúp",
  daily: "Ăn uống, mua sắm, sức khỏe, sở thích",
  social: "Chào hỏi, gia đình, cảm xúc, rủ rê",
  all: "",
};

export const GOAL_LABEL: Record<RoadmapGoal, string> = {
  travel: "Du lịch",
  work: "Đi làm",
  daily: "Đời sống hằng ngày",
  social: "Kết bạn, giao lưu",
  all: "Tất cả chủ đề",
};

/** The conversation of each topic (all of them are in src/data/situations); A1 has one for every topic, the other levels for most */
export const STAGE_CONVERSATION: Record<string, string> = {
  "greetings-introductions": "introduce-yourself",
  family: "talking-about-family-a1",
  "personal-info": "birthday-date-a1",
  "food-drink-ordering": "cafe-order",
  "food-likes": "cooking-rice-with-grandma-a1",
  "shopping-prices": "price-of-shoes-a1",
  "directions-places": "ask-direction",
  transport: "bus-to-the-park-a1",
  "travel-tickets": "buying-a-train-ticket-a1",
  "time-dates": "telling-the-time-a1",
  weather: "talking-about-weather-a1",
  "daily-routine": "morning-routine-a1",
  "health-body": "toothache-at-dentist-a1",
  feelings: "stomachache-at-home-a1",
  "emergency-help": "ask-for-help",
  "home-things": "describing-my-house-a1",
  "clothes-colors": "buying-a-shirt-a1",
  "hobbies-free-time": "football-on-sunday-a1",
  "jobs-work": "what-do-you-do-a1",
  "school-study": "first-day-at-school-a1",
  "phone-internet": "phone-battery-low-a1",
  "plans-invitations": "visiting-a-friend-home-a1",
  "asking-for-help-repeating": "asking-the-teacher-a1",
  "hotel-accommodation": "hotel-check-in-a1",
  // A2 (a stage without a conversation simply has no conversation part)
  "a2-past-weekend": "bike-ride-to-the-lake-a2",
  "a2-past-trips": "beach-trip-story-a2",
  "a2-future-plans": "new-year-plans-a2",
  "a2-work-intro": "daily-standup",
  "a2-work-schedule": "online-meeting",
  "a2-work-requests": "ask-colleague",
  "a2-phone-calls": "dentist-appointment-by-phone-a2",
  "a2-doctor-health": "seeing-the-doctor-with-fever-a2",
  "a2-pharmacy": "pharmacy-a2",
  "a2-bank-post": "opening-a-bank-account-a2",
  "a2-restaurant-requests": "ordering-pizza-delivery-a2",
  "a2-shopping-compare": "buying-a-gift-for-mom-a2",
  "a2-returns-complaints": "returning-shoes-a2",
  "a2-travel-booking": "booking-a-taxi-to-the-airport-a2",
  "a2-airport-hotel": "airport-check-in-a2",
  "a2-opinions": "talking-about-a-film-a2",
  "a2-likes-reasons": "favorite-music-a2",
  "a2-describing": "describing-my-family-a2",
  "a2-invitations": "invitation-to-birthday-party-a2",
  "a2-experiences": "talking-about-hobbies-a2",
  "a2-home-neighbors": "meeting-a-new-neighbor-a2",
  "a2-emails-messages": "changing-a-doctor-appointment-a2",
  "a2-workplace-problems": "order-has-not-arrived-a2",
  "a2-detailed-directions": "lost-bag-on-the-train-a2",
  // B1
  "b1-past-stories": "coffee-break-hiking-chat-b1",
  "b1-advice": "advice-about-studying-abroad-b1",
  "b1-suggestions": "planning-a-study-group-b1",
  "b1-preferences": "choosing-an-evening-course-b1",
  "b1-job-interview": "job-interview-strengths-b1",
  "b1-meetings": "deciding-which-task-first-b1",
  "b1-presentations": "practicing-a-short-presentation-b1",
  "b1-reports-updates": "correcting-a-report-mistake-b1",
  "b1-deadlines": "asking-for-a-longer-deadline-b1",
  "b1-customer-service": "returning-a-faulty-blender-b1",
  "b1-travel-problems": "flight-delayed-at-the-airport-b1",
  "b1-renting-booking": "wrong-hotel-booking-b1",
  "b1-opinions-reasons": "discussing-a-bus-lane-in-the-news-b1",
  "b1-agree-disagree": "disagreeing-about-a-launch-date-b1",
  "b1-reporting-speech": "taking-a-phone-message-b1",
  "b1-conditionals": "thinking-about-a-job-offer-b1",
  "b1-health-lifestyle": "doctor-visit-for-a-headache-b1",
  "b1-technology": "fixing-a-projector-before-a-talk-b1",
  "b1-feelings-reactions": "talking-about-a-mystery-novel-b1",
  "b1-plans-hopes": "organizing-a-farewell-party-b1",
  "b1-polite-questions": "asking-to-work-from-home-b1",
  "b1-used-to": "welcoming-a-new-colleague-b1",
  "b1-life-changes": "asking-for-a-reference-letter-b1",
  "b1-tourist-info": "reporting-lost-luggage-b1",
  // B2
  "b2-speculating-past": "clearing-up-a-noisy-night-misunderstanding-b2",
  "b2-regrets": "missing-a-dinner-because-of-a-misunderstanding-b2",
  "b2-third-conditional": "apologizing-for-missing-a-birthday-b2",
  "b2-hypotheticals": "considering-a-career-change-to-teaching-b2",
  "b2-arguing-a-point": "debating-ai-tools-in-classrooms-b2",
  "b2-contrasting": "choosing-between-city-and-countryside-life-b2",
  "b2-emphasis": "pitching-a-new-idea-b2",
  "b2-hedging": "hedging-opinions-on-teen-social-media-ban-b2",
  "b2-persuading": "persuading-a-tired-friend-to-exercise-b2",
  "b2-negotiating": "negotiating-a-deadline-b2",
  "b2-giving-feedback": "giving-feedback-to-a-colleague-b2",
  "b2-solving-problems": "resolving-a-conflict-with-a-colleague-b2",
  "b2-running-meetings": "project-status-update-b2",
  "b2-formal-emails": "client-call-about-a-delay-b2",
  "b2-it-is-said": "spotting-a-fake-news-headline-b2",
  "b2-having-things-done": "delegating-tasks-to-a-teammate-b2",
  "b2-complaining": "handling-a-refund-complaint-b2",
  "b2-trouble-abroad": "culture-shock-about-tipping-abroad-b2",
  "b2-small-talk": "welcoming-a-visiting-client-b2",
  "b2-storytelling": "telling-a-lost-luggage-travel-story-b2",
  "b2-predicting": "debating-whether-to-buy-an-electric-car-b2",
  "b2-cause-effect": "explaining-a-budget-overrun-b2",
  "b2-trends": "radio-debate-on-a-four-day-school-week-b2",
  "b2-declining-politely": "declining-an-invitation-politely-b2",
  // C1
  "c1-nuanced-opinions": "media-interview-on-regulating-social-media-c1",
  "c1-conceding": "debating-universal-basic-income-c1",
  "c1-inversion": "pitching-to-investors-c1",
  "c1-advanced-conditionals": "post-mortem-after-a-failed-launch-c1",
  "c1-reporting-verbs": "responding-to-a-data-breach-c1",
  "c1-diplomatic-disagreement": "disagreeing-about-ai-ethics-c1",
  "c1-speculating-future": "strategy-meeting-on-market-entry-c1",
  "c1-generalising": "living-between-two-cultures-c1",
  "c1-signposting": "qa-after-a-keynote-talk-c1",
  "c1-cleft-sentences": "defending-a-department-budget-c1",
  "c1-constructive-criticism": "giving-constructive-criticism-c1",
  "c1-past-criticism": "reflecting-on-life-regrets-with-an-old-friend-c1",
  "c1-probability": "answering-board-questions-on-results-c1",
  "c1-feelings": "accepting-a-compliment-gracefully-c1",
  "c1-pros-cons": "debating-children-and-screen-time-c1",
  "c1-summarising": "annual-performance-review-c1",
  "c1-euphemism": "delivering-a-redundancy-notice-c1",
  "c1-tough-questions": "handling-an-escalated-client-complaint-c1",
  "c1-doubt-certainty": "reporting-inflated-sales-figures-c1",
  "c1-strong-emphasis": "negotiating-a-contract-renewal-c1",
  "c1-narrative-inversion": "book-club-debating-a-novels-ending-c1",
  "c1-formal-register": "disclosing-a-conflict-of-interest-c1",
  "c1-idioms-work": "coaching-a-manager-to-delegate-c1",
  "c1-hypothetical-past-present": "countering-a-senior-offer-c1",
};

/** Minutes each part of a stage takes (an estimate, used to fit a day to the minutes the learner chose) */
export const MINUTES = { learn: 2, substitute: 2, tiles: 2, rapid: 1.5, test: 3, conversation: 4 } as const;

/** Number of stage patterns worked on in parallel per day given speaking minutes in the daily budget */
export function patternsPerDayForMinutes(speakingMinutes: number): number {
  if (speakingMinutes < 10) return 2;
  if (speakingMinutes < 20) return 3;
  return 4;
}
/** The stage that always comes first: you have to say who you are before anything else */
const FIRST_TOPIC = "greetings-introductions";
const SKIP_WORDS = new Set(["a", "an", "the", "some", "any", "my", "your", "this", "that", "these", "those"]);

export interface StageWord {
  word: string;
  en?: string;
  vi?: string;
}

export interface Stage {
  /** The topic slug (topics of a level above A1 start with the level: "a2-past-trips") */
  id: string;
  level: PatternLevel;
  title: string;
  patterns: Pattern[];
  /** The words of the blanks of this stage, to meet again in its sentences */
  words: string[];
  /** Unique stage words paired with their first filled pattern sentence + Vietnamese meaning (#35) */
  wordContexts?: StageWord[];
  conversationId?: string;
  /** About how long the whole stage takes, in minutes */
  minutes: number;
}

/** How well a topic fits a goal: the share of its patterns tagged with it, then how many */
function fit(patterns: readonly Pattern[], goal: PatternGoal): [number, number] {
  const n = patterns.filter((p) => p.goals.includes(goal)).length;
  return [n / patterns.length, n];
}

/** The stages of a level for a goal: greetings first, then the topics that serve the goal best (all of them, in file order, for "all") */
export function buildStages(patterns: readonly Pattern[], goal: RoadmapGoal): Stage[] {
  const byTopic = new Map<string, Pattern[]>();
  for (const p of patterns) byTopic.set(p.topic, [...(byTopic.get(p.topic) ?? []), p]);
  let topics = [...byTopic.entries()];
  if (goal !== "all") {
    const rank = (list: Pattern[]) => fit(list, goal);
    topics = topics
      .map((t, i) => ({ t, i }))
      .sort((a, b) => {
        if (a.t[0] === FIRST_TOPIC) return -1;
        if (b.t[0] === FIRST_TOPIC) return 1;
        const [ra, na] = rank(a.t[1]);
        const [rb, nb] = rank(b.t[1]);
        return rb - ra || nb - na || a.i - b.i;
      })
      .map((x) => x.t);
  }
  return topics.map(([topic, list]) => {
    const contextByWord = new Map<string, StageWord>();
    for (const p of list) {
      for (const s of p.slots) {
        const filled = fillPattern(p, s);
        for (const w of s.en.toLowerCase().match(/[a-z']+/g) ?? []) {
          if (SKIP_WORDS.has(w) || contextByWord.has(w)) continue;
          contextByWord.set(w, { word: w, en: filled.en, vi: filled.vi });
        }
      }
    }
    const wordContexts = [...contextByWord.values()];
    const words = wordContexts.map((wc) => wc.word);
    const minutes = (list.length * (MINUTES.learn + MINUTES.substitute + MINUTES.tiles + MINUTES.rapid) + MINUTES.test + MINUTES.conversation) * 1.2;
    return { id: topic, level: list[0].level, title: list[0].topic_vi, patterns: list, words, wordContexts, conversationId: STAGE_CONVERSATION[topic], minutes: Math.round(minutes) };
  });
}

/**
 * The whole path: the stages of each level in turn, each level ordered for the goal. It starts at `fromLevel` (the
 * lowest level the learner studies; A1 when not given); when there are no sentences at that level yet, it starts at
 * the highest level there is.
 */
export function buildPathStages(patterns: readonly Pattern[], goal: RoadmapGoal, fromLevel?: string | null): Stage[] {
  const levels = [...new Set(patterns.map((p) => p.level))].sort();
  const at = fromLevel ? levels.findIndex((l) => l >= fromLevel) : 0;
  return levels.slice(at === -1 ? levels.length - 1 : at).flatMap((level) => buildStages(patterns.filter((p) => p.level === level), goal));
}

export const FAST_TRACK_WEEKS = 12;
export const FAST_TRACK_SITUATIONS = 24;

/**
 * The calendar week of the fast track (1 = the first 7 days from `startDay`, "YYYY-MM-DD" local). It is the time
 * that passed, not the work done: a learner behind the 2-stages-a-week pace sees it ("Tuần 6/12 · 6/24").
 */
export function fastTrackWeek(startDay: string | null, now: Date = new Date()): number {
  const m = startDay ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDay) : null;
  if (!m) return 1;
  const start = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  // Rounded: a day with a daylight-saving change is not exactly 24 hours
  const days = Math.round((today.getTime() - start.getTime()) / 86_400_000);
  return Math.max(1, Math.floor(days / 7) + 1);
}

/**
 * Honest fast-track progress shown instead of month ETAs (e.g. "Tuần 3/12 · 6/24 tình huống"). `spokenStages`: the
 * stages finished by speaking them (skipped ones are not situations the learner has said). Past week 12 the week goes
 * on counting ("Tuần 14 · 20/24 tình huống") rather than pretending the 12 weeks are not over.
 */
export function fastTrackProgress(
  spokenStages: number,
  week = 1
): {
  week: number;
  totalWeeks: number;
  done: number;
  totalSituations: number;
  label: string;
} {
  const done = Math.max(0, Math.min(FAST_TRACK_SITUATIONS, Math.floor(spokenStages)));
  const w = Math.max(1, Math.floor(week));
  const weekText = w <= FAST_TRACK_WEEKS ? `Tuần ${w}/${FAST_TRACK_WEEKS}` : `Tuần ${w}`;
  return {
    week: w,
    totalWeeks: FAST_TRACK_WEEKS,
    done,
    totalSituations: FAST_TRACK_SITUATIONS,
    label: `${weekText} · ${done}/${FAST_TRACK_SITUATIONS} tình huống`,
  };
}

/**
 * Days to finish `stages` at `minutesPerDay`: what the minutes allow, and never fewer than the pace of the path
 * (each pattern batch spans 3 days; test + conversation finish on day 3 when the budget fits, otherwise +1 day).
 */
export const estimateDays = (stages: readonly Stage[], minutesPerDay: number): number => {
  const byMinutes = Math.ceil(stages.reduce((a, s) => a + s.minutes, 0) / Math.max(1, minutesPerDay));
  const perDay = patternsPerDayForMinutes(minutesPerDay);
  const sameDayFinish = minutesPerDay >= perDay * MINUTES.rapid + MINUTES.test + MINUTES.conversation;
  const byPace = stages.reduce((a, s) => a + Math.ceil(s.patterns.length / perDay) * 3 + (sameDayFinish ? 0 : 1), 0);
  return Math.max(byMinutes, byPace);
};
