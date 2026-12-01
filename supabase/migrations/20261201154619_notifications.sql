-- Step 15: in-app notifications.
-- 1. notifications: one row per thing a user should know about. Only database triggers
--    create them (nobody inserts from the browser). A user reads only their own rows and may
--    change only read_at (set once, never cleared).
-- 2. Triggers (never about your own action; scripts with the secret key, which have no
--    auth.uid(), e.g. the seed's past orders, create none):
--    - first status row of an order (place_order) -> the vendor: new_order
--    - a status change by the vendor -> the customer: order_status
--    - a cancel by the customer -> the vendor: order_status
--    - a chat message -> the other person: message. Grouped: at most one UNREAD message
--      notification per user per order; a new message updates it (latest text, count,
--      created_at = now). Once it is read, the next message starts a new one.
--    - a new review -> the vendor: review; the vendor's reply -> the customer: review_reply
-- 3. mark_notifications_read(ids) (security invoker): the listed ones, or all when null.
-- Texts hold no prices, so money is still only formatted by the app (formatPrice).

create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('new_order', 'order_status', 'message', 'review', 'review_reply')),
  title text not null check (char_length(title) between 1 and 160),
  body text not null default '' check (char_length(body) <= 400),
  -- The page to open: always a path inside the app.
  link text not null check (link like '/%' and link not like '//%'),
  order_id bigint references public.orders (id) on delete cascade,
  -- Messages grouped into this row (kind 'message' only; 1 otherwise).
  message_count integer not null default 1 check (message_count >= 1),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index notifications_user_idx on public.notifications (user_id, created_at desc, id desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;
-- The grouping rule: one unread chat notification per user per order.
create unique index notifications_one_unread_chat on public.notifications (user_id, order_id)
  where kind = 'message' and read_at is null;

alter table public.notifications enable row level security;

-- Read your own; change only read_at. No insert, no delete (triggers only).
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create policy "Users read their own notifications" on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Users mark their own notifications read" on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- read_at: set once, to the time it was marked; never cleared, never a made-up time.
-- (The chat trigger's grouped update leaves read_at alone, so it passes through.)
create function private.notifications_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.read_at is distinct from old.read_at then
    new.read_at := coalesce(old.read_at, now());
  end if;
  return new;
end;
$$;

create trigger notifications_before_update
  before update on public.notifications
  for each row execute function private.notifications_before_update();

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Shortens text for a notification ("…" when cut).
create function private.shorten(p_text text, p_max integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when char_length(t) <= p_max then t
    else rtrim(left(t, p_max - 1)) || '…'
  end
  from (select regexp_replace(trim(coalesce(p_text, '')), '\s+', ' ', 'g') as t) s;
$$;

-- Adds one notification, unless it would go to the person who did it.
create function private.notify(
  p_user uuid,
  p_actor uuid,
  p_kind text,
  p_title text,
  p_body text,
  p_link text,
  p_order_id bigint
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user is null or p_user = p_actor then
    return;
  end if;
  insert into public.notifications (user_id, kind, title, body, link, order_id)
  values (p_user, p_kind, private.shorten(p_title, 160), private.shorten(p_body, 400), p_link, p_order_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Orders: new order and status changes (from order_status_history, which place_order()
-- writes after the items, and update_order_status() writes on every change).
-- ---------------------------------------------------------------------------

create function private.notify_order_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  o public.orders;
  v_owner uuid;
  v_store text;
  v_tz text;
  v_customer text;
  v_items integer;
  v_when text;
  v_text text;
begin
  if v_actor is null then
    return null; -- scripts with the secret key (seed, test setup)
  end if;

  select * into o from public.orders where id = new.order_id;
  select v.owner_id, v.name, v.timezone into v_owner, v_store, v_tz
  from public.vendors v where v.id = o.vendor_id;
  v_customer := private.short_name((select p.full_name from public.profiles p where p.id = o.customer_id));

  if new.status = 'pending' then
    select coalesce(sum(i.qty), 0)::integer into v_items from public.order_items i where i.order_id = o.id;
    v_when := case
      when o.requested_at is null then 'ASAP'
      else 'For ' || to_char(o.requested_at at time zone v_tz, 'FMHH12:MI AM')
    end;
    perform private.notify(
      v_owner, v_actor, 'new_order',
      'New order #' || o.id,
      v_customer || ' · ' || v_items || case when v_items = 1 then ' item' else ' items' end
        || ' · ' || case when o.fulfillment = 'delivery' then 'Delivery' else 'Pickup' end
        || ' · ' || v_when,
      '/vendor/orders/' || o.id, o.id
    );
    return null;
  end if;

  if v_actor = o.customer_id then
    -- The customer's own change (cancel while pending): tell the vendor.
    perform private.notify(
      v_owner, v_actor, 'order_status',
      'Order #' || o.id || ' cancelled',
      v_customer || ' cancelled the order.',
      '/vendor/orders/' || o.id, o.id
    );
    return null;
  end if;

  v_text := case new.status
    when 'accepted' then v_store || ' accepted your order.'
    when 'preparing' then v_store || ' is preparing your order.'
    when 'ready_for_pickup' then 'Your order is ready for pickup.'
    when 'out_for_delivery' then 'Your order is on the way.'
    when 'completed' then 'Your order is complete. How was it? Rate your order.'
    when 'declined' then v_store || ' declined your order' || coalesce(': ' || new.reason, '') || '.'
    when 'cancelled' then v_store || ' cancelled your order' || coalesce(': ' || new.reason, '') || '.'
    else v_store || ' updated your order.'
  end;
  perform private.notify(o.customer_id, v_actor, 'order_status', 'Order #' || o.id, v_text, '/orders/' || o.id, o.id);
  return null;
end;
$$;

create trigger notify_order_status
  after insert on public.order_status_history
  for each row execute function private.notify_order_status();

-- ---------------------------------------------------------------------------
-- Chat: one unread notification per user per order, updated by each new message.
-- ---------------------------------------------------------------------------

create function private.notify_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  o public.orders;
  v_owner uuid;
  v_store text;
  v_to uuid;
  v_from text;
  v_link text;
  v_body text := private.shorten(new.body, 100);
begin
  if v_actor is null then
    return null;
  end if;

  select * into o from public.orders where id = new.order_id;
  select v.owner_id, v.name into v_owner, v_store from public.vendors v where v.id = o.vendor_id;

  if new.sender_id = o.customer_id then
    v_to := v_owner;
    v_from := private.short_name((select p.full_name from public.profiles p where p.id = o.customer_id));
    v_link := '/vendor/orders/' || o.id || '/chat';
  else
    v_to := o.customer_id;
    v_from := v_store;
    v_link := '/orders/' || o.id || '/chat';
  end if;
  if v_to is null or v_to = new.sender_id then
    return null;
  end if;

  -- The messages trigger holds a lock per sender and order, and only one person sends to
  -- each recipient in an order, so two messages can't race here; the unique index still
  -- guarantees one unread row.
  insert into public.notifications (user_id, kind, title, body, link, order_id, message_count)
  values (v_to, 'message', private.shorten(v_from || ': 1 new message', 160), v_body, v_link, o.id, 1)
  on conflict (user_id, order_id) where kind = 'message' and read_at is null
  do update set
    message_count = public.notifications.message_count + 1,
    title = private.shorten(v_from || ': ' || (public.notifications.message_count + 1) || ' new messages', 160),
    body = excluded.body,
    created_at = now();
  return null;
end;
$$;

create trigger notify_message
  after insert on public.messages
  for each row execute function private.notify_message();

-- ---------------------------------------------------------------------------
-- Reviews: a new review -> the vendor; the vendor's reply -> the customer.
-- ---------------------------------------------------------------------------

create function private.notify_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_owner uuid;
  v_store text;
begin
  if v_actor is null then
    return null;
  end if;
  select v.owner_id, v.name into v_owner, v_store from public.vendors v where v.id = new.vendor_id;

  if tg_op = 'INSERT' then
    perform private.notify(
      v_owner, v_actor, 'review',
      'New ' || new.rating || '-star review',
      new.reviewer_name || ' · Order #' || new.order_id
        || coalesce(': "' || private.shorten(new.comment, 120) || '"', ''),
      '/vendor/reviews', new.order_id
    );
  elsif old.vendor_reply is null and new.vendor_reply is not null then
    perform private.notify(
      new.customer_id, v_actor, 'review_reply',
      v_store || ' replied to your review',
      private.shorten(new.vendor_reply, 120),
      '/orders/' || new.order_id || '#rate', new.order_id
    );
  end if;
  return null;
end;
$$;

create trigger notify_review_insert
  after insert on public.reviews
  for each row execute function private.notify_review();

create trigger notify_review_reply
  after update of vendor_reply on public.reviews
  for each row execute function private.notify_review();

revoke all on function
  private.notifications_before_update(),
  private.shorten(text, integer),
  private.notify(uuid, uuid, text, text, text, text, bigint),
  private.notify_order_status(),
  private.notify_message(),
  private.notify_review()
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Mark read
-- ---------------------------------------------------------------------------

-- Marks your own unread notifications read: the listed ids, or all of them when p_ids is
-- null. Returns how many were marked. RLS limits it to your own rows.
create function public.mark_notifications_read(p_ids bigint[] default null)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  n integer;
begin
  if auth.uid() is null then
    return 0;
  end if;
  update public.notifications
  set read_at = now()
  where user_id = auth.uid()
    and read_at is null
    and (p_ids is null or id = any (p_ids));
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.mark_notifications_read(bigint[]) from public, anon;
grant execute on function public.mark_notifications_read(bigint[]) to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime: new rows and grouped chat updates (RLS limits events to your own rows).
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table public.notifications;
