-- Step 15b: web push notifications, so alerts arrive when Klows is closed.
--
-- 1. push_subscriptions: one row per phone/browser that turned notifications on (the push
--    service's endpoint URL and the browser's two encryption keys). A user reads and deletes
--    only their own rows; rows are added only by save_push_subscription(), which also moves
--    an endpoint to the caller when another account used this browser before.
-- 2. Sending: after a notification row is added (or a grouped chat row gets a new message,
--    which moves its created_at), a trigger asks our server's /api/push route to send it,
--    through pg_net (asynchronous, after commit). Marking a notification read never sends.
--    The route's URL and the shared secret live in Supabase Vault (secrets klows_push_url and
--    klows_push_secret, added by hand: the repo is public). Without them, nothing is sent.
-- 3. A deleted account's subscriptions are removed.

create extension if not exists pg_net with schema extensions;

-- ---------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------

create table public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Only the browsers' push services (Chrome/Android, Firefox, Safari/iPhone, Edge), so our
  -- server never posts to any other address. Same list as PUSH_HOSTS in src/lib/push.ts.
  endpoint text not null unique check (
    char_length(endpoint) <= 1000
    and endpoint ~ '^https://([a-z0-9-]+\.)*(googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)/'
  ),
  -- The browser's keys (base64url): p256dh = 65 bytes, auth = 16 bytes.
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_+/-]{80,100}={0,2}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_+/-]{16,32}={0,2}$'),
  created_at timestamptz not null default now()
);

create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

-- Read and delete your own. No insert or update grant: save_push_subscription() adds rows.
revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;

create policy "Users read their own push subscriptions" on public.push_subscriptions
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Users delete their own push subscriptions" on public.push_subscriptions
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Saving a subscription
-- ---------------------------------------------------------------------------

-- Saves this browser's subscription for the caller and returns its id. The endpoint is
-- unique: when another account used this browser before (and its row wasn't removed at
-- logout), the row moves to the caller, so that account's alerts stop coming to this phone.
-- (An endpoint is a long secret URL only the browser knows.) Keeps the newest 10 per user.
-- Error codes: NOT_ALLOWED (logged out, suspended or deleted), INVALID_SUBSCRIPTION.
create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id bigint;
begin
  if v_uid is null or not public.my_account_active() then
    raise exception 'NOT_ALLOWED';
  end if;
  if p_endpoint is null or p_p256dh is null or p_auth is null
    or char_length(p_endpoint) > 1000
    or p_endpoint !~ '^https://([a-z0-9-]+\.)*(googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)/'
    or p_p256dh !~ '^[A-Za-z0-9_+/-]{80,100}={0,2}$'
    or p_auth !~ '^[A-Za-z0-9_+/-]{16,32}={0,2}$' then
    raise exception 'INVALID_SUBSCRIPTION';
  end if;

  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (v_uid, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set
    user_id = excluded.user_id,
    p256dh = excluded.p256dh,
    auth = excluded.auth,
    created_at = now()
  returning id into v_id;

  delete from public.push_subscriptions s
  where s.user_id = v_uid
    and s.id not in (
      select k.id from public.push_subscriptions k
      where k.user_id = v_uid
      order by k.created_at desc, k.id desc
      limit 10
    );

  return v_id;
end;
$$;

revoke execute on function public.save_push_subscription(text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- A deleted account (delete_account() sets profiles.deleted_at) keeps no subscriptions.
-- ---------------------------------------------------------------------------

create function private.push_subscriptions_on_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.push_subscriptions where user_id = new.id;
  return null;
end;
$$;

create trigger push_subscriptions_on_delete
  after update of deleted_at on public.profiles
  for each row
  when (old.deleted_at is null and new.deleted_at is not null)
  execute function private.push_subscriptions_on_delete();

-- ---------------------------------------------------------------------------
-- Sending: ask /api/push to send a notification (only its id goes; the route reads the rest).
-- ---------------------------------------------------------------------------

create function private.push_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  -- Nobody to send to: no request at all (also every test without subscriptions).
  if not exists (select 1 from public.push_subscriptions s where s.user_id = new.user_id) then
    return null;
  end if;
  select d.decrypted_secret into v_url from vault.decrypted_secrets d where d.name = 'klows_push_url';
  select d.decrypted_secret into v_secret from vault.decrypted_secrets d where d.name = 'klows_push_secret';
  if v_url is null or v_secret is null or v_url !~ '^https?://' then
    return null; -- not set up (yet): in-app notifications still work
  end if;
  -- Queued now, sent by pg_net after this transaction commits (nothing if it rolls back).
  perform net.http_post(
    url := v_url,
    body := jsonb_build_object('id', new.id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 10000
  );
  return null;
end;
$$;

create trigger push_notification_insert
  after insert on public.notifications
  for each row execute function private.push_notification();

-- A grouped chat row got a new message (notify_message() sets created_at = now()). Marking
-- read changes only read_at, so it never sends.
create trigger push_notification_update
  after update of created_at on public.notifications
  for each row
  when (new.created_at is distinct from old.created_at and new.read_at is null)
  execute function private.push_notification();

revoke all on function
  private.push_subscriptions_on_delete(),
  private.push_notification()
  from public, anon, authenticated;
