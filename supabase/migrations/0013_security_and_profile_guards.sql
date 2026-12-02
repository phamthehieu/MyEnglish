-- MyEnglish: server-side profile guards (level & streak) and abuse/SSRF hardening.
-- Run once in the Supabase SQL editor (or `supabase db push`) after 0001-0012.
-- Backwards-compatible with <= v0.5.5 clients: UPDATE privileges on profiles.level remain granted,
-- while profiles_keep_level ignores arbitrary client level writes and xp_push recomputes level from xp_daily.

-- ---------------------------------------------------------------------------------------------
-- #4 Profile level computed on the server from xp_daily (matching src/services/smartReview.ts)
-- ---------------------------------------------------------------------------------------------
create or replace function public.level_from_xp(p_xp bigint) returns int
language sql immutable as $$
  with thresholds(lvl, max_xp) as (
    values
      (1, 100), (2, 200), (3, 350), (4, 500), (5, 700),
      (6, 1000), (7, 1400), (8, 1800), (9, 2200), (10, 2700),
      (11, 3300), (12, 4000), (13, 4800), (14, 5700), (15, 6700),
      (16, 7800), (17, 9000), (18, 10500), (19, 12500), (20, 15000),
      (21, 18000), (22, 22000), (23, 27000), (24, 33000), (25, 40000),
      (26, 48000), (27, 57000), (28, 67000), (29, 78000), (30, 90000)
  )
  select coalesce(
    (select lvl from thresholds where coalesce(p_xp, 0) < max_xp order by lvl limit 1),
    31
  );
$$;

-- Arbitrary client writes to profiles.level are silently ignored (old clients still send `level` without
-- failing sync); only xp_push (allow_level_write) and sync_clear (allow_level_reset) may change it.
create or replace function public.profiles_keep_level() returns trigger
language plpgsql as $$
begin
  if coalesce(current_setting('myenglish.allow_level_reset', true), '') = 'on' then
    return new;
  end if;
  if coalesce(current_setting('myenglish.allow_level_write', true), '') = 'on' then
    new.level := greatest(old.level, new.level);
    return new;
  end if;
  new.level := old.level;
  return new;
end $$;

drop trigger if exists profiles_keep_level on public.profiles;
create trigger profiles_keep_level before update on public.profiles
  for each row execute function public.profiles_keep_level();

create or replace function public.xp_push(p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  dev text;
  devices int;
  r record;
  cap int;
  other bigint;
  allowed int;
  n int := 0;
  touched int;
  total_xp bigint;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then
    raise exception 'batch must be an array of at most 2000 rows';
  end if;
  if jsonb_array_length(p_rows) = 0 then return 0; end if;

  -- One device per call (the app pushes its own ledger): the caps read the other devices' rows
  select min(e ->> 'device_id'), count(distinct e ->> 'device_id') into dev, devices from jsonb_array_elements(p_rows) e;
  if devices <> 1 or char_length(dev) not between 8 and 64 then
    raise exception 'a batch holds the rows of one device';
  end if;

  -- Pushes of one account run one at a time: each reads what the others wrote
  perform pg_advisory_xact_lock(hashtext('xp_push:' || uid::text));

  if not exists (select 1 from public.xp_daily x where x.user_id = uid and x.device_id = dev) then
    select count(distinct x.device_id) into devices from public.xp_daily x where x.user_id = uid;
    if devices >= 10 then
      raise exception 'device limit: this account already has XP from 10 devices' using errcode = 'P0001';
    end if;
  end if;

  for r in
    select (e ->> 'day')::date as d, greatest(0, (e ->> 'xp')::int) as xp from jsonb_array_elements(p_rows) e
  loop
    continue when r.d <> date '0001-01-01' and (r.d < date '2020-01-01' or r.d > current_date + 1);
    -- 5000 XP a day for the account; the opening balance (XP from before the first sync) 100,000 in all
    cap := case when r.d = date '0001-01-01' then 100000 else 5000 end;
    select coalesce(sum(x.xp), 0) into other
    from public.xp_daily x where x.user_id = uid and x.day = r.d and x.device_id <> dev;
    allowed := greatest(0, least(r.xp, cap - other));
    continue when allowed = 0;

    insert into public.xp_daily (user_id, device_id, day, xp, updated_at)
    values (uid, dev, r.d, allowed, now())
    on conflict (user_id, device_id, day) do update
      set xp = excluded.xp, updated_at = now()
      where public.xp_daily.day <> date '0001-01-01' and excluded.xp > public.xp_daily.xp;
    get diagnostics touched = row_count;
    n := n + touched;
  end loop;

  select coalesce(sum(x.xp), 0) into total_xp from public.xp_daily x where x.user_id = uid;
  perform set_config('myenglish.allow_level_write', 'on', true);
  update public.profiles
    set level = greatest(level, public.level_from_xp(total_xp)),
        updated_at = now()
    where user_id = uid;

  return n;
end $$;

revoke execute on function public.xp_push(jsonb) from public, anon;
grant execute on function public.xp_push(jsonb) to authenticated;

-- Index for O(active user days) contiguous streak walk
create index if not exists xp_daily_user_day on public.xp_daily (user_id, day desc) where xp > 0;

-- Walk contiguous recent XP days backwards instead of trusting `current_date - (new.streak + 4)`
create or replace function public.profiles_guard_streak() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  max_streak int := 0;
  prev_day date := null;
  misses int := 0;
  gap int;
  r record;
begin
  if new.streak is distinct from old.streak and new.streak > 0 then
    for r in
      select distinct x.day
      from public.xp_daily x
      where x.user_id = new.user_id
        and x.xp > 0
        and x.day >= date '2020-01-01'
        and x.day <= current_date + 1
      order by x.day desc
    loop
      if prev_day is null then
        -- Anchor must be near today (allows timezone offset + up to 2 freeze days)
        exit when r.day < current_date - 3;
        max_streak := 1;
        prev_day := r.day;
      else
        gap := (prev_day - r.day) - 1;
        -- At most 2 freeze days bridged per contiguous streak span
        exit when gap > 2 or (misses + gap) > 2;
        misses := misses + gap;
        max_streak := max_streak + 1;
        prev_day := r.day;
      end if;
    end loop;
    new.streak := least(new.streak, max_streak);
  end if;
  return new;
end $$;

drop trigger if exists profiles_guard_streak on public.profiles;
create trigger profiles_guard_streak before update of streak on public.profiles
  for each row execute function public.profiles_guard_streak();

-- ---------------------------------------------------------------------------------------------
-- #5 Abuse & SSRF protections (Web Push endpoint allowlist, auth.uid() rate limits, name check throttle)
-- ---------------------------------------------------------------------------------------------
create or replace function public.push_endpoint_ok(p_endpoint text) returns boolean
language sql immutable as $$
  select p_endpoint is not null
    and char_length(p_endpoint) <= 1000
    and p_endpoint !~ '^https://[^/]*[@\\]'
    and p_endpoint !~ '\s'
    and p_endpoint ~* '^https://(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|updates-autopush\.stage\.mozaws\.net|[a-z0-9-]+\.notify\.windows\.com|([a-z0-9-]+\.)?push\.apple\.com)/[A-Za-z0-9._~!$&''()*+,;=:@/?%-]+$'
$$;

create or replace function public.limit_new_push_subscriptions() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.push_endpoint_ok(new.endpoint) then
    raise exception 'push_invalid';
  end if;
  -- An upsert goes through here before finding its row: a browser already registered changing its times is no new one
  if not exists (select 1 from public.push_subscriptions where endpoint = new.endpoint)
    and (
      (select count(*) from public.push_subscriptions where created_at > now() - interval '1 minute') >= 60
      or (select count(*) from public.push_subscriptions where device_id = new.device_id and created_at > now() - interval '1 hour') >= 10
    ) then
    raise exception 'push_busy';
  end if;
  return new;
end $$;

drop trigger if exists push_subscriptions_rate on public.push_subscriptions;
create trigger push_subscriptions_rate before insert or update of endpoint on public.push_subscriptions
  for each row execute function public.limit_new_push_subscriptions();

create index if not exists push_subscriptions_user on public.push_subscriptions (user_id) where user_id is not null;

create or replace function public.save_push_subscription(
  p_device text, p_endpoint text, p_p256dh text, p_auth text, p_times text[], p_tz text
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := (select auth.uid());
  v_times text[];
begin
  if p_device is null or char_length(p_device) not between 8 and 64
    or not public.push_endpoint_ok(p_endpoint)
    or char_length(coalesce(p_p256dh, '')) not between 20 and 200
    or char_length(coalesce(p_auth, '')) not between 8 and 100
    or char_length(coalesce(p_tz, '')) not between 1 and 64
    or not exists (select 1 from pg_timezone_names where name = p_tz) then
    raise exception 'push_invalid';
  end if;
  select coalesce(array_agg(distinct t order by t), '{}') into v_times
  from unnest(coalesce(p_times, '{}')) as t where t ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$';
  if cardinality(v_times) > 6 then
    raise exception 'push_invalid';
  end if;
  if not exists (select 1 from public.push_subscriptions where endpoint = p_endpoint) then
    if (select count(*) from public.push_subscriptions where device_id = p_device) >= 3 then
      delete from public.push_subscriptions where endpoint = (
        select endpoint from public.push_subscriptions where device_id = p_device order by updated_at limit 1);
    end if;
    if v_uid is not null and (select count(*) from public.push_subscriptions where user_id = v_uid) >= 5 then
      delete from public.push_subscriptions where endpoint = (
        select endpoint from public.push_subscriptions where user_id = v_uid order by updated_at limit 1);
    end if;
  end if;
  insert into public.push_subscriptions (endpoint, device_id, user_id, p256dh, auth, times, tz)
  values (p_endpoint, p_device, v_uid, p_p256dh, p_auth, v_times, p_tz)
  on conflict (endpoint) do update
    set device_id = excluded.device_id, user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        times = excluded.times, tz = excluded.tz, failures = 0, updated_at = now();
end $$;

revoke execute on function public.save_push_subscription(text, text, text, text, text[], text) from public;
grant execute on function public.save_push_subscription(text, text, text, text, text[], text) to anon, authenticated;

-- Feedback & error reporting: enforce per-user limits alongside per-device limits when signed in
create index if not exists feedback_user_recent on public.feedback (user_id, created_at) where user_id is not null;
create index if not exists client_errors_user_day on public.client_errors (user_id, day) where user_id is not null;

create or replace function public.send_feedback(
  p_device text, p_kind text, p_message text, p_contact text default null, p_context jsonb default '{}'::jsonb
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := (select auth.uid());
  v_message text := btrim(coalesce(p_message, ''));
  v_contact text := nullif(btrim(coalesce(p_contact, '')), '');
begin
  if p_device is null or char_length(p_device) not between 8 and 64
    or coalesce(p_kind, '') not in ('bug', 'content', 'idea', 'other')
    or char_length(v_message) not between 1 and 2000
    or char_length(v_contact) > 200 then
    raise exception 'feedback_invalid';
  end if;
  if (select count(*) from public.feedback where device_id = p_device and created_at > now() - interval '1 day') >= 5
    or (v_uid is not null and (select count(*) from public.feedback where user_id = v_uid and created_at > now() - interval '1 day') >= 5) then
    raise exception 'feedback_limit';
  end if;
  if (select count(*) from public.feedback where created_at > now() - interval '1 hour') >= 60 then
    raise exception 'feedback_busy';
  end if;
  insert into public.feedback (device_id, user_id, kind, message, contact, context)
  values (
    p_device, v_uid, p_kind, v_message, v_contact,
    case when jsonb_typeof(p_context) = 'object' and pg_column_size(p_context) <= 2048 then p_context else '{}'::jsonb end
  );
end $$;

revoke execute on function public.send_feedback(text, text, text, text, jsonb) from public;
grant execute on function public.send_feedback(text, text, text, text, jsonb) to anon, authenticated;

create or replace function public.report_errors(p_device text, p_items jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := (select auth.uid());
  v_item jsonb;
  v_fingerprint text;
  v_message text;
  v_stack text;
  v_context jsonb;
  v_count integer;
begin
  if p_device is null or char_length(p_device) not between 8 and 64
    or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 20 then
    raise exception 'errors_invalid';
  end if;
  if (select count(*) from public.client_errors where device_id = p_device and day = current_date) >= 30
    or (v_uid is not null and (select count(*) from public.client_errors where user_id = v_uid and day = current_date) >= 30)
    or (select count(*) from public.client_errors where first_at > now() - interval '1 hour') >= 3000 then
    return;
  end if;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_fingerprint := left(btrim(coalesce(v_item ->> 'fingerprint', '')), 64);
    v_message := left(btrim(coalesce(v_item ->> 'message', '')), 500);
    v_stack := nullif(left(coalesce(v_item ->> 'stack', ''), 4000), '');
    v_context := case when jsonb_typeof(v_item -> 'context') = 'object' and pg_column_size(v_item -> 'context') <= 2048
      then v_item -> 'context' else '{}'::jsonb end;
    v_count := least(greatest(coalesce((v_item ->> 'count')::integer, 1), 1), 1000);
    continue when v_fingerprint = '' or v_message = '';
    insert into public.client_errors (device_id, user_id, fingerprint, message, stack, context, count)
    values (p_device, v_uid, v_fingerprint, v_message, v_stack, v_context, v_count)
    on conflict (device_id, fingerprint, day) do update
      set count = least(public.client_errors.count + excluded.count, 1000000),
          last_at = now(),
          context = excluded.context;
  end loop;
exception when invalid_text_representation or numeric_value_out_of_range then
  raise exception 'errors_invalid';
end $$;

revoke execute on function public.report_errors(text, jsonb) from public;
grant execute on function public.report_errors(text, jsonb) to anon, authenticated;

-- Rate-limit display_name_available without breaking anonymous sign-up checks
create table if not exists public.name_check_rate (
  rl_key text not null,
  bucket bigint not null,
  hits int not null default 1,
  primary key (rl_key, bucket)
);
alter table public.name_check_rate enable row level security;
revoke all on public.name_check_rate from public, anon, authenticated;

create or replace function public.display_name_available(p_name text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_norm text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_hdrs text := nullif(current_setting('request.headers', true), '');
  v_ip text := null;
  v_uid uuid := (select auth.uid());
  v_key text;
  v_bucket bigint := floor(extract(epoch from now()) / 60)::bigint;
  v_hits int;
begin
  if char_length(v_norm) not between 3 and 20 then
    return false;
  end if;
  if v_hdrs is not null then
    begin
      v_ip := coalesce(
        nullif(btrim(v_hdrs::jsonb ->> 'cf-connecting-ip'), ''),
        nullif(btrim(split_part(coalesce(v_hdrs::jsonb ->> 'x-forwarded-for', ''), ',', 1)), '')
      );
    exception when others then
      v_ip := null;
    end;
  end if;
  v_key := coalesce(
    case when v_ip is not null then 'ip:' || left(v_ip, 64) end,
    case when v_uid is not null then 'uid:' || v_uid::text end
  );
  if v_key is not null then
    delete from public.name_check_rate where bucket < v_bucket - 2;
    insert into public.name_check_rate (rl_key, bucket, hits)
    values (v_key, v_bucket, 1)
    on conflict (rl_key, bucket) do update set hits = public.name_check_rate.hits + 1
    returning hits into v_hits;
    if v_hits > 30 then
      raise exception 'rate_limited' using errcode = 'P0001';
    end if;
  end if;
  return not exists (select 1 from public.profiles where lower(display_name) = lower(v_norm));
end $$;

revoke execute on function public.display_name_available(text) from public;
grant execute on function public.display_name_available(text) to anon, authenticated;
