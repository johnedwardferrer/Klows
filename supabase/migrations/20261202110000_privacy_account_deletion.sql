-- Step 18: privacy notice, consent and account deletion (Data Privacy Act of 2012, RA 10173).
--
-- 1. Consent: profiles.privacy_consent_at + privacy_version, filled in by the sign-up trigger
--    from the sign-up data (the form's required checkbox sends the notice version), or later
--    by accept_privacy_notice() (the one-time "Review and accept" screen). Users can't write
--    them directly (no update grant).
-- 2. A deleted account leaves a "Deleted user" profile with no personal details
--    (profiles.deleted_at), so the other side's past orders, reviews and messages stay. The
--    profile no longer cascades from auth.users: a trigger deletes the profile when its login
--    is deleted, UNLESS it is such a leftover (so every script's cleanup works as before).
-- 3. delete_account(user id): the server only (secret key; never the browser), after it has
--    checked the password. Refused while the user has active orders (ACTIVE_ORDERS). One
--    transaction. The server then deletes the vendor's photos and the login.
-- 4. A deleted account counts as inactive (my_account_active()), so a login token that is
--    still valid for a while can't order, message, review, reply or report; its store is
--    unlisted (store_listed()); nobody sends it notifications; it can't edit the profile.

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column privacy_consent_at timestamptz,
  add column privacy_version text check (privacy_version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  add column deleted_at timestamptz;
-- profiles: the table-wide select grant (own row only, RLS) covers the new columns; the update
-- grant stays (full_name, phone, address).

-- A deleted store keeps its name (customers' past orders) but loses its pin.
alter table public.vendors add column deleted_at timestamptz; -- hidden (no grant)
alter table public.vendors alter column location drop not null;
alter table public.vendors alter column public_location drop not null;
alter table public.vendors add constraint vendors_location_required
  check (deleted_at is not null or (location is not null and public_location is not null));

-- A deleted customer's orders lose the delivery address, spot and note.
alter table public.orders add column anonymized_at timestamptz; -- hidden (no grant)

do $$
declare
  v_name text;
begin
  select c.conname into v_name
  from pg_constraint c
  where c.conrelid = 'public.orders'::regclass
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) ilike '%delivery_address IS NOT NULL%';
  if v_name is null then
    raise exception 'orders delivery address check not found';
  end if;
  execute format('alter table public.orders drop constraint %I', v_name);
end;
$$;

alter table public.orders add constraint orders_delivery_address_required
  check (fulfillment = 'pickup' or delivery_address is not null or anonymized_at is not null);

-- ---------------------------------------------------------------------------
-- The profile no longer cascades from auth.users (a trigger does it instead).
-- ---------------------------------------------------------------------------

do $$
declare
  v_name text;
begin
  select c.conname into v_name
  from pg_constraint c
  where c.conrelid = 'public.profiles'::regclass
    and c.contype = 'f'
    and c.confrelid = 'auth.users'::regclass;
  if v_name is null then
    raise exception 'profiles -> auth.users foreign key not found';
  end if;
  execute format('alter table public.profiles drop constraint %I', v_name);
end;
$$;

-- Deleting a login deletes its profile (and so, by cascade, everything that hangs off it),
-- except a "Deleted user" profile, which stays for the other side's records.
create function private.auth_user_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.profiles where id = old.id and deleted_at is null;
  return old;
end;
$$;

revoke all on function private.auth_user_deleted() from public, anon, authenticated;

create trigger on_auth_user_deleted
  after delete on auth.users
  for each row execute function private.auth_user_deleted();

-- ---------------------------------------------------------------------------
-- Sign-up: + the Privacy Notice version the person agreed to (from the sign-up data).
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version text := new.raw_user_meta_data ->> 'privacy_version';
  v_agreed boolean := coalesce(v_version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$', false);
begin
  insert into public.profiles (id, role, full_name, phone, address, privacy_consent_at, privacy_version)
  values (
    new.id,
    case when new.raw_user_meta_data ->> 'role' = 'vendor'
      then 'vendor'::public.user_role
      else 'customer'::public.user_role
    end,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      split_part(new.email, '@', 1)
    ),
    nullif(trim(new.raw_user_meta_data ->> 'phone'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'address'), ''),
    case when v_agreed then now() end,
    case when v_agreed then v_version end
  );
  return new;
end;
$$;

-- The "Review and accept the Privacy Notice" screen. NOT_LOGGED_IN, INVALID_VERSION,
-- ACCOUNT_NOT_FOUND (none, or deleted).
create function public.accept_privacy_notice(p_version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'NOT_LOGGED_IN';
  end if;
  if p_version is null or p_version !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'INVALID_VERSION';
  end if;
  update public.profiles
  set privacy_consent_at = now(), privacy_version = p_version
  where id = v_uid and deleted_at is null;
  if not found then
    raise exception 'ACCOUNT_NOT_FOUND';
  end if;
end;
$$;

revoke all on function public.accept_privacy_notice(text) from public, anon;
grant execute on function public.accept_privacy_notice(text) to authenticated;

-- ---------------------------------------------------------------------------
-- A deleted account is inactive; its store is unlisted.
-- ---------------------------------------------------------------------------

create or replace function public.my_account_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.suspended_at is null and p.deleted_at is null
  );
$$;

create or replace function private.store_listed(p_vendor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select v.suspended_at is null and v.deleted_at is null
      and o.suspended_at is null and o.deleted_at is null
    from public.vendors v
    join public.profiles o on o.id = v.owner_id
    where v.id = p_vendor_id
  ), false);
$$;

-- A deleted account can't change its leftover profile.
drop policy "Users update their own profile" on public.profiles;

create policy "Users update their own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) and deleted_at is null)
  with check (id = (select auth.uid()) and deleted_at is null);

-- Nobody sends a deleted account notifications (e.g. a chat message on an order that ended
-- less than 24 hours ago).
create function private.notifications_skip_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.profiles p where p.id = new.user_id and p.deleted_at is not null) then
    return null;
  end if;
  return new;
end;
$$;

revoke all on function private.notifications_skip_deleted() from public, anon, authenticated;

create trigger notifications_skip_deleted
  before insert on public.notifications
  for each row execute function private.notifications_skip_deleted();

-- ---------------------------------------------------------------------------
-- delete_account(): run by our server only (secret key), after the password check.
-- Returns the account's role. Error codes USER_NOT_FOUND, CANNOT_DELETE_ADMIN, ACTIVE_ORDERS.
-- Already deleted: returns the role again (the server can finish a deletion that stopped
-- half-way: photos and the login).
-- ---------------------------------------------------------------------------

create function public.delete_account(p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.profiles;
  v_store uuid;
  v_name text;
begin
  select * into p from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'USER_NOT_FOUND';
  end if;
  if p.deleted_at is not null then
    return p.role::text;
  end if;
  if p.role = 'admin' then
    raise exception 'CANNOT_DELETE_ADMIN';
  end if;

  -- Lock the store: place_order() locks it too, so no new order slips in while we check.
  select v.id into v_store from public.vendors v where v.owner_id = p_user_id for update;

  if exists (
    select 1 from public.orders o
    where (o.customer_id = p_user_id or o.vendor_id = v_store)
      and o.status in ('pending', 'accepted', 'preparing', 'ready_for_pickup', 'out_for_delivery')
  ) then
    raise exception 'ACTIVE_ORDERS';
  end if;

  -- The name others saw ("Juan D.") in their notifications about this person's orders.
  v_name := private.short_name(p.full_name);
  update public.notifications n
  set title = private.shorten(case when v_name <> '' then replace(n.title, v_name, 'Deleted user') else n.title end, 160),
      body = private.shorten(case
        when n.kind = 'message' then 'Message removed'
        when n.kind = 'review' then 'Deleted user · Order #' || n.order_id
        when v_name <> '' then replace(n.body, v_name, 'Deleted user')
        else n.body
      end, 400)
  where n.user_id <> p_user_id
    and n.order_id in (select o.id from public.orders o where o.customer_id = p_user_id);

  -- As a customer: past orders stay for the store, without personal details.
  update public.orders
  set delivery_address = null, delivery_location = null, note = null, anonymized_at = now()
  where customer_id = p_user_id;
  update public.reviews set comment = null, reviewer_name = 'Deleted user' where customer_id = p_user_id;
  delete from public.favorites where customer_id = p_user_id;

  -- Messages stay (the other side sees that they existed), without their text.
  update public.messages set body = 'Message removed' where sender_id = p_user_id;

  if v_store is not null then
    -- Customers' notifications about this store's chat messages and replies.
    update public.notifications n
    set body = case n.kind when 'message' then 'Message removed' else 'Reply removed' end
    where n.user_id <> p_user_id
      and n.kind in ('message', 'review_reply')
      and n.order_id in (select o.id from public.orders o where o.vendor_id = v_store);

    update public.reviews set vendor_reply = null where vendor_id = v_store and vendor_reply is not null;
    -- Order lines keep their copied name and price (order_items.product_id becomes null).
    delete from public.products where vendor_id = v_store;
    delete from public.operating_hours where vendor_id = v_store;
    delete from public.outside_sales where vendor_id = v_store;
    delete from public.favorites where vendor_id = v_store;
    -- The name stays on customers' past orders; the rest goes.
    update public.vendors
    set deleted_at = now(), is_open = false, location = null, pickup_address = null,
        contact_phone = null, tagline = null, description = null, area = null
    where id = v_store;
  end if;

  delete from public.notifications where user_id = p_user_id;
  update public.profiles
  set full_name = 'Deleted user', phone = null, address = null, deleted_at = now()
  where id = p_user_id;

  return p.role::text;
end;
$$;

revoke all on function public.delete_account(uuid) from public, anon, authenticated;
grant execute on function public.delete_account(uuid) to service_role;
