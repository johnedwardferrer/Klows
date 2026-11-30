-- Klows functions. Business rules are enforced here, not in the UI.
-- "Now" and "today" always use the vendor's own time zone (vendors.timezone).
-- Errors are raised as short codes (e.g. 'STORE_CLOSED'); the app maps them to messages.

-- ---------------------------------------------------------------------------
-- Private helpers (not exposed by the API)
-- ---------------------------------------------------------------------------

-- True when the store is switched on AND the vendor's local time is inside today's hours.
create function private.vendor_in_hours(p_vendor_id uuid, p_timezone text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.operating_hours h
    where h.vendor_id = p_vendor_id
      and h.day_of_week = extract(dow from (now() at time zone p_timezone))::int
      and (now() at time zone p_timezone)::time >= h.opens
      and (now() at time zone p_timezone)::time < h.closes
  );
$$;

-- Orders that use up capacity today (vendor's calendar day). Declined/cancelled free a slot.
create function private.vendor_orders_today(p_vendor_id uuid, p_timezone text)
returns integer
language sql
stable
set search_path = ''
as $$
  select count(*)::int
  from public.orders o
  where o.vendor_id = p_vendor_id
    and o.status not in ('declined', 'cancelled')
    and o.created_at >= ((now() at time zone p_timezone)::date)::timestamp at time zone p_timezone
    and o.created_at < ((now() at time zone p_timezone)::date + 1)::timestamp at time zone p_timezone;
$$;

-- True once the vendor has accepted the order (it stays true after later status changes).
create function private.order_was_accepted(p_order_id bigint)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.order_status_history h
    where h.order_id = p_order_id and h.status = 'accepted'
  );
$$;

revoke all on all functions in schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Browsing
-- ---------------------------------------------------------------------------

-- Vendors within radius_m of the customer, nearest first.
-- Locations are rounded to about 100 m; the exact spot is never returned.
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
  distance_m integer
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
    (round(extensions.st_distance(v.location, me.g) / 100) * 100)::int
  from public.vendors v, me
  where extensions.st_dwithin(v.location, me.g, least(greatest(radius_m, 0), 50000))
  order by extensions.st_distance(v.location, me.g);
$$;

-- One store's public details, for the storefront page.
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
  approx_lng double precision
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
    round(extensions.st_x(v.location::extensions.geometry)::numeric, 3)::double precision
  from public.vendors v
  where v.id = p_vendor_id;
$$;

-- The calling vendor's own store, with the exact location and pickup address.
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
  orders_today integer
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
    private.vendor_orders_today(v.id, v.timezone)
  from public.vendors v
  where v.owner_id = (select auth.uid());
$$;

-- ---------------------------------------------------------------------------
-- place_order: the only way to create an order. One transaction.
-- p_items: [{"product_id": "<uuid>", "qty": 2}, ...]
-- Error codes: NOT_CUSTOMER, VENDOR_NOT_FOUND, STORE_CLOSED, OUTSIDE_HOURS,
--   INVALID_FULFILLMENT, PICKUP_NOT_OFFERED, DELIVERY_NOT_OFFERED, ADDRESS_REQUIRED,
--   EMPTY_CART, INVALID_ITEMS,
--   INVALID_QTY, PRODUCT_NOT_FOUND, PRODUCT_UNAVAILABLE, BELOW_MIN_ORDER, FULLY_BOOKED
-- ---------------------------------------------------------------------------

create function public.place_order(
  p_vendor_id uuid,
  p_fulfillment public.fulfillment_type,
  p_items jsonb,
  p_delivery_address text default null,
  p_note text default null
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

  if private.vendor_orders_today(v.id, v.timezone) >= v.daily_capacity then
    raise exception 'FULLY_BOOKED';
  end if;

  insert into public.orders (
    customer_id, vendor_id, fulfillment, delivery_address,
    subtotal, delivery_fee, total, payment_method, status, note
  )
  values (
    v_uid, v.id, p_fulfillment, v_address,
    v_subtotal, v_fee, v_subtotal + v_fee, 'cash', 'pending', v_note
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
-- update_order_status: the only way to change an order's status.
-- Error codes: ORDER_NOT_FOUND (also when the order is not yours), INVALID_TRANSITION,
--   REASON_REQUIRED, INVALID_REASON
-- ---------------------------------------------------------------------------

create function public.update_order_status(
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
  set status = p_new_status, updated_at = now()
  where id = o.id;

  insert into public.order_status_history (order_id, status, reason, changed_by)
  values (o.id, p_new_status, v_reason, v_uid);
end;
$$;

-- ---------------------------------------------------------------------------
-- Reading orders with private details
-- ---------------------------------------------------------------------------

-- The calling vendor's orders, newest first. The customer's phone and delivery address
-- stay hidden (null) until the vendor has accepted the order.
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
    o.payment_method, o.note, o.created_at, o.updated_at,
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

-- The calling customer's orders, newest first. The vendor's exact pickup address is
-- shown only after the vendor accepts.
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
    o.payment_method, o.note, o.created_at, o.updated_at,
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
-- Who may call what: logged-in users only.
-- ---------------------------------------------------------------------------

revoke execute on function
  public.is_valid_timezone(text),
  public.nearby_vendors(double precision, double precision, integer),
  public.get_vendor(uuid),
  public.get_my_vendor(),
  public.place_order(uuid, public.fulfillment_type, jsonb, text, text),
  public.update_order_status(bigint, public.order_status, text),
  public.vendor_orders(bigint),
  public.customer_orders(bigint)
  from public, anon;

grant execute on function
  public.is_valid_timezone(text),
  public.nearby_vendors(double precision, double precision, integer),
  public.get_vendor(uuid),
  public.get_my_vendor(),
  public.place_order(uuid, public.fulfillment_type, jsonb, text, text),
  public.update_order_status(bigint, public.order_status, text),
  public.vendor_orders(bigint),
  public.customer_orders(bigint)
  to authenticated;
