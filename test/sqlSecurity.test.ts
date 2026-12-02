import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const migration = (name: string) => readFileSync(path.resolve(__dirname, "../supabase/migrations", name), "utf8");

async function fullDatabase(): Promise<{ db: PGlite; setAuthUid: (uid: string | null) => Promise<void> }> {
  const g = globalThis as { window?: unknown };
  const saved = g.window;
  delete g.window;
  const db = new PGlite();
  try {
    await db.waitReady;
  } finally {
    g.window = saved;
  }

  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema if not exists auth;
    create table auth.users (
      id uuid primary key,
      raw_user_meta_data jsonb default '{}'::jsonb
    );
    create table auth.current_uid (id uuid);
    insert into auth.current_uid (id) values (null);
    create or replace function auth.uid() returns uuid language sql stable as $$
      select id from auth.current_uid limit 1
    $$;
    create schema if not exists vault;
    create table vault.decrypted_secrets (name text, decrypted_secret text);
    create schema if not exists net;
    create or replace function net.http_post(url text, headers jsonb, body jsonb) returns bigint
    language sql as $$ select 1::bigint $$;
  `);

  const files = [
    "0001_init.sql",
    "0002_standing.sql",
    "0003_avatar.sql",
    "0004_progress_merge.sql",
    "0005_xp_limits.sql",
    "0006_sync_scale.sql",
    "0007_focus_retention.sql",
    "0008_feedback.sql",
    "0009_client_errors.sql",
    "0010_web_push.sql",
    "0011_delete_account.sql",
    "0012_push_studied.sql",
    "0013_security_and_profile_guards.sql",
  ];
  for (const file of files) {
    let sql = migration(file);
    if (file === "0008_feedback.sql") {
      sql = sql.replace(/create extension if not exists pg_net;\s*/i, "");
    }
    await db.exec(sql);
  }

  return {
    db,
    setAuthUid: async (uid: string | null) => {
      await db.query("update auth.current_uid set id = $1", [uid]);
    },
  };
}

describe("0013_security_and_profile_guards.sql", () => {
  let db: PGlite;
  let setAuthUid: (uid: string | null) => Promise<void>;
  const uid1 = "11111111-1111-4111-8111-111111111111";

  beforeEach(async () => {
    const setup = await fullDatabase();
    db = setup.db;
    setAuthUid = setup.setAuthUid;
    await db.query("insert into auth.users (id, raw_user_meta_data) values ($1, $2::jsonb)", [
      uid1,
      JSON.stringify({ display_name: "Alice" }),
    ]);
  });

  it("ignores direct client updates to profiles.level while xp_push computes level from xp_daily", async () => {
    await setAuthUid(uid1);

    await db.query("update public.profiles set level = 30 where user_id = $1", [uid1]);
    const afterDirect = await db.query<{ level: number }>("select level from public.profiles where user_id = $1", [uid1]);
    expect(afterDirect.rows[0].level).toBe(1);

    const today = new Date().toISOString().slice(0, 10);
    await db.query("select public.xp_push($1::jsonb)", [
      JSON.stringify([{ device_id: "device-0001", day: today, xp: 350 }]),
    ]);
    const afterXpPush = await db.query<{ level: number }>("select level from public.profiles where user_id = $1", [uid1]);
    // 350 XP matches LEVEL_THRESHOLDS[3] (< 500) => level 4
    expect(afterXpPush.rows[0].level).toBe(4);

    // Client still cannot drop or spoof level higher after xp_push
    await db.query("update public.profiles set level = 25 where user_id = $1", [uid1]);
    const afterSpoof = await db.query<{ level: number }>("select level from public.profiles where user_id = $1", [uid1]);
    expect(afterSpoof.rows[0].level).toBe(4);

    expect((await db.query<{ lvl: number }>("select public.level_from_xp(0) as lvl")).rows[0].lvl).toBe(1);
    expect((await db.query<{ lvl: number }>("select public.level_from_xp(99) as lvl")).rows[0].lvl).toBe(1);
    expect((await db.query<{ lvl: number }>("select public.level_from_xp(100) as lvl")).rows[0].lvl).toBe(2);
    expect((await db.query<{ lvl: number }>("select public.level_from_xp(90000) as lvl")).rows[0].lvl).toBe(31);
  });

  it("guards profiles.streak with contiguous active XP days instead of arbitrary multi-year lookback", async () => {
    await setAuthUid(uid1);
    const today = new Date();
    const fmt = (offsetDays: number) => {
      const d = new Date(today.getTime() + offsetDays * 86400_000);
      return d.toISOString().slice(0, 10);
    };

    // Today + yesterday + 2 scattered days long ago (not contiguous)
    await db.query("select public.xp_push($1::jsonb)", [
      JSON.stringify([
        { device_id: "device-0001", day: fmt(0), xp: 20 },
        { device_id: "device-0001", day: fmt(-1), xp: 20 },
        { device_id: "device-0001", day: fmt(-100), xp: 20 },
        { device_id: "device-0001", day: fmt(-200), xp: 20 },
      ]),
    ]);

    await db.query("update public.profiles set streak = 10000 where user_id = $1", [uid1]);
    const row = await db.query<{ streak: number }>("select streak from public.profiles where user_id = $1", [uid1]);
    expect(row.rows[0].streak).toBe(2);
  });

  it("restricts push_subscriptions endpoints to known Web Push origins", async () => {
    const valid = [
      "https://fcm.googleapis.com/fcm/send/abc-123",
      "https://android.googleapis.com/gcm/send/abc-123",
      "https://updates.push.services.mozilla.com/wpush/v2/token",
      "https://wns2-sg2p.notify.windows.com/w/?token=abc",
      "https://web.push.apple.com/Q123",
    ];
    for (let i = 0; i < valid.length; i += 1) {
      await db.query("select public.save_push_subscription($1, $2, $3, $4, $5, $6)", [
        `device-${String(i + 1).padStart(4, "0")}`,
        valid[i],
        "p256dh-key-of-the-browser-000000",
        "auth-secret-0",
        ["20:00"],
        "Asia/Ho_Chi_Minh",
      ]);
    }

    const rejected = [
      "https://push.example.com/send/1",
      "https://169.254.169.254/latest/meta-data",
      "https://127.0.0.1:8080/internal",
      "https://fcm.googleapis.com@evil.com/fcm/send/x",
      "https://fcm.googleapis.com.evil.com/fcm/send/x",
      "http://fcm.googleapis.com/fcm/send/x",
    ];
    for (const bad of rejected) {
      await expect(
        db.query("select public.save_push_subscription($1, $2, $3, $4, $5, $6)", [
          "device-9999",
          bad,
          "p256dh-key-of-the-browser-000000",
          "auth-secret-0",
          ["20:00"],
          "Asia/Ho_Chi_Minh",
        ])
      ).rejects.toThrow(/push_invalid/);
    }
  });

  it("enforces per-user feedback and error quotas even when device_id rotates", async () => {
    await setAuthUid(uid1);

    for (let i = 0; i < 5; i += 1) {
      await db.query("select public.send_feedback($1, 'bug', 'msg', null, '{}'::jsonb)", [
        `rot-dev-${String(i).padStart(4, "0")}`,
      ]);
    }
    await expect(
      db.query("select public.send_feedback($1, 'bug', '6th', null, '{}'::jsonb)", ["rot-dev-9999"])
    ).rejects.toThrow(/feedback_limit/);

    for (let i = 0; i < 30; i += 1) {
      await db.query("select public.report_errors($1, $2::jsonb)", [
        `err-dev-${String(i).padStart(4, "0")}`,
        JSON.stringify([{ fingerprint: `fp-${i}`, message: "err" }]),
      ]);
    }
    // 31st error on a brand-new device_id is silently dropped for signed-in user
    await db.query("select public.report_errors($1, $2::jsonb)", [
      "err-dev-9999",
      JSON.stringify([{ fingerprint: "fp-overflow", message: "err" }]),
    ]);
    const errCount = await db.query<{ n: number }>("select count(*)::int as n from public.client_errors where user_id = $1", [uid1]);
    expect(errCount.rows[0].n).toBe(30);
  });

  it("keeps display_name_available working for anonymous sign-up and rate-limits enumeration", async () => {
    await setAuthUid(null);
    const taken = await db.query<{ ok: boolean }>("select public.display_name_available('Alice') as ok");
    expect(taken.rows[0].ok).toBe(false);
    const free = await db.query<{ ok: boolean }>("select public.display_name_available('Bobbie') as ok");
    expect(free.rows[0].ok).toBe(true);

    // When request.headers carries a client IP, more than 30 calls/min hits rate_limited
    await db.query("select set_config('request.headers', $1, false)", [
      JSON.stringify({ "x-forwarded-for": "203.0.113.5" }),
    ]);
    for (let i = 0; i < 30; i += 1) {
      await db.query("select public.display_name_available($1)", [`User_${i}`]);
    }
    await expect(db.query("select public.display_name_available('User_31')")).rejects.toThrow(/rate_limited/);
  });
});
