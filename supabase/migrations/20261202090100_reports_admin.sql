-- Step 17 (part 2): reports and a small admin area. Not a full admin panel.
-- 1. Suspensions and hidden reviews: profiles.suspended_at, vendors.suspended_at,
--    reviews.hidden_at. No user can write them (no update grant); only the admin functions.
--    A store is LISTED when it isn't suspended AND its owner's account isn't suspended
--    (private.store_listed: worked out from both, never copied, so the two stay separate).
-- 2. reports: users report a store, a review, an order or a user they can see. One open
--    report per reporter per target. Users read only their own (never admin_note).
-- 3. admin_actions: every admin action, written only by the admin functions below.
-- 4. Admin functions (security definer, each checks the admin role inside: NOT_ADMIN).
-- 5. Effects:
--    - hidden reviews: only the reviewer and admins read them; ratings leave them out.
--    - unlisted stores: not in nearby_vendors(), my_favorites(), get_vendor(), best sellers or
--      popular; place_order() refuses them (STORE_SUSPENDED).
--    - suspended accounts: no orders (ACCOUNT_SUSPENDED), messages, reviews, replies or reports.

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------

alter table public.profiles add column suspended_at timestamptz;
alter table public.vendors add column suspended_at timestamptz;
alter table public.reviews add column hidden_at timestamptz;

-- profiles: the table-wide select grant already covers suspended_at (own row only, RLS), so a
-- suspended user's app can tell them. The update grant stays (full_name, phone, address).
-- vendors.suspended_at: no select grant; the owner reads it through get_my_vendor().
-- reviews.hidden_at: readable, so the reviewer's order page can say "Hidden by Klows".
grant select (hidden_at) on public.reviews to authenticated;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- True when the caller is an admin. In public because RLS policies call it as the user.
create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'
  );
$$;

-- True when the caller is logged in and not suspended. Also used by RLS policies.
create function public.my_account_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.suspended_at is null
  );
$$;

-- A store customers can see and order from: the store isn't suspended and neither is its
-- owner's account.
create function private.store_listed(p_vendor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select v.suspended_at is null and o.suspended_at is null
    from public.vendors v
    join public.profiles o on o.id = v.owner_id
    where v.id = p_vendor_id
  ), false);
$$;

revoke all on function private.store_listed(uuid) from public, anon, authenticated;
revoke execute on function public.is_admin(), public.my_account_active() from public, anon;
grant execute on function public.is_admin(), public.my_account_active() to authenticated;

-- ---------------------------------------------------------------------------
-- reports
-- ---------------------------------------------------------------------------

create table public.reports (
  id bigint generated always as identity primary key,
  reporter_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  target_type text not null check (target_type in ('store', 'review', 'order', 'user')),
  target_id text not null check (char_length(target_id) between 1 and 64),
  reason text not null check (
    reason in ('Fake account', 'Spam', 'Abusive', 'Unsafe food', 'No-show', 'Other')
  ),
  note text check (note is null or char_length(note) between 1 and 500),
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  admin_note text check (admin_note is null or char_length(admin_note) between 1 and 500),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id) on delete set null,
  check ((status = 'open') = (resolved_at is null))
);

-- One open report per reporter per target (a new one is fine once the old one is closed).
create unique index reports_one_open_idx on public.reports (reporter_id, target_type, target_id)
  where status = 'open';
create index reports_status_created_idx on public.reports (status, created_at desc);
create index reports_target_idx on public.reports (target_type, target_id);

alter table public.reports enable row level security;

-- Users send only the target, reason and note (the trigger sets the rest). admin_note and
-- resolved_by are never readable by users; admins read reports through admin_reports().
revoke all on public.reports from anon, authenticated;
grant select (
  id, reporter_id, target_type, target_id, reason, note, status, created_at, resolved_at
) on public.reports to authenticated;
grant insert (target_type, target_id, reason, note) on public.reports to authenticated;

-- Can the caller report this? Only what they can see, and only with an active customer or
-- vendor account:
--   store  = a listed store that isn't their own
--   review = a review that isn't hidden and isn't their own
--   order  = their own order (its customer, or the store's owner)
--   user   = someone they share an order with (not themselves)
create function public.can_report(p_target_type text, p_target_id text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id text := lower(trim(coalesce(p_target_id, '')));
  v_uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if v_uid is null or not exists (
    select 1 from public.profiles p
    where p.id = v_uid and p.role in ('customer', 'vendor') and p.suspended_at is null
  ) then
    return false;
  end if;

  if p_target_type = 'store' then
    return v_id ~ v_uuid_re and exists (
      select 1 from public.vendors v
      where v.id = v_id::uuid and v.owner_id <> v_uid and private.store_listed(v.id)
    );
  elsif p_target_type = 'review' then
    return v_id ~ '^[0-9]{1,18}$' and exists (
      select 1 from public.reviews r
      where r.id = v_id::bigint and r.hidden_at is null and r.customer_id <> v_uid
    );
  elsif p_target_type = 'order' then
    return v_id ~ '^[0-9]{1,18}$' and exists (
      select 1 from public.orders o
      join public.vendors v on v.id = o.vendor_id
      where o.id = v_id::bigint and (o.customer_id = v_uid or v.owner_id = v_uid)
    );
  elsif p_target_type = 'user' then
    return v_id ~ v_uuid_re and v_id::uuid <> v_uid and exists (
      select 1 from public.orders o
      join public.vendors v on v.id = o.vendor_id
      where (o.customer_id = v_uid and v.owner_id = v_id::uuid)
         or (v.owner_id = v_uid and o.customer_id = v_id::uuid)
    );
  end if;
  return false;
end;
$$;

revoke execute on function public.can_report(text, text) from public, anon;
grant execute on function public.can_report(text, text) to authenticated;

-- Before insert: the reporter is the caller, the report starts open, the note is trimmed.
-- Scripts using the secret key (no auth.uid(), e.g. the seed) may set the fields themselves.
create function private.reports_before_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.target_id := lower(trim(new.target_id));
  new.note := nullif(trim(new.note), '');
  if auth.uid() is not null then
    new.reporter_id := auth.uid();
    new.status := 'open';
    new.admin_note := null;
    new.created_at := now();
    new.resolved_at := null;
    new.resolved_by := null;
  end if;
  return new;
end;
$$;

revoke all on function private.reports_before_insert() from public, anon, authenticated;

create trigger reports_before_insert
  before insert on public.reports
  for each row execute function private.reports_before_insert();

create policy "Users read their own reports, admins read all" on public.reports
  for select to authenticated
  using (reporter_id = (select auth.uid()) or (select public.is_admin()));

create policy "Users report what they can see" on public.reports
  for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and public.can_report(target_type, target_id)
  );

-- No update or delete for users: admins close reports through the admin functions.

-- The app's way in. Returns the report id.
-- Error codes: NOT_ALLOWED (admins), ACCOUNT_SUSPENDED, INVALID_TARGET, INVALID_REASON,
-- NOTE_REQUIRED ("Other" needs a note), NOTE_TOO_LONG, TARGET_NOT_FOUND (also something you
-- can't see), ALREADY_REPORTED.
create function public.submit_report(
  p_target_type text,
  p_target_id text,
  p_reason text,
  p_note text default null
)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id text := lower(trim(coalesce(p_target_id, '')));
  v_note text := nullif(trim(p_note), '');
  v_report bigint;
begin
  if auth.uid() is null then
    raise exception 'TARGET_NOT_FOUND';
  end if;
  if public.is_admin() then
    raise exception 'NOT_ALLOWED';
  end if;
  if not public.my_account_active() then
    raise exception 'ACCOUNT_SUSPENDED';
  end if;
  if p_target_type is null or p_target_type not in ('store', 'review', 'order', 'user') then
    raise exception 'INVALID_TARGET';
  end if;
  if p_reason is null
    or p_reason not in ('Fake account', 'Spam', 'Abusive', 'Unsafe food', 'No-show', 'Other') then
    raise exception 'INVALID_REASON';
  end if;
  if p_reason = 'Other' and v_note is null then
    raise exception 'NOTE_REQUIRED';
  end if;
  if char_length(v_note) > 500 then
    raise exception 'NOTE_TOO_LONG';
  end if;
  if not public.can_report(p_target_type, v_id) then
    raise exception 'TARGET_NOT_FOUND';
  end if;
  if exists (
    select 1 from public.reports r
    where r.reporter_id = auth.uid() and r.target_type = p_target_type
      and r.target_id = v_id and r.status = 'open'
  ) then
    raise exception 'ALREADY_REPORTED';
  end if;

  insert into public.reports (target_type, target_id, reason, note)
  values (p_target_type, v_id, p_reason, v_note)
  returning id into v_report;
  return v_report;
exception
  when unique_violation then
    raise exception 'ALREADY_REPORTED';
end;
$$;

revoke execute on function public.submit_report(text, text, text, text) from public, anon;
grant execute on function public.submit_report(text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- admin_actions: the log. Written only by the admin functions; admins read it.
-- ---------------------------------------------------------------------------

create table public.admin_actions (
  id bigint generated always as identity primary key,
  admin_id uuid references public.profiles (id) on delete set null,
  action text not null check (action in (
    'hide_review', 'unhide_review', 'suspend_store', 'unsuspend_store',
    'suspend_account', 'unsuspend_account', 'dismiss_report'
  )),
  target_type text not null check (target_type in ('store', 'review', 'order', 'user')),
  target_id text not null,
  report_id bigint references public.reports (id) on delete set null,
  note text check (note is null or char_length(note) between 1 and 500),
  created_at timestamptz not null default now()
);

create index admin_actions_created_idx on public.admin_actions (created_at desc);
create index admin_actions_target_idx on public.admin_actions (target_type, target_id);

alter table public.admin_actions enable row level security;

revoke all on public.admin_actions from anon, authenticated;
grant select on public.admin_actions to authenticated;

create policy "Admins read the admin log" on public.admin_actions
  for select to authenticated
  using ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- Admin functions. Each checks the admin role inside, saves one admin_actions row and,
-- with p_report_id, closes that report (and, for hide/suspend, the other open reports on
-- the same target) as resolved with the note.
-- Error codes: NOT_ADMIN, NOTE_TOO_LONG, REPORT_NOT_FOUND, and per function below.
-- ---------------------------------------------------------------------------

create function private.require_admin()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'NOT_ADMIN';
  end if;
  return auth.uid();
end;
$$;

create function private.admin_log(
  p_action text,
  p_target_type text,
  p_target_id text,
  p_note text,
  p_report_id bigint,
  p_close_target boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_note text := nullif(trim(p_note), '');
begin
  if char_length(v_note) > 500 then
    raise exception 'NOTE_TOO_LONG';
  end if;
  if p_report_id is not null and not exists (select 1 from public.reports r where r.id = p_report_id) then
    raise exception 'REPORT_NOT_FOUND';
  end if;

  insert into public.admin_actions (admin_id, action, target_type, target_id, report_id, note)
  values (v_admin, p_action, p_target_type, p_target_id, p_report_id, v_note);

  update public.reports r
  set status = 'resolved', admin_note = v_note, resolved_at = now(), resolved_by = v_admin
  where r.status = 'open'
    and (
      r.id = p_report_id
      or (p_close_target and r.target_type = p_target_type and r.target_id = p_target_id)
    );
end;
$$;

revoke all on function private.require_admin(), private.admin_log(text, text, text, text, bigint, boolean)
  from public, anon, authenticated;

-- Hide or show a review again. REVIEW_NOT_FOUND.
create function public.admin_set_review_hidden(
  p_review_id bigint,
  p_hidden boolean,
  p_note text default null,
  p_report_id bigint default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  update public.reviews
  set hidden_at = case when p_hidden then coalesce(hidden_at, now()) end
  where id = p_review_id;
  if not found then
    raise exception 'REVIEW_NOT_FOUND';
  end if;
  perform private.admin_log(
    case when p_hidden then 'hide_review' else 'unhide_review' end,
    'review', p_review_id::text, p_note, p_report_id, coalesce(p_hidden, false)
  );
end;
$$;

-- Suspend or unsuspend a store (the store only; the owner's account is separate).
-- STORE_NOT_FOUND.
create function public.admin_set_store_suspended(
  p_vendor_id uuid,
  p_suspended boolean,
  p_note text default null,
  p_report_id bigint default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  update public.vendors
  set suspended_at = case when p_suspended then coalesce(suspended_at, now()) end
  where id = p_vendor_id;
  if not found then
    raise exception 'STORE_NOT_FOUND';
  end if;
  perform private.admin_log(
    case when p_suspended then 'suspend_store' else 'unsuspend_store' end,
    'store', p_vendor_id::text, p_note, p_report_id, coalesce(p_suspended, false)
  );
end;
$$;

-- Suspend or unsuspend an account (a vendor's store is then unlisted too, see
-- store_listed()). USER_NOT_FOUND, CANNOT_SUSPEND_ADMIN.
create function public.admin_set_account_suspended(
  p_user_id uuid,
  p_suspended boolean,
  p_note text default null,
  p_report_id bigint default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.user_role;
begin
  perform private.require_admin();
  select p.role into v_role from public.profiles p where p.id = p_user_id;
  if not found then
    raise exception 'USER_NOT_FOUND';
  end if;
  if v_role = 'admin' then
    raise exception 'CANNOT_SUSPEND_ADMIN';
  end if;
  update public.profiles
  set suspended_at = case when p_suspended then coalesce(suspended_at, now()) end
  where id = p_user_id;
  perform private.admin_log(
    case when p_suspended then 'suspend_account' else 'unsuspend_account' end,
    'user', p_user_id::text, p_note, p_report_id, coalesce(p_suspended, false)
  );
end;
$$;

-- Close a report without action. The note is required. REPORT_NOT_FOUND, REPORT_CLOSED,
-- NOTE_REQUIRED.
create function public.admin_dismiss_report(p_report_id bigint, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_note text := nullif(trim(p_note), '');
  r public.reports;
begin
  select * into r from public.reports where id = p_report_id for update;
  if not found then
    raise exception 'REPORT_NOT_FOUND';
  end if;
  if r.status <> 'open' then
    raise exception 'REPORT_CLOSED';
  end if;
  if v_note is null then
    raise exception 'NOTE_REQUIRED';
  end if;
  if char_length(v_note) > 500 then
    raise exception 'NOTE_TOO_LONG';
  end if;

  update public.reports
  set status = 'dismissed', admin_note = v_note, resolved_at = now(), resolved_by = v_admin
  where id = p_report_id;

  insert into public.admin_actions (admin_id, action, target_type, target_id, report_id, note)
  values (v_admin, 'dismiss_report', r.target_type, r.target_id, r.id, v_note);
end;
$$;

-- A short title, detail line and state for a target (the admin's report list and log).
create function private.target_summary(p_type text, p_id text)
returns table (title text, detail text, state text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if p_type = 'store' and p_id ~ v_uuid_re then
    return query
      select v.name,
        nullif(concat_ws(', ', v.area, v.city), ''),
        case when v.suspended_at is not null then 'suspended'
             when o.suspended_at is not null then 'owner_suspended'
             else 'active' end
      from public.vendors v join public.profiles o on o.id = v.owner_id
      where v.id = p_id::uuid;
  elsif p_type = 'review' and p_id ~ '^[0-9]{1,18}$' then
    return query
      select r.rating || '-star review of ' || v.name,
        coalesce('"' || left(r.comment, 120) || case when char_length(r.comment) > 120 then '…' else '' end || '"', 'No comment')
          || ' · ' || r.reviewer_name,
        case when r.hidden_at is not null then 'hidden' else 'visible' end
      from public.reviews r join public.vendors v on v.id = r.vendor_id
      where r.id = p_id::bigint;
  elsif p_type = 'order' and p_id ~ '^[0-9]{1,18}$' then
    return query
      select 'Order #' || o.id || ' · ' || v.name,
        c.full_name || ' · ' || replace(o.status::text, '_', ' '),
        o.status::text
      from public.orders o
      join public.vendors v on v.id = o.vendor_id
      join public.profiles c on c.id = o.customer_id
      where o.id = p_id::bigint;
  elsif p_type = 'user' and p_id ~ v_uuid_re then
    return query
      select p.full_name, p.role::text,
        case when p.suspended_at is not null then 'suspended' else 'active' end
      from public.profiles p where p.id = p_id::uuid;
  end if;
end;
$$;

revoke all on function private.target_summary(text, text) from public, anon, authenticated;

-- The report list. p_status: 'open' (oldest first, so nothing waits forever) or 'done'
-- (resolved and dismissed, newest first). At most 200.
create function public.admin_reports(p_status text default 'open')
returns table (
  id bigint,
  target_type text,
  target_id text,
  reason text,
  note text,
  status text,
  admin_note text,
  created_at timestamptz,
  resolved_at timestamptz,
  reporter_name text,
  reporter_role text,
  resolved_by_name text,
  target_title text,
  target_detail text,
  target_state text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
    select r.id, r.target_type, r.target_id, r.reason, r.note, r.status, r.admin_note,
      r.created_at, r.resolved_at, rp.full_name, rp.role::text, ab.full_name,
      s.title, s.detail, s.state
    from public.reports r
    join public.profiles rp on rp.id = r.reporter_id
    left join public.profiles ab on ab.id = r.resolved_by
    left join lateral private.target_summary(r.target_type, r.target_id) s on true
    where (p_status = 'open' and r.status = 'open')
       or (p_status = 'done' and r.status <> 'open')
    order by
      case when p_status = 'open' then r.created_at end asc,
      coalesce(r.resolved_at, r.created_at) desc
    limit 200;
end;
$$;

-- One report with its full target, the other open reports on the same target, and the
-- admin actions on that target. Null when the report doesn't exist.
create function public.admin_report(p_report_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r public.reports;
  v_target jsonb;
  v_uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  perform private.require_admin();
  select * into r from public.reports where id = p_report_id;
  if not found then
    return null;
  end if;

  if r.target_type = 'store' and r.target_id ~ v_uuid_re then
    select jsonb_build_object(
      'id', v.id, 'name', v.name, 'vendor_type', v.vendor_type,
      'description', coalesce(v.description, v.tagline), 'area', v.area, 'city', v.city,
      'timezone', v.timezone, 'created_at', v.created_at,
      'suspended', v.suspended_at is not null,
      'owner_id', o.id, 'owner_name', o.full_name, 'owner_suspended', o.suspended_at is not null,
      'products', (select count(*) from public.products p where p.vendor_id = v.id),
      'rating_avg', (select round(avg(x.rating)::numeric, 1) from public.reviews x where x.vendor_id = v.id and x.hidden_at is null),
      'rating_count', (select count(*) from public.reviews x where x.vendor_id = v.id and x.hidden_at is null)
    ) into v_target
    from public.vendors v join public.profiles o on o.id = v.owner_id
    where v.id = r.target_id::uuid;
  elsif r.target_type = 'review' and r.target_id ~ '^[0-9]{1,18}$' then
    select jsonb_build_object(
      'id', x.id, 'order_id', x.order_id, 'rating', x.rating, 'comment', x.comment,
      'reviewer_name', x.reviewer_name, 'created_at', x.created_at,
      'vendor_reply', x.vendor_reply, 'hidden', x.hidden_at is not null,
      'customer_id', c.id, 'customer_name', c.full_name, 'customer_suspended', c.suspended_at is not null,
      'store_id', v.id, 'store_name', v.name, 'store_suspended', v.suspended_at is not null,
      'timezone', v.timezone
    ) into v_target
    from public.reviews x
    join public.vendors v on v.id = x.vendor_id
    join public.profiles c on c.id = x.customer_id
    where x.id = r.target_id::bigint;
  elsif r.target_type = 'order' and r.target_id ~ '^[0-9]{1,18}$' then
    select jsonb_build_object(
      'id', o.id, 'status', o.status, 'fulfillment', o.fulfillment, 'total', o.total,
      'note', o.note, 'created_at', o.created_at, 'timezone', v.timezone,
      'store_id', v.id, 'store_name', v.name, 'store_suspended', v.suspended_at is not null,
      'owner_id', w.id, 'owner_name', w.full_name, 'owner_suspended', w.suspended_at is not null,
      'customer_id', c.id, 'customer_name', c.full_name, 'customer_suspended', c.suspended_at is not null,
      'items', (
        select coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'qty', i.qty, 'price', i.price, 'options', i.options) order by i.id), '[]'::jsonb)
        from public.order_items i where i.order_id = o.id
      ),
      'history', (
        select coalesce(jsonb_agg(jsonb_build_object('status', h.status, 'reason', h.reason, 'created_at', h.created_at) order by h.created_at, h.id), '[]'::jsonb)
        from public.order_status_history h where h.order_id = o.id
      )
    ) into v_target
    from public.orders o
    join public.vendors v on v.id = o.vendor_id
    join public.profiles w on w.id = v.owner_id
    join public.profiles c on c.id = o.customer_id
    where o.id = r.target_id::bigint;
  elsif r.target_type = 'user' and r.target_id ~ v_uuid_re then
    select jsonb_build_object(
      'id', p.id, 'full_name', p.full_name, 'role', p.role, 'created_at', p.created_at,
      'suspended', p.suspended_at is not null,
      'store_id', v.id, 'store_name', v.name
    ) into v_target
    from public.profiles p
    left join public.vendors v on v.owner_id = p.id
    where p.id = r.target_id::uuid;
  end if;

  return jsonb_build_object(
    'report', jsonb_build_object(
      'id', r.id, 'target_type', r.target_type, 'target_id', r.target_id, 'reason', r.reason,
      'note', r.note, 'status', r.status, 'admin_note', r.admin_note, 'created_at', r.created_at,
      'resolved_at', r.resolved_at,
      'resolved_by_name', (select p.full_name from public.profiles p where p.id = r.resolved_by)
    ),
    'reporter', (
      select jsonb_build_object('id', p.id, 'name', p.full_name, 'role', p.role)
      from public.profiles p where p.id = r.reporter_id
    ),
    'target', v_target,
    'other_open', (
      select count(*) from public.reports x
      where x.target_type = r.target_type and x.target_id = r.target_id
        and x.status = 'open' and x.id <> r.id
    ),
    'actions', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'action', a.action, 'note', a.note, 'created_at', a.created_at,
        'admin_name', (select p.full_name from public.profiles p where p.id = a.admin_id)
      ) order by a.created_at desc), '[]'::jsonb)
      from public.admin_actions a
      where (a.target_type = r.target_type and a.target_id = r.target_id) or a.report_id = r.id
    )
  );
end;
$$;

-- The admin log, newest first (at most 100).
create function public.admin_log()
returns table (
  id bigint,
  action text,
  target_type text,
  target_id text,
  report_id bigint,
  note text,
  created_at timestamptz,
  admin_name text,
  target_title text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
    select a.id, a.action, a.target_type, a.target_id, a.report_id, a.note, a.created_at,
      p.full_name, s.title
    from public.admin_actions a
    left join public.profiles p on p.id = a.admin_id
    left join lateral private.target_summary(a.target_type, a.target_id) s on true
    order by a.created_at desc, a.id desc
    limit 100;
end;
$$;

revoke execute on function
  public.admin_set_review_hidden(bigint, boolean, text, bigint),
  public.admin_set_store_suspended(uuid, boolean, text, bigint),
  public.admin_set_account_suspended(uuid, boolean, text, bigint),
  public.admin_dismiss_report(bigint, text),
  public.admin_reports(text),
  public.admin_report(bigint),
  public.admin_log()
  from public, anon;

grant execute on function
  public.admin_set_review_hidden(bigint, boolean, text, bigint),
  public.admin_set_store_suspended(uuid, boolean, text, bigint),
  public.admin_set_account_suspended(uuid, boolean, text, bigint),
  public.admin_dismiss_report(bigint, text),
  public.admin_reports(text),
  public.admin_report(bigint),
  public.admin_log()
  to authenticated;

-- ---------------------------------------------------------------------------
-- Hidden reviews: only the reviewer and admins read them.
-- ---------------------------------------------------------------------------

drop policy "Logged-in users read reviews" on public.reviews;

create policy "Logged-in users read visible reviews" on public.reviews
  for select to authenticated
  using (
    hidden_at is null
    or customer_id = (select auth.uid())
    or (select public.is_admin())
  );

-- ---------------------------------------------------------------------------
-- Suspended accounts: no reviews, replies or messages (the policies, and the functions
-- below for a clear error code).
-- ---------------------------------------------------------------------------

drop policy "Customers review their completed orders" on public.reviews;

create policy "Customers review their completed orders" on public.reviews
  for insert to authenticated
  with check (
    customer_id = (select auth.uid())
    and (select public.my_account_active())
    and exists (
      select 1 from public.orders o
      where o.id = reviews.order_id
        and o.customer_id = (select auth.uid())
        and o.vendor_id = reviews.vendor_id
        and o.status = 'completed'
    )
  );

drop policy "Owners reply to their reviews" on public.reviews;

create policy "Owners reply to their reviews" on public.reviews
  for update to authenticated
  using (
    hidden_at is null
    and exists (
      select 1 from public.vendors v
      where v.id = reviews.vendor_id and v.owner_id = (select auth.uid())
    )
  )
  with check (
    (select public.my_account_active())
    and exists (
      select 1 from public.vendors v
      where v.id = reviews.vendor_id and v.owner_id = (select auth.uid())
    )
  );

drop policy "Order members send while the chat is open" on public.messages;

create policy "Order members send while the chat is open" on public.messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and (select public.my_account_active())
    and exists (
      select 1 from public.orders o
      where o.id = messages.order_id and public.chat_open(o.status, o.ended_at)
    )
  );

-- submit_review(): + ACCOUNT_SUSPENDED. Same signature, so grants are kept.
create or replace function public.submit_review(p_order_id bigint, p_rating integer, p_comment text default null)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_status public.order_status;
  v_comment text := nullif(trim(p_comment), '');
  v_id bigint;
begin
  select o.status into v_status
  from public.orders o
  where o.id = p_order_id and o.customer_id = (select auth.uid());
  if not found then
    raise exception 'ORDER_NOT_FOUND';
  end if;
  if not public.my_account_active() then
    raise exception 'ACCOUNT_SUSPENDED';
  end if;
  if v_status <> 'completed' then
    raise exception 'ORDER_NOT_COMPLETED';
  end if;
  if exists (select 1 from public.reviews r where r.order_id = p_order_id) then
    raise exception 'ALREADY_REVIEWED';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'INVALID_RATING';
  end if;
  if char_length(v_comment) > 500 then
    raise exception 'COMMENT_TOO_LONG';
  end if;

  insert into public.reviews (order_id, rating, comment)
  values (p_order_id, p_rating, v_comment)
  returning id into v_id;
  return v_id;
exception
  when unique_violation then
    raise exception 'ALREADY_REVIEWED';
end;
$$;

-- reply_to_review(): + ACCOUNT_SUSPENDED; a hidden review is not found (RLS).
create or replace function public.reply_to_review(p_review_id bigint, p_reply text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_reply text := nullif(trim(p_reply), '');
  v_existing text;
begin
  select r.vendor_reply into v_existing
  from public.reviews r
  join public.vendors v on v.id = r.vendor_id
  where r.id = p_review_id and v.owner_id = (select auth.uid()) and r.hidden_at is null;
  if not found then
    raise exception 'REVIEW_NOT_FOUND';
  end if;
  if not public.my_account_active() then
    raise exception 'ACCOUNT_SUSPENDED';
  end if;
  if v_existing is not null then
    raise exception 'ALREADY_REPLIED';
  end if;
  if v_reply is null then
    raise exception 'REPLY_REQUIRED';
  end if;
  if char_length(v_reply) > 500 then
    raise exception 'REPLY_TOO_LONG';
  end if;

  update public.reviews set vendor_reply = v_reply
  where id = p_review_id and vendor_reply is null;
  if not found then
    raise exception 'ALREADY_REPLIED';
  end if;
end;
$$;

-- send_message(): + ACCOUNT_SUSPENDED.
create or replace function public.send_message(p_order_id bigint, p_body text)
returns public.messages
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_status public.order_status;
  v_ended timestamptz;
  v_body text := regexp_replace(coalesce(p_body, ''), '^\s+|\s+$', '', 'g');
  m public.messages;
begin
  if auth.uid() is null then
    raise exception 'ORDER_NOT_FOUND';
  end if;
  -- orders RLS: someone else's order is not found.
  select o.status, o.ended_at into v_status, v_ended from public.orders o where o.id = p_order_id;
  if not found then
    raise exception 'ORDER_NOT_FOUND';
  end if;
  if not public.my_account_active() then
    raise exception 'ACCOUNT_SUSPENDED';
  end if;
  if v_body = '' then
    raise exception 'EMPTY_MESSAGE';
  end if;
  if char_length(v_body) > 1000 then
    raise exception 'MESSAGE_TOO_LONG';
  end if;
  if not public.chat_open(v_status, v_ended) then
    raise exception 'CHAT_CLOSED';
  end if;

  insert into public.messages (order_id, body) values (p_order_id, v_body) returning * into m;
  return m;
end;
$$;

-- ---------------------------------------------------------------------------
-- Store lists and ratings: unlisted stores left out, hidden reviews don't count.
-- Same return types, so create or replace keeps the grants.
-- ---------------------------------------------------------------------------

create or replace function public.nearby_vendors(lat double precision, lng double precision, radius_m integer default 10000)
returns table (
  id uuid,
  name text,
  vendor_type text,
  tagline text,
  area text,
  city text,
  region text,
  country_code text,
  timezone text,
  offers_pickup boolean,
  offers_delivery boolean,
  delivery_fee numeric,
  min_order numeric,
  prep_minutes integer,
  is_open boolean,
  open_now boolean,
  full_today boolean,
  approx_lat double precision,
  approx_lng double precision,
  distance_m integer,
  rating_avg numeric,
  rating_count integer,
  delivery_radius_km integer,
  delivers_here boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography as g
  )
  select
    v.id, v.name, v.vendor_type, v.tagline, v.area, v.city, v.region, v.country_code, v.timezone,
    v.offers_pickup, v.offers_delivery, v.delivery_fee, v.min_order, v.prep_minutes, v.is_open,
    v.is_open and private.vendor_in_hours(v.id, v.timezone),
    private.vendor_orders_today(v.id, v.timezone) >= v.daily_capacity,
    round(extensions.st_y(v.location::extensions.geometry)::numeric, 3)::double precision,
    round(extensions.st_x(v.location::extensions.geometry)::numeric, 3)::double precision,
    (round(extensions.st_distance(v.location, me.g) / 100) * 100)::int,
    rs.avg, rs.cnt,
    v.delivery_radius_km,
    private.delivers_to(v.location, v.offers_delivery, v.delivery_radius_km, me.g)
  from public.vendors v
  cross join me
  cross join lateral (
    select round(avg(r.rating)::numeric, 1) as avg, count(*)::int as cnt
    from public.reviews r where r.vendor_id = v.id and r.hidden_at is null
  ) rs
  where extensions.st_dwithin(v.location, me.g, least(greatest(radius_m, 0), 50000))
    and exists (select 1 from public.products p where p.vendor_id = v.id)
    and private.store_listed(v.id)
  order by extensions.st_distance(v.location, me.g);
$$;

-- An unlisted store returns no row (the storefront shows "This store isn't available").
create or replace function public.get_vendor(p_vendor_id uuid)
returns table (
  id uuid,
  name text,
  vendor_type text,
  tagline text,
  description text,
  area text,
  city text,
  region text,
  country_code text,
  timezone text,
  contact_phone text,
  offers_pickup boolean,
  offers_delivery boolean,
  delivery_fee numeric,
  min_order numeric,
  prep_minutes integer,
  is_open boolean,
  open_now boolean,
  full_today boolean,
  approx_lat double precision,
  approx_lng double precision,
  rating_avg numeric,
  rating_count integer,
  delivery_radius_km integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    v.id, v.name, v.vendor_type, v.tagline, v.description, v.area, v.city, v.region,
    v.country_code, v.timezone, v.contact_phone, v.offers_pickup, v.offers_delivery,
    v.delivery_fee, v.min_order, v.prep_minutes, v.is_open,
    v.is_open and private.vendor_in_hours(v.id, v.timezone),
    private.vendor_orders_today(v.id, v.timezone) >= v.daily_capacity,
    round(extensions.st_y(v.location::extensions.geometry)::numeric, 3)::double precision,
    round(extensions.st_x(v.location::extensions.geometry)::numeric, 3)::double precision,
    rs.avg, rs.cnt,
    v.delivery_radius_km
  from public.vendors v
  cross join lateral (
    select round(avg(r.rating)::numeric, 1) as avg, count(*)::int as cnt
    from public.reviews r where r.vendor_id = v.id and r.hidden_at is null
  ) rs
  where v.id = p_vendor_id
    and private.store_listed(v.id);
$$;

create or replace function public.my_favorites(lat double precision, lng double precision)
returns table (
  id uuid,
  name text,
  vendor_type text,
  tagline text,
  area text,
  city text,
  region text,
  country_code text,
  timezone text,
  offers_pickup boolean,
  offers_delivery boolean,
  delivery_fee numeric,
  min_order numeric,
  prep_minutes integer,
  is_open boolean,
  open_now boolean,
  full_today boolean,
  approx_lat double precision,
  approx_lng double precision,
  distance_m integer,
  rating_avg numeric,
  rating_count integer,
  delivery_radius_km integer,
  delivers_here boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography as g
  )
  select
    v.id, v.name, v.vendor_type, v.tagline, v.area, v.city, v.region, v.country_code, v.timezone,
    v.offers_pickup, v.offers_delivery, v.delivery_fee, v.min_order, v.prep_minutes, v.is_open,
    v.is_open and private.vendor_in_hours(v.id, v.timezone),
    private.vendor_orders_today(v.id, v.timezone) >= v.daily_capacity,
    round(extensions.st_y(v.location::extensions.geometry)::numeric, 3)::double precision,
    round(extensions.st_x(v.location::extensions.geometry)::numeric, 3)::double precision,
    (round(extensions.st_distance(v.location, me.g) / 100) * 100)::int,
    rs.avg, rs.cnt,
    v.delivery_radius_km,
    private.delivers_to(v.location, v.offers_delivery, v.delivery_radius_km, me.g)
  from public.favorites f
  join public.vendors v on v.id = f.vendor_id
  cross join me
  cross join lateral (
    select round(avg(r.rating)::numeric, 1) as avg, count(*)::int as cnt
    from public.reviews r where r.vendor_id = v.id and r.hidden_at is null
  ) rs
  where f.customer_id = (select auth.uid())
    and private.store_listed(v.id)
  order by f.created_at desc;
$$;

create or replace function public.best_sellers(lat double precision, lng double precision, radius_m integer default 10000)
returns table (product_id uuid, vendor_id uuid, sales_rank integer, store_rank integer)
language sql
stable
security definer
set search_path = ''
as $$
  select s.product_id, s.vendor_id, s.sales_rank, s.store_rank
  from private.product_sales_30d(array(
    select v.id
    from public.vendors v
    where extensions.st_dwithin(
      v.location,
      extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography,
      least(greatest(radius_m, 0), 50000)
    )
      and private.store_listed(v.id)
  )) s
  order by s.sales_rank;
$$;

create or replace function public.store_best_sellers(p_vendor_id uuid)
returns table (product_id uuid, store_rank integer)
language sql
stable
security definer
set search_path = ''
as $$
  select s.product_id, s.store_rank
  from private.product_sales_30d(
    case when private.store_listed(p_vendor_id) then array[p_vendor_id] else '{}'::uuid[] end
  ) s
  where s.store_rank <= 3
  order by s.store_rank;
$$;

create or replace function public.popular_near_you(lat double precision, lng double precision, radius_m integer default 10000)
returns table (vendor_id uuid, popular_rank integer)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography as g
  ),
  near as (
    select v.id, extensions.st_distance(v.location, me.g) as d
    from public.vendors v
    cross join me
    where extensions.st_dwithin(v.location, me.g, least(greatest(radius_m, 0), 50000))
      and private.store_listed(v.id)
  ),
  c as (
    select o.vendor_id, count(*) as n
    from public.orders o
    join near on near.id = o.vendor_id
    where o.status = 'completed' and o.created_at >= now() - interval '30 days'
    group by o.vendor_id
  )
  select c.vendor_id, (row_number() over (order by c.n desc, near.d, c.vendor_id))::int as popular_rank
  from c
  join near on near.id = c.vendor_id
  order by popular_rank;
$$;

-- get_my_vendor(): + suspended (the store itself; the vendor sees a notice). Hidden reviews
-- don't matter here. A changed return type needs drop + create.
drop function public.get_my_vendor();

create function public.get_my_vendor()
returns table (
  id uuid,
  owner_id uuid,
  name text,
  vendor_type text,
  tagline text,
  description text,
  area text,
  city text,
  region text,
  country_code text,
  timezone text,
  lat double precision,
  lng double precision,
  pickup_address text,
  contact_phone text,
  offers_pickup boolean,
  offers_delivery boolean,
  delivery_fee numeric,
  min_order numeric,
  prep_minutes integer,
  is_open boolean,
  daily_capacity integer,
  open_now boolean,
  orders_today integer,   -- Klows orders + outside sales (what counts toward the limit)
  outside_today integer,  -- outside sales only
  delivery_radius_km integer,
  suspended boolean       -- Step 17: suspended by Klows (customers can't see or order)
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    v.id, v.owner_id, v.name, v.vendor_type, v.tagline, v.description, v.area, v.city,
    v.region, v.country_code, v.timezone,
    extensions.st_y(v.location::extensions.geometry),
    extensions.st_x(v.location::extensions.geometry),
    v.pickup_address, v.contact_phone, v.offers_pickup, v.offers_delivery, v.delivery_fee,
    v.min_order, v.prep_minutes, v.is_open, v.daily_capacity,
    v.is_open and private.vendor_in_hours(v.id, v.timezone),
    private.vendor_orders_today(v.id, v.timezone),
    private.vendor_outside_today(v.id, v.timezone),
    v.delivery_radius_km,
    v.suspended_at is not null
  from public.vendors v
  where v.owner_id = (select auth.uid());
$$;

revoke execute on function public.get_my_vendor() from public, anon;
grant execute on function public.get_my_vendor() to authenticated;

-- ---------------------------------------------------------------------------
-- place_order(): + ACCOUNT_SUSPENDED (the customer) and STORE_SUSPENDED (the store or its
-- owner). Same signature, so grants are kept. Everything else is unchanged.
-- ---------------------------------------------------------------------------

create or replace function public.place_order(
  p_vendor_id uuid,
  p_fulfillment public.fulfillment_type,
  p_items jsonb,
  p_delivery_address text default null,
  p_note text default null,
  p_ready_at timestamptz default null,
  p_delivery_lat double precision default null,
  p_delivery_lng double precision default null,
  p_delivery_source text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v public.vendors;
  v_address text := nullif(trim(p_delivery_address), '');
  v_note text := nullif(trim(p_note), '');
  v_fee numeric(10, 2) := 0;
  v_subtotal numeric(10, 2) := 0;
  v_lines private.order_line[];
  v_line private.order_line;
  v_pids uuid[];
  v_earliest timestamptz;
  v_order_id bigint;
  v_product public.products;
  v_bad record;
  v_unit numeric(10, 2);
  v_spot extensions.geography;
begin
  if v_uid is null or not exists (
    select 1 from public.profiles p where p.id = v_uid and p.role = 'customer'
  ) then
    raise exception 'NOT_CUSTOMER';
  end if;

  if not public.my_account_active() then
    raise exception 'ACCOUNT_SUSPENDED';
  end if;

  -- Lock the vendor row so capacity checks for this store run one at a time.
  select * into v from public.vendors where id = p_vendor_id for update;
  if not found then
    raise exception 'VENDOR_NOT_FOUND';
  end if;

  if not private.store_listed(v.id) then
    raise exception 'STORE_SUSPENDED';
  end if;

  if not v.is_open then
    raise exception 'STORE_CLOSED';
  end if;

  if not private.vendor_in_hours(v.id, v.timezone) then
    raise exception 'OUTSIDE_HOURS';
  end if;

  if p_fulfillment = 'pickup' then
    if not v.offers_pickup then
      raise exception 'PICKUP_NOT_OFFERED';
    end if;
    v_address := null;
  elsif p_fulfillment = 'delivery' then
    if not v.offers_delivery then
      raise exception 'DELIVERY_NOT_OFFERED';
    end if;
    if v_address is null then
      raise exception 'ADDRESS_REQUIRED';
    end if;
    -- A real spot: GPS or a map pin, never the app's default location.
    if p_delivery_lat is null or p_delivery_lng is null
      or coalesce(p_delivery_source, '') not in ('gps', 'pin')
      or not (p_delivery_lat between -90 and 90) or not (p_delivery_lng between -180 and 180)
    then
      raise exception 'LOCATION_REQUIRED';
    end if;
    v_spot := extensions.st_setsrid(
      extensions.st_makepoint(p_delivery_lng, p_delivery_lat), 4326
    )::extensions.geography;
    if not private.delivers_to(v.location, v.offers_delivery, v.delivery_radius_km, v_spot) then
      raise exception 'OUTSIDE_DELIVERY_AREA';
    end if;
    v_fee := v.delivery_fee;
  else
    raise exception 'INVALID_FULFILLMENT';
  end if;

  -- When the food can be ready, in the store's own time zone.
  v_earliest := private.earliest_ready(v.prep_minutes, p_fulfillment);
  if p_ready_at is null then
    -- ASAP: the store must still be open when the food is ready.
    if not private.vendor_open_at(v.id, v.timezone, v_earliest) then
      raise exception 'READY_OUTSIDE_HOURS';
    end if;
  else
    -- A time today (the store's today), inside its hours, not before its prep time.
    if (p_ready_at at time zone v.timezone)::date <> (now() at time zone v.timezone)::date
      or not private.vendor_open_at(v.id, v.timezone, p_ready_at) then
      raise exception 'READY_OUTSIDE_HOURS';
    end if;
    if p_ready_at < v_earliest then
      raise exception 'READY_TOO_SOON';
    end if;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_CART';
  end if;

  -- Parse items into lines. A missing or null "options" counts as no options. The same
  -- product with the same options listed twice is merged; different options stay apart.
  begin
    select array_agg(row(s.pid, s.qty, s.opts)::private.order_line)
    into v_lines
    from (
      select l.pid, sum(l.qty)::int as qty, l.opts
      from (
        select
          (e ->> 'product_id')::uuid as pid,
          (e ->> 'qty')::int as qty,
          coalesce((
            select array_agg(distinct x::uuid order by x::uuid)
            from jsonb_array_elements_text(
              case when e -> 'options' is null or jsonb_typeof(e -> 'options') = 'null'
                then '[]'::jsonb else e -> 'options' end
            ) x
          ), '{}'::uuid[]) as opts
        from jsonb_array_elements(p_items) e
      ) l
      group by l.pid, l.opts
    ) s;
  exception when others then
    raise exception 'INVALID_ITEMS';
  end;

  if exists (select 1 from unnest(v_lines) l where l.pid is null) then
    raise exception 'INVALID_ITEMS';
  end if;

  if exists (select 1 from unnest(v_lines) l where l.qty is null or l.qty < 1 or l.qty > 99) then
    raise exception 'INVALID_QTY';
  end if;

  select array_agg(distinct l.pid) into v_pids from unnest(v_lines) l;

  if (
    select count(*) from public.products p where p.id = any (v_pids) and p.vendor_id = v.id
  ) <> cardinality(v_pids) then
    raise exception 'PRODUCT_NOT_FOUND';
  end if;

  if exists (select 1 from public.products p where p.id = any (v_pids) and not p.is_available) then
    raise exception 'PRODUCT_UNAVAILABLE';
  end if;

  -- Options, line by line. Prices always come from the database, never from the browser.
  foreach v_line in array v_lines loop
    select * into v_product from public.products where id = v_line.pid;

    -- Every chosen option is one of this product's.
    if exists (
      select 1 from unnest(v_line.opts) x
      where not exists (
        select 1 from public.options o
        join public.option_groups g on g.id = o.group_id
        where o.id = x and g.product_id = v_line.pid
      )
    ) then
      raise exception 'OPTION_NOT_FOUND'
        using detail = jsonb_build_object('product', v_product.name)::text;
    end if;

    -- A chosen option was switched off.
    select g.name as gname into v_bad
    from public.options o join public.option_groups g on g.id = o.group_id
    where o.id = any (v_line.opts) and not o.is_available
    order by g.sort_order, o.sort_order
    limit 1;
    if found then
      raise exception 'OPTION_UNAVAILABLE'
        using detail = jsonb_build_object('product', v_product.name, 'group', v_bad.gname)::text;
    end if;

    -- A required group with no available option left: the product can't be ordered.
    select g.name as gname into v_bad
    from public.option_groups g
    where g.product_id = v_line.pid and g.required
      and not exists (select 1 from public.options o where o.group_id = g.id and o.is_available)
    order by g.sort_order
    limit 1;
    if found then
      raise exception 'OPTION_UNAVAILABLE'
        using detail = jsonb_build_object('product', v_product.name, 'group', v_bad.gname)::text;
    end if;

    -- Each group: required ones need a choice; 'one' allows one, 'many' up to max_choices.
    for v_bad in
      select g.name as gname, g.kind, g.required, g.max_choices,
        (select count(*) from public.options o where o.group_id = g.id and o.id = any (v_line.opts)) as chosen
      from public.option_groups g
      where g.product_id = v_line.pid
      order by g.sort_order
    loop
      if v_bad.required and v_bad.chosen = 0 then
        raise exception 'OPTION_REQUIRED'
          using detail = jsonb_build_object('product', v_product.name, 'group', v_bad.gname)::text;
      end if;
      if (v_bad.kind = 'one' and v_bad.chosen > 1)
        or (v_bad.kind = 'many' and v_bad.chosen > v_bad.max_choices) then
        raise exception 'TOO_MANY_OPTIONS'
          using detail = jsonb_build_object(
            'product', v_product.name, 'group', v_bad.gname,
            'max', case when v_bad.kind = 'one' then 1 else v_bad.max_choices end
          )::text;
      end if;
    end loop;

    select v_product.price + coalesce(sum(o.extra_price), 0) into v_unit
    from public.options o where o.id = any (v_line.opts);
    v_subtotal := v_subtotal + v_unit * v_line.qty;
  end loop;

  if v_subtotal < v.min_order then
    raise exception 'BELOW_MIN_ORDER';
  end if;

  -- Klows orders today + sales outside Klows today.
  if private.vendor_orders_today(v.id, v.timezone) >= v.daily_capacity then
    raise exception 'FULLY_BOOKED';
  end if;

  insert into public.orders (
    customer_id, vendor_id, fulfillment, delivery_address, delivery_location,
    subtotal, delivery_fee, total, payment_method, status, note, requested_at
  )
  values (
    v_uid, v.id, p_fulfillment, v_address, v_spot,
    v_subtotal, v_fee, v_subtotal + v_fee, 'cash', 'pending', v_note, p_ready_at
  )
  returning id into v_order_id;

  -- Name, unit price and options are copied, so later menu changes never alter an order.
  foreach v_line in array v_lines loop
    insert into public.order_items (order_id, product_id, name, price, qty, options)
    select
      v_order_id, p.id, p.name,
      p.price + coalesce((select sum(o.extra_price) from public.options o where o.id = any (v_line.opts)), 0),
      v_line.qty,
      coalesce((
        select jsonb_agg(jsonb_build_object('group', g.name, 'name', o.name, 'extra_price', o.extra_price)
          order by g.sort_order, o.sort_order)
        from public.options o join public.option_groups g on g.id = o.group_id
        where o.id = any (v_line.opts)
      ), '[]'::jsonb)
    from public.products p
    where p.id = v_line.pid;
  end loop;

  insert into public.order_status_history (order_id, status, changed_by)
  values (v_order_id, 'pending', v_uid);

  return v_order_id;
end;
$$;
