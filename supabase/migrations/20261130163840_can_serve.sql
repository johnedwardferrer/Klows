-- Step 10: "Can serve you".
-- 1. The customer picks when they want the food: ASAP (null) or a time today. Orders save it
--    (orders.requested_at) and place_order() checks it against the store's hours and
--    prep time, in the store's own time zone. New error codes: READY_TOO_SOON,
--    READY_OUTSIDE_HOURS.
-- 2. "Sold outside Klows": vendors count walk-in / Messenger sales per local day. They use up
--    the daily order limit like Klows orders and start again at 0 each day.
-- The same rule runs in the browser (src/lib/serve-time.ts) so lists can show "Ready by" and
-- "Can't serve"; this database copy is the one that decides.

-- ---------------------------------------------------------------------------
-- Sold outside Klows
-- ---------------------------------------------------------------------------

create table public.outside_sales (
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  sale_date date not null, -- the vendor's local calendar day
  qty integer not null default 0 check (qty between 0 and 999),
  updated_at timestamptz not null default now(),
  primary key (vendor_id, sale_date)
);

-- Read only for the owner; written only by change_outside_sales().
revoke all on public.outside_sales from anon, authenticated;
grant select on public.outside_sales to authenticated;

alter table public.outside_sales enable row level security;

create policy "Owners read their outside sales" on public.outside_sales
  for select to authenticated
  using (exists (
    select 1 from public.vendors v
    where v.id = outside_sales.vendor_id and v.owner_id = (select auth.uid())
  ));

-- Adds p_delta (may be negative) to today's count for the caller's store, never below 0.
-- Returns the new count. Error codes: STORE_NOT_FOUND, INVALID_DELTA.
create function public.change_outside_sales(p_delta integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.vendors;
  v_qty integer;
begin
  select * into v from public.vendors where owner_id = (select auth.uid());
  if not found then
    raise exception 'STORE_NOT_FOUND';
  end if;
  if p_delta is null or p_delta not between -999 and 999 then
    raise exception 'INVALID_DELTA';
  end if;

  insert into public.outside_sales as s (vendor_id, sale_date, qty)
  values (v.id, (now() at time zone v.timezone)::date, least(999, greatest(0, p_delta)))
  on conflict (vendor_id, sale_date) do update
    set qty = least(999, greatest(0, s.qty + p_delta)), updated_at = now()
  returning s.qty into v_qty;

  return v_qty;
end;
$$;

-- ---------------------------------------------------------------------------
-- Private helpers
-- ---------------------------------------------------------------------------

-- Today's outside sales for one store (vendor's calendar day).
create function private.vendor_outside_today(p_vendor_id uuid, p_timezone text)
returns integer
language sql
stable
set search_path = ''
as $$
  select coalesce((
    select s.qty from public.outside_sales s
    where s.vendor_id = p_vendor_id
      and s.sale_date = (now() at time zone p_timezone)::date
  ), 0);
$$;

-- What uses up today's capacity: Klows orders (not declined or cancelled) plus outside sales.
-- Same signature, so nearby_vendors(), get_vendor(), get_my_vendor() and place_order()
-- all count outside sales from now on.
create or replace function private.vendor_orders_today(p_vendor_id uuid, p_timezone text)
returns integer
language sql
stable
set search_path = ''
as $$
  select (
    select count(*)::int
    from public.orders o
    where o.vendor_id = p_vendor_id
      and o.status not in ('declined', 'cancelled')
      and o.created_at >= ((now() at time zone p_timezone)::date)::timestamp at time zone p_timezone
      and o.created_at < ((now() at time zone p_timezone)::date + 1)::timestamp at time zone p_timezone
  ) + private.vendor_outside_today(p_vendor_id, p_timezone);
$$;

-- True when the food can be ready at p_at: the store's local time then is inside one of
-- that day's ranges (closing time included: ready at 7:00 PM is fine when it closes at 7).
create function private.vendor_open_at(p_vendor_id uuid, p_timezone text, p_at timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.operating_hours h
    where h.vendor_id = p_vendor_id
      and h.day_of_week = extract(dow from (p_at at time zone p_timezone))::int
      and (p_at at time zone p_timezone)::time >= h.opens
      and (p_at at time zone p_timezone)::time <= h.closes
  );
$$;

-- Earliest time an order placed now can be ready: now + prep time (+15 minutes for
-- delivery), rounded up to the next 5 minutes.
create function private.earliest_ready(p_prep_minutes integer, p_fulfillment public.fulfillment_type)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select to_timestamp(
    ceil(
      extract(epoch from now() + make_interval(
        mins => p_prep_minutes + case when p_fulfillment = 'delivery' then 15 else 0 end
      )) / 300
    ) * 300
  );
$$;

revoke all on all functions in schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Orders remember the requested time (null = ASAP)
-- ---------------------------------------------------------------------------

alter table public.orders add column requested_at timestamptz;
grant select (requested_at) on public.orders to authenticated;

-- ---------------------------------------------------------------------------
-- place_order: now with p_ready_at (null = ASAP).
-- Error codes: NOT_CUSTOMER, VENDOR_NOT_FOUND, STORE_CLOSED, OUTSIDE_HOURS,
--   INVALID_FULFILLMENT, PICKUP_NOT_OFFERED, DELIVERY_NOT_OFFERED, ADDRESS_REQUIRED,
--   READY_OUTSIDE_HOURS, READY_TOO_SOON, EMPTY_CART, INVALID_ITEMS, INVALID_QTY,
--   PRODUCT_NOT_FOUND, PRODUCT_UNAVAILABLE, BELOW_MIN_ORDER, FULLY_BOOKED
-- The store must be open right now for every order (pre-orders are not in scope).
-- ---------------------------------------------------------------------------

drop function public.place_order(uuid, public.fulfillment_type, jsonb, text, text);

create function public.place_order(
  p_vendor_id uuid,
  p_fulfillment public.fulfillment_type,
  p_items jsonb,
  p_delivery_address text default null,
  p_note text default null,
  p_ready_at timestamptz default null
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
  v_subtotal numeric(10, 2);
  v_pids uuid[];
  v_qtys integer[];
  v_earliest timestamptz;
  v_order_id bigint;
begin
  if v_uid is null or not exists (
    select 1 from public.profiles p where p.id = v_uid and p.role = 'customer'
  ) then
    raise exception 'NOT_CUSTOMER';
  end if;

  -- Lock the vendor row so capacity checks for this store run one at a time.
  select * into v from public.vendors where id = p_vendor_id for update;
  if not found then
    raise exception 'VENDOR_NOT_FOUND';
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

  -- Parse items; the same product listed twice is merged.
  begin
    select array_agg(s.pid), array_agg(s.qty)
    into v_pids, v_qtys
    from (
      select (e ->> 'product_id')::uuid as pid, sum((e ->> 'qty')::int)::int as qty
      from jsonb_array_elements(p_items) e
      group by 1
    ) s;
  exception when others then
    raise exception 'INVALID_ITEMS';
  end;

  if array_position(v_pids, null) is not null then
    raise exception 'INVALID_ITEMS';
  end if;

  if exists (select 1 from unnest(v_qtys) q where q is null or q < 1 or q > 99) then
    raise exception 'INVALID_QTY';
  end if;

  if (
    select count(*) from public.products p where p.id = any (v_pids) and p.vendor_id = v.id
  ) <> cardinality(v_pids) then
    raise exception 'PRODUCT_NOT_FOUND';
  end if;

  if exists (select 1 from public.products p where p.id = any (v_pids) and not p.is_available) then
    raise exception 'PRODUCT_UNAVAILABLE';
  end if;

  -- Prices always come from the database, never from the browser.
  select sum(p.price * i.qty)
  into v_subtotal
  from unnest(v_pids, v_qtys) as i (pid, qty)
  join public.products p on p.id = i.pid;

  if v_subtotal < v.min_order then
    raise exception 'BELOW_MIN_ORDER';
  end if;

  -- Klows orders today + sales outside Klows today.
  if private.vendor_orders_today(v.id, v.timezone) >= v.daily_capacity then
    raise exception 'FULLY_BOOKED';
  end if;

  insert into public.orders (
    customer_id, vendor_id, fulfillment, delivery_address,
    subtotal, delivery_fee, total, payment_method, status, note, requested_at
  )
  values (
    v_uid, v.id, p_fulfillment, v_address,
    v_subtotal, v_fee, v_subtotal + v_fee, 'cash', 'pending', v_note, p_ready_at
  )
  returning id into v_order_id;

  insert into public.order_items (order_id, product_id, name, price, qty)
  select v_order_id, p.id, p.name, p.price, i.qty
  from unnest(v_pids, v_qtys) as i (pid, qty)
  join public.products p on p.id = i.pid;

  insert into public.order_status_history (order_id, status, changed_by)
  values (v_order_id, 'pending', v_uid);

  return v_order_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reading functions: same as before plus requested_at / outside_today.
-- (A changed return type needs drop + create.)
-- ---------------------------------------------------------------------------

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
  outside_today integer   -- outside sales only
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
    private.vendor_outside_today(v.id, v.timezone)
  from public.vendors v
  where v.owner_id = (select auth.uid());
$$;

drop function public.vendor_orders(bigint);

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
    o.payment_method, o.note, o.created_at, o.updated_at, o.requested_at,
    c.full_name,
    case when private.order_was_accepted(o.id) then c.phone end,
    case when private.order_was_accepted(o.id) then o.delivery_address end,
    (
      select coalesce(jsonb_agg(jsonb_build_object(
        'product_id', i.product_id, 'name', i.name, 'price', i.price, 'qty', i.qty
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

drop function public.customer_orders(bigint);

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
    o.payment_method, o.note, o.created_at, o.updated_at, o.requested_at,
    (
      select coalesce(jsonb_agg(jsonb_build_object(
        'product_id', i.product_id, 'name', i.name, 'price', i.price, 'qty', i.qty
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
  public.change_outside_sales(integer),
  public.place_order(uuid, public.fulfillment_type, jsonb, text, text, timestamptz),
  public.get_my_vendor(),
  public.vendor_orders(bigint),
  public.customer_orders(bigint)
  from public, anon;

grant execute on function
  public.change_outside_sales(integer),
  public.place_order(uuid, public.fulfillment_type, jsonb, text, text, timestamptz),
  public.get_my_vendor(),
  public.vendor_orders(bigint),
  public.customer_orders(bigint)
  to authenticated;
