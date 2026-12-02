/**
 * Switching to the bundled vocabulary deck: every word learnt before, with its cards and review history,
 * is deleted and the learner starts again from A1 (their choice when the deck was introduced). Grammar,
 * pronunciation, settings, streak, XP and badges are kept.
 */
import { getDatabase } from "./db";
import { WORD_KEY_SQL } from "./sync/keys";

/** Once set, the device is on the Oxford deck and must never be forced through legacy reset again */
export const VOCAB_DECK_MIGRATED_KEY = "myenglish_vocab_deck_migrated_v1";

/** localStorage keys that describe the old words (cleared in app_kv too, or the startup restore brings them back) */
const VOCAB_KEYS = [
  "myenglish_mnemonics_v1",
  "myenglish_starter_decks_v1",
  "myenglish_pending_requeue_attempts_v1",
  "myenglish_first_try_total_v1",
  // FSRS weights fitted to the old review history
  "myenglish_fsrs_weights_v1",
  "myenglish_study_levels_v1",
  // Deck words pulled in early ("Học sớm"): they point at words that were just deleted
  "myenglish_picked_words_v1",
];

export async function markVocabDeckMigrated(): Promise<void> {
  try {
    localStorage.setItem(VOCAB_DECK_MIGRATED_KEY, "1");
  } catch {}
  try {
    const db = await getDatabase();
    await db.execute(`INSERT OR REPLACE INTO app_kv (key, value) VALUES ($1, $2)`, [VOCAB_DECK_MIGRATED_KEY, "1"]);
  } catch {}
}

/**
 * Words from before the deck (legacy, no catalog entry and not added from the extended dictionary):
 * the learner must go through the switch first, unless the device was already migrated / on the Oxford deck.
 */
export async function needsVocabMigration(): Promise<boolean> {
  try {
    if (typeof localStorage !== "undefined" && localStorage.getItem(VOCAB_DECK_MIGRATED_KEY) === "1") {
      return false;
    }
  } catch {}

  const db = await getDatabase();
  const flagRows = await db
    .select<Array<{ value: string }>>(`SELECT value FROM app_kv WHERE key = $1 LIMIT 1`, [VOCAB_DECK_MIGRATED_KEY])
    .catch(() => []);
  if (flagRows[0]?.value === "1") {
    try {
      localStorage.setItem(VOCAB_DECK_MIGRATED_KEY, "1");
    } catch {}
    return false;
  }

  // Device already has Oxford deck words or chose study levels -> already on the Oxford deck (don't wipe)
  const hasLevels = (() => {
    try {
      return typeof localStorage !== "undefined" && localStorage.getItem("myenglish_study_levels_v1") !== null;
    } catch {
      return false;
    }
  })();
  const deckRows = await db.select<Array<{ n: number }>>(`SELECT COUNT(*) AS n FROM words WHERE catalog_id IS NOT NULL`);
  if (hasLevels || Number(deckRows[0]?.n ?? 0) > 0) {
    await markVocabDeckMigrated();
    return false;
  }

  const rows = await db.select<Array<{ n: number }>>(
    `SELECT COUNT(*) AS n FROM words w
     WHERE w.catalog_id IS NULL
       AND (w.origin IS NULL OR w.origin = 'legacy')
       AND NOT EXISTS (SELECT 1 FROM examples e WHERE e.word_id = w.id AND e.source = 'dictionary')`
  );
  return Number(rows[0]?.n ?? 0) > 0;
}

export async function resetVocabulary(): Promise<void> {
  const db = await getDatabase();
  await db
    .execute(
      `INSERT INTO sync_tombstones (kind, key, at)
       SELECT 'word', ${WORD_KEY_SQL}, $1 FROM words w WHERE w.catalog_id IS NULL
       ON CONFLICT(kind, key) DO UPDATE SET at = excluded.at`,
      [new Date().toISOString()]
    )
    .catch(() => {});
  for (const sql of [
    `DELETE FROM review_logs`,
    `DELETE FROM srs_production`,
    `DELETE FROM srs_reviews`,
    `DELETE FROM examples`,
    `DELETE FROM words`,
    `DELETE FROM learning_events WHERE word_id IS NOT NULL OR type IN ('mastered', 'pretest', 'encounter', 'known')`,
    `UPDATE mistakes SET word_id = NULL WHERE word_id IS NOT NULL`,
  ]) {
    await db.execute(sql);
  }
  await db.execute(`DELETE FROM app_kv WHERE key IN (${VOCAB_KEYS.map((_, i) => `$${i + 1}`).join(", ")})`, VOCAB_KEYS);
  for (const key of VOCAB_KEYS) {
    try {
      localStorage.removeItem(key);
    } catch {}
  }
  await markVocabDeckMigrated();
}
