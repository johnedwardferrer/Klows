-- Step 21: pre-orders (order now for later today).
--
-- Until now every order needed the store open right now (Step 10). Now a customer may order
-- while the store is outside its hours, for a time LATER TODAY (the store's own day) inside
-- its hours. ASAP still needs the store open right now. The rules:
--   1. Later today only (the store's local date), like every requested time.
--   2. The "Taking orders" switch (is_open) must still be on. No new vendor setting.
--   3. Prep time starts at opening: closed now, opens 10:00, 30 min prep -> the earliest
--      pre-order is 10:30 (10:45 for delivery). Open now -> now + prep, as before.
--   4. Everything else as before: the daily limit (the store's today), the 2-pending limit,
--      the vendor accepts or declines.
--
-- 1. orders.preorder: placed while the store was outside its hours (set ONLY by
--    place_order(); users can't insert or update orders). Readable; returned by
--    vendor_orders() / customer_orders(). The vendor sees "Pre-order · For 12:00 PM".
-- 2. private.store_opens_at(): the store's next opening later today (null when none).
-- 3. private.earliest_ready_at(): earliest_ready() from a given start time.
-- 4. nearby_vendors(), get_vendor(), my_favorites(): + opens_at (the next opening later
--    today while the store is switched on but outside its hours; else null).
-- 5. place_order(): the rules above (same signature, so grants are kept).
-- 6. vendor_orders(), customer_orders(): + preorder.
-- 7. New-order notification: "Pre-order · For 12:00 PM".

-- ---------------------------------------------------------------------------
-- 1. orders.preorder
-- ---------------------------------------------------------------------------

alter table public.orders add column preorder boolean not null default false;
grant select (preorder) on public.orders to authenticated;

-- ---------------------------------------------------------------------------
-- 2 + 3. Helpers
-- ---------------------------------------------------------------------------

-- The first opening time later today (the store's local day and time zone), as a moment.
-- Only ranges that open after the local time now count, the same as the app's
-- nextOpenToday() (src/lib/serve-time.ts).
create function private.store_opens_at(p_vendor_id uuid, p_timezone text)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select (((now() at time zone p_timezone)::date + min(h.opens)) at time zone p_timezone)
  from public.operating_hours h
  where h.vendor_id = p_vendor_id
    and h.day_of_week = extract(dow from (now() at time zone p_timezone))::int
    and h.opens > (now() at time zone p_timezone)::time;
$$;

-- Earliest ready time when the work starts at p_base: p_base + prep time (+15 minutes for
-- delivery), rounded up to the next 5 minutes. earliest_ready() is this with now().
create function private.earliest_ready_at(
  p_base timestamptz,
  p_prep_minutes integer,
  p_fulfillment public.fulfillment_type
)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select to_timestamp(
    ceil(
      extract(epoch from p_base + make_interval(
        mins => p_prep_minutes + case when p_fulfillment = 'delivery' then 15 else 0 end
      )) / 300
    ) * 300
  );
$$;

revoke all on function private.store_opens_at(uuid, text) from public, anon, authenticated;
revoke all on function private.earliest_ready_at(timestamptz, integer, public.fulfillment_type) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Store lists: + opens_at. A changed return type needs drop + create.
-- ---------------------------------------------------------------------------

drop function public.nearby_vendors(double precision, double precision, integer);
drop function public.get_vendor(uuid);
drop function public.my_favorites(double precision, double precision);

create function public.nearby_vendors(lat double precision, lng double precision, radius_m integer default 10000)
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
  delivers_here boolean,
  is_demo boolean,
  opens_at timestamptz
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
    round(extensions.st_y(v.public_location::extensions.geometry)::numeric, 3)::double precision,
    round(extensions.st_x(v.public_location::extensions.geometry)::numeric, 3)::double precision,
    (round(extensions.st_distance(v.public_location, me.g) / 100) * 100)::int,
    rs.avg, rs.cnt,
    v.delivery_radius_km,
    private.delivers_to(v.public_location, v.offers_delivery, v.delivery_radius_km, me.g),
    v.is_demo,
    case when v.is_open and not private.vendor_in_hours(v.id, v.timezone)
      then private.store_opens_at(v.id, v.timezone) end
  from public.vendors v
  cross join me
  cross join lateral (
    select round(avg(r.rating)::numeric, 1) as avg, count(*)::int as cnt
    from public.reviews r where r.vendor_id = v.id and r.hidden_at is null
  ) rs
  where extensions.st_dwithin(v.public_location, me.g, least(greatest(radius_m, 0), 50000))
    and exists (select 1 from public.products p where p.vendor_id = v.id)
    and private.store_listed(v.id)
  order by extensions.st_distance(v.public_location, me.g);
$$;

-- An unlisted store returns no row (the storefront shows "This store isn't available").
create function public.get_vendor(p_vendor_id uuid)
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
  delivery_radius_km integer,
  is_demo boolean,
  opens_at timestamptz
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
    round(extensions.st_y(v.public_location::extensions.geometry)::numeric, 3)::double precision,
    round(extensions.st_x(v.public_location::extensions.geometry)::numeric, 3)::double precision,
    rs.avg, rs.cnt,
    v.delivery_radius_km,
    v.is_demo,
    case when v.is_open and not private.vendor_in_hours(v.id, v.timezone)
      then private.store_opens_at(v.id, v.timezone) end
  from public.vendors v
  cross join lateral (
    select round(avg(r.rating)::numeric, 1) as avg, count(*)::int as cnt
    from public.reviews r where r.vendor_id = v.id and r.hidden_at is null
  ) rs
  where v.id = p_vendor_id
    and private.store_listed(v.id);
$$;

create function public.my_favorites(lat double precision, lng double precision)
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
  delivers_here boolean,
  is_demo boolean,
  opens_at timestamptz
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
    round(extensions.st_y(v.public_location::extensions.geometry)::numeric, 3)::double precision,
    round(extensions.st_x(v.public_location::extensions.geometry)::numeric, 3)::double precision,
    (round(extensions.st_distance(v.public_location, me.g) / 100) * 100)::int,
    rs.avg, rs.cnt,
    v.delivery_radius_km,
    private.delivers_to(v.public_location, v.offers_delivery, v.delivery_radius_km, me.g),
    v.is_demo,
    case when v.is_open and not private.vendor_in_hours(v.id, v.timezone)
      then private.store_opens_at(v.id, v.timezone) end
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


-- ---------------------------------------------------------------------------
-- 5. place_order(): pre-orders (same signature, so grants are kept).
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
  v_open_now boolean;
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

  -- Step 20: the store blocked this customer.
  if exists (select 1 from public.store_blocks b where b.vendor_id = v.id and b.customer_id = v_uid) then
    raise exception 'BLOCKED_BY_STORE';
  end if;

  if not v.is_open then
    raise exception 'STORE_CLOSED';
  end if;

  -- Step 21: outside its hours right now, only a pre-order (a time later today) is possible.
  v_open_now := private.vendor_in_hours(v.id, v.timezone);
  if not v_open_now and p_ready_at is null then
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
    -- The store's public point (Step 16 fix), like delivery_check().
    if not private.delivers_to(v.public_location, v.offers_delivery, v.delivery_radius_km, v_spot) then
      raise exception 'OUTSIDE_DELIVERY_AREA';
    end if;
    v_fee := v.delivery_fee;
  else
    raise exception 'INVALID_FULFILLMENT';
  end if;

  -- When the food can be ready, in the store's own time zone.
  if p_ready_at is null then
    -- ASAP (open right now): the store must still be open when the food is ready.
    v_earliest := private.earliest_ready(v.prep_minutes, p_fulfillment);
    if not private.vendor_open_at(v.id, v.timezone, v_earliest) then
      raise exception 'READY_OUTSIDE_HOURS';
    end if;
  else
    -- A time today (the store's today), inside its hours, not before its prep time.
    if (p_ready_at at time zone v.timezone)::date <> (now() at time zone v.timezone)::date
      or not private.vendor_open_at(v.id, v.timezone, p_ready_at) then
      raise exception 'READY_OUTSIDE_HOURS';
    end if;
    -- Step 21: prep starts now when the store is open, else at its next opening today. (A
    -- time inside today's hours that is still to come always has an opening before it when
    -- the store is closed now; now() is only a fallback.)
    v_earliest := private.earliest_ready_at(
      case when v_open_now then now() else coalesce(private.store_opens_at(v.id, v.timezone), now()) end,
      v.prep_minutes, p_fulfillment
    );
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

  -- Step 20: at most 2 orders waiting for a store to accept (pending), at any stores.
  -- Checked last, so a problem with the order itself is reported first. The lock makes one
  -- customer's checkouts run one at a time (the store lock above is per store, so two
  -- stores at the same moment could both pass otherwise). Lock order is always store,
  -- then customer, so this can't deadlock.
  perform pg_advisory_xact_lock(hashtextextended('klows.pending_orders:' || v_uid::text, 0));
  if (
    select count(*) from public.orders o where o.customer_id = v_uid and o.status = 'pending'
  ) >= 2 then
    raise exception 'TOO_MANY_PENDING';
  end if;

  insert into public.orders (
    customer_id, vendor_id, fulfillment, delivery_address, delivery_location,
    subtotal, delivery_fee, total, payment_method, status, note, requested_at, preorder
  )
  values (
    v_uid, v.id, p_fulfillment, v_address, v_spot,
    v_subtotal, v_fee, v_subtotal + v_fee, 'cash', 'pending', v_note, p_ready_at, not v_open_now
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

-- ---------------------------------------------------------------------------
-- 6. vendor_orders(), customer_orders(): + preorder (return type changes: drop first).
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
  items jsonb,
  delivery_lat double precision,
  delivery_lng double precision,
  delivery_distance_m integer,
  preorder boolean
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
    case when a.accepted then c.phone end,
    case when a.accepted then o.delivery_address end,
    (
      select coalesce(jsonb_agg(jsonb_build_object(
        'product_id', i.product_id, 'name', i.name, 'price', i.price, 'qty', i.qty,
        'options', i.options
      ) order by i.id), '[]'::jsonb)
      from public.order_items i where i.order_id = o.id
    ),
    case when a.accepted then extensions.st_y(o.delivery_location::extensions.geometry) end,
    case when a.accepted then extensions.st_x(o.delivery_location::extensions.geometry) end,
    case when a.accepted then (round(extensions.st_distance(v.location, o.delivery_location) / 100) * 100)::int end,
    o.preorder
  from public.orders o
  join public.vendors v on v.id = o.vendor_id
  join public.profiles c on c.id = o.customer_id
  cross join lateral (select private.order_was_accepted(o.id) as accepted) a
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
  items jsonb,
  preorder boolean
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
    ),
    o.preorder
  from public.orders o
  join public.vendors v on v.id = o.vendor_id
  where o.customer_id = (select auth.uid())
    and (p_order_id is null or o.id = p_order_id)
  order by o.created_at desc;
$$;

-- ---------------------------------------------------------------------------
-- 7. New-order notification: "Pre-order · For 12:00 PM" (same trigger function).
-- ---------------------------------------------------------------------------

create or replace function private.notify_order_status()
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
    -- Step 21: a pre-order (placed while the store was outside its hours) says so.
    v_when := case
      when o.requested_at is null then 'ASAP'
      else case when o.preorder then 'Pre-order · ' else '' end
        || 'For ' || to_char(o.requested_at at time zone v_tz, 'FMHH12:MI AM')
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

-- ---------------------------------------------------------------------------
-- Logged-in users only (the functions made again above).
-- ---------------------------------------------------------------------------

revoke execute on function
  public.nearby_vendors(double precision, double precision, integer),
  public.get_vendor(uuid),
  public.my_favorites(double precision, double precision),
  public.vendor_orders(bigint),
  public.customer_orders(bigint)
  from public, anon;

grant execute on function
  public.nearby_vendors(double precision, double precision, integer),
  public.get_vendor(uuid),
  public.my_favorites(double precision, double precision),
  public.vendor_orders(bigint),
  public.customer_orders(bigint)
  to authenticated;
