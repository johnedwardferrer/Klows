-- Step 14: order chat.
-- 1. orders.ended_at: when the order became completed, declined or cancelled. Set only by
--    update_order_status() (and backfilled here from the status history). The chat's
--    24-hour limit uses it, so other updates to an order (later steps) never reopen a chat.
-- 2. messages: text chat inside one order, between that order's customer and that store's
--    owner. Anyone else sees nothing. Sending is allowed while the order is active and until
--    24 hours after it ended; then the chat is read-only. At most about 1 message per second.
-- 3. send_message(), mark_chat_read(), my_unread_messages(): the app's way in, all security
--    invoker, so the RLS policies below decide; the table rules hold for a direct insert too.
-- 4. vendor_orders() / customer_orders() also return ended_at.

-- ---------------------------------------------------------------------------
-- orders.ended_at
-- ---------------------------------------------------------------------------

alter table public.orders add column ended_at timestamptz;

-- Existing ended orders: the time of their last completed/declined/cancelled history row.
-- An ended order with no such row keeps null, which counts as a closed chat.
update public.orders o
set ended_at = h.created_at
from (
  select distinct on (order_id) order_id, created_at
  from public.order_status_history
  where status in ('completed', 'declined', 'cancelled')
  order by order_id, created_at desc, id desc
) h
where h.order_id = o.id
  and o.status in ('completed', 'declined', 'cancelled');

grant select (ended_at) on public.orders to authenticated;

-- Same rules as before; it now also sets ended_at when the order ends.
create or replace function public.update_order_status(
  p_order_id bigint,
  p_new_status public.order_status,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  o public.orders;
  v_actor text;
  v_ok boolean;
  v_reason text := nullif(trim(p_reason), '');
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found or v_uid is null then
    raise exception 'ORDER_NOT_FOUND';
  end if;

  if exists (select 1 from public.vendors v where v.id = o.vendor_id and v.owner_id = v_uid) then
    v_actor := 'vendor';
  elsif o.customer_id = v_uid then
    v_actor := 'customer';
  else
    raise exception 'ORDER_NOT_FOUND';
  end if;

  if v_actor = 'customer' then
    v_ok := o.status = 'pending' and p_new_status = 'cancelled';
  else
    v_ok := case o.status
      when 'pending' then p_new_status in ('accepted', 'declined')
      when 'accepted' then p_new_status in ('preparing', 'cancelled')
      when 'preparing' then
        p_new_status = 'cancelled'
        or (p_new_status = 'ready_for_pickup' and o.fulfillment = 'pickup')
        or (p_new_status = 'out_for_delivery' and o.fulfillment = 'delivery')
      when 'ready_for_pickup' then p_new_status = 'completed'
      when 'out_for_delivery' then p_new_status = 'completed'
      else false
    end;
  end if;

  if not v_ok then
    raise exception 'INVALID_TRANSITION';
  end if;

  if v_actor = 'vendor' and p_new_status in ('declined', 'cancelled') then
    if v_reason is null then
      raise exception 'REASON_REQUIRED';
    end if;
    if v_reason not in ('No capacity left', 'Closed', 'Too far', 'Not enough time') then
      raise exception 'INVALID_REASON';
    end if;
  elsif v_actor = 'customer' then
    v_reason := left(v_reason, 200);
  else
    v_reason := null;
  end if;

  update public.orders
  set status = p_new_status,
      updated_at = now(),
      ended_at = case when p_new_status in ('completed', 'declined', 'cancelled') then now() else ended_at end
  where id = o.id;

  insert into public.order_status_history (order_id, status, reason, changed_by)
  values (o.id, p_new_status, v_reason, v_uid);
end;
$$;

-- ---------------------------------------------------------------------------
-- The chat rule: open while the order is active, and until 24 hours after it ended.
-- Pure (no table access), so the RLS policy and send_message() share it.
-- ---------------------------------------------------------------------------

create function public.chat_open(p_status public.order_status, p_ended_at timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select case
    when p_status in ('completed', 'declined', 'cancelled') then
      p_ended_at is not null and p_ended_at > now() - interval '24 hours'
    else true
  end;
$$;

-- ---------------------------------------------------------------------------
-- messages
-- ---------------------------------------------------------------------------

create table public.messages (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index messages_order_idx on public.messages (order_id, id);
create index messages_unread_idx on public.messages (order_id) where read_at is null;

alter table public.messages enable row level security;

-- Grants: send only order_id and body (the trigger fills in the rest); change only read_at.
-- No delete, no edit.
revoke all on public.messages from anon, authenticated;
grant select on public.messages to authenticated;
grant insert (order_id, body) on public.messages to authenticated;
grant update (read_at) on public.messages to authenticated;

-- Read: when the order is visible (orders RLS: its customer or the store's owner).
create policy "Order members read the chat" on public.messages
  for select to authenticated
  using (exists (select 1 from public.orders o where o.id = messages.order_id));

-- Send: as yourself, into a visible order whose chat is still open.
create policy "Order members send while the chat is open" on public.messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.orders o
      where o.id = messages.order_id and public.chat_open(o.status, o.ended_at)
    )
  );

-- Mark read: only the other person's messages, in a visible order.
create policy "Order members mark the other's messages read" on public.messages
  for update to authenticated
  using (
    sender_id <> (select auth.uid())
    and exists (select 1 from public.orders o where o.id = messages.order_id)
  )
  with check (sender_id <> (select auth.uid()));

-- Before insert: the sender is the caller, the time is now, unread, body trimmed; at most
-- one message per second per person per order. Scripts using the secret key (no
-- auth.uid(), e.g. tests and the seed) may set sender_id and created_at themselves.
create function private.messages_before_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is not null then
    new.sender_id := v_uid;
    new.created_at := now();
    new.read_at := null;
  end if;
  new.body := regexp_replace(coalesce(new.body, ''), '^\s+|\s+$', '', 'g');

  -- One sender at a time per order, so two quick sends can't both pass the check below.
  perform pg_advisory_xact_lock(hashtextextended('chat:' || new.order_id || ':' || new.sender_id, 0));
  if v_uid is not null and exists (
    select 1 from public.messages m
    where m.order_id = new.order_id
      and m.sender_id = new.sender_id
      and m.created_at > clock_timestamp() - interval '1 second'
  ) then
    raise exception 'TOO_FAST';
  end if;
  return new;
end;
$$;

create trigger messages_before_insert
  before insert on public.messages
  for each row execute function private.messages_before_insert();

-- Before update: read_at is set once, to the time it was marked, and never cleared.
create function private.messages_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    new.read_at := coalesce(old.read_at, now());
  end if;
  return new;
end;
$$;

create trigger messages_before_update
  before update on public.messages
  for each row execute function private.messages_before_update();

-- Trigger functions run as the table's triggers only.
revoke execute on function private.messages_before_insert(), private.messages_before_update()
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------------

-- Sends one message and returns it.
-- Error codes: ORDER_NOT_FOUND (also someone else's order), EMPTY_MESSAGE, MESSAGE_TOO_LONG,
--   CHAT_CLOSED, TOO_FAST (from the trigger).
create function public.send_message(p_order_id bigint, p_body text)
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

-- Marks the other person's messages in one order as read; returns how many were marked.
create function public.mark_chat_read(p_order_id bigint)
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
  update public.messages
  set read_at = now()
  where order_id = p_order_id and sender_id <> auth.uid() and read_at is null;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Unread messages from the other person, per order (only orders with any).
create function public.my_unread_messages()
returns table (order_id bigint, unread integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select m.order_id, count(*)::integer
  from public.messages m
  where m.read_at is null and m.sender_id <> (select auth.uid())
  group by m.order_id;
$$;

-- ---------------------------------------------------------------------------
-- Reading functions: also return ended_at (the return type changes, so drop first).
-- ---------------------------------------------------------------------------

drop function public.vendor_orders(bigint);
drop function public.customer_orders(bigint);

create function public.vendor_orders(p_order_id bigint default null)
returns table (
  id bigint,
  vendor_id uuid,
  status public.order_status,
  fulfillment public.fulfillment_type,
  subtotal numeric,
  delivery_fee numeric,
  total numeric,
  payment_method text,
  note text,
  created_at timestamptz,
  updated_at timestamptz,
  ended_at timestamptz,
  requested_at timestamptz,
  customer_name text,
  customer_phone text,
  delivery_address text,
  items jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    o.id, o.vendor_id, o.status, o.fulfillment, o.subtotal, o.delivery_fee, o.total,
    o.payment_method, o.note, o.created_at, o.updated_at, o.ended_at, o.requested_at,
    c.full_name,
    case when private.order_was_accepted(o.id) then c.phone end,
    case when private.order_was_accepted(o.id) then o.delivery_address end,
    (
      select coalesce(jsonb_agg(jsonb_build_object(
        'product_id', i.product_id, 'name', i.name, 'price', i.price, 'qty', i.qty,
        'options', i.options
      ) order by i.id), '[]'::jsonb)
      from public.order_items i where i.order_id = o.id
    )
  from public.orders o
  join public.vendors v on v.id = o.vendor_id
  join public.profiles c on c.id = o.customer_id
  where v.owner_id = (select auth.uid())
    and (p_order_id is null or o.id = p_order_id)
  order by o.created_at desc;
$$;

create function public.customer_orders(p_order_id bigint default null)
returns table (
  id bigint,
  vendor_id uuid,
  vendor_name text,
  vendor_phone text,
  pickup_address text,
  status public.order_status,
  fulfillment public.fulfillment_type,
  delivery_address text,
  subtotal numeric,
  delivery_fee numeric,
  total numeric,
  payment_method text,
  note text,
  created_at timestamptz,
  updated_at timestamptz,
  ended_at timestamptz,
  requested_at timestamptz,
  items jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    o.id, o.vendor_id, v.name, v.contact_phone,
    case when private.order_was_accepted(o.id) then v.pickup_address end,
    o.status, o.fulfillment, o.delivery_address, o.subtotal, o.delivery_fee, o.total,
    o.payment_method, o.note, o.created_at, o.updated_at, o.ended_at, o.requested_at,
    (
      select coalesce(jsonb_agg(jsonb_build_object(
        'product_id', i.product_id, 'name', i.name, 'price', i.price, 'qty', i.qty,
        'options', i.options
      ) order by i.id), '[]'::jsonb)
      from public.order_items i where i.order_id = o.id
    )
  from public.orders o
  join public.vendors v on v.id = o.vendor_id
  where o.customer_id = (select auth.uid())
    and (p_order_id is null or o.id = p_order_id)
  order by o.created_at desc;
$$;

-- ---------------------------------------------------------------------------
-- Logged-in users only.
-- ---------------------------------------------------------------------------

revoke execute on function
  public.chat_open(public.order_status, timestamptz),
  public.send_message(bigint, text),
  public.mark_chat_read(bigint),
  public.my_unread_messages(),
  public.vendor_orders(bigint),
  public.customer_orders(bigint)
  from public, anon;

grant execute on function
  public.chat_open(public.order_status, timestamptz),
  public.send_message(bigint, text),
  public.mark_chat_read(bigint),
  public.my_unread_messages(),
  public.vendor_orders(bigint),
  public.customer_orders(bigint)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime: new messages and "read" changes (RLS limits events to your own orders).
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table public.messages;
