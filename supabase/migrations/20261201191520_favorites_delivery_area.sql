-- Step 16: favorites, and a delivery area for each vendor.
-- 1. favorites: a customer saves stores. Only they read, add and remove their own rows.
--    Nobody else (not even the store's owner) can read them, and no function returns a count.
-- 2. vendors.delivery_radius_km (1-10, default 3): how far the store delivers.
-- 3. orders.delivery_location (hidden, like delivery_address): where a delivery goes. It must
--    be a real spot (GPS or a map pin), never the app's default location.
-- 4. private.delivers_to(): the one distance rule, used by nearby_vendors(), my_favorites(),
--    delivery_check() and place_order().
-- 5. place_order() checks the delivery area: LOCATION_REQUIRED, OUTSIDE_DELIVERY_AREA.

-- ---------------------------------------------------------------------------
-- Favorites
-- ---------------------------------------------------------------------------

create table public.favorites (
  customer_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (customer_id, vendor_id)
);

create index favorites_vendor_idx on public.favorites (vendor_id);

alter table public.favorites enable row level security;

revoke all on public.favorites from anon, authenticated;
-- Users send only vendor_id; customer_id is always the caller (default + policy), created_at now().
grant select, delete on public.favorites to authenticated;
grant insert (vendor_id) on public.favorites to authenticated;

create policy "Customers read their own favorites" on public.favorites
  for select to authenticated
  using (customer_id = (select auth.uid()));

create policy "Customers add their own favorites" on public.favorites
  for insert to authenticated
  with check (
    customer_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'customer'
    )
  );

create policy "Customers remove their own favorites" on public.favorites
  for delete to authenticated
  using (customer_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Delivery area
-- ---------------------------------------------------------------------------

alter table public.vendors
  add column delivery_radius_km integer not null default 3
    check (delivery_radius_km between 1 and 10);

grant select (delivery_radius_km) on public.vendors to authenticated;
grant update (delivery_radius_km) on public.vendors to authenticated;

-- Hidden (no select grant): read only through vendor_orders(), after accepting.
alter table public.orders add column delivery_location extensions.geography(point, 4326);

-- True when the store delivers and the spot is inside its delivery area.
create function private.delivers_to(
  p_location extensions.geography,
  p_offers_delivery boolean,
  p_radius_km integer,
  p_spot extensions.geography
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(
    p_offers_delivery and extensions.st_dwithin(p_location, p_spot, p_radius_km * 1000),
    false
  );
$$;

revoke all on function private.delivers_to(extensions.geography, boolean, integer, extensions.geography)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- nearby_vendors(), get_vendor(), get_my_vendor(): + delivery_radius_km (and delivers_here).
-- A changed return type needs drop + create.
-- ---------------------------------------------------------------------------

drop function public.nearby_vendors(double precision, double precision, integer);
drop function public.get_vendor(uuid);
drop function public.get_my_vendor();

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
    from public.reviews r where r.vendor_id = v.id
  ) rs
  where extensions.st_dwithin(v.location, me.g, least(greatest(radius_m, 0), 50000))
    and exists (select 1 from public.products p where p.vendor_id = v.id)
  order by extensions.st_distance(v.location, me.g);
$$;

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
    from public.reviews r where r.vendor_id = v.id
  ) rs
  where v.id = p_vendor_id;
$$;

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
  delivery_radius_km integer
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
    v.delivery_radius_km
  from public.vendors v
  where v.owner_id = (select auth.uid());
$$;

-- ---------------------------------------------------------------------------
-- my_favorites(lat, lng): the caller's favorite stores (any distance), newest first, with the
-- same public details as nearby_vendors(). Never a count.
-- ---------------------------------------------------------------------------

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
    from public.reviews r where r.vendor_id = v.id
  ) rs
  where f.customer_id = (select auth.uid())
  order by f.created_at desc;
$$;

-- delivery_check(vendor, lat, lng): does this store deliver to this spot? (storefront, cart,
-- checkout). Null when the store doesn't exist. place_order() decides with the same rule.
create function public.delivery_check(p_vendor_id uuid, lat double precision, lng double precision)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.delivers_to(
    v.location, v.offers_delivery, v.delivery_radius_km,
    extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography
  )
  from public.vendors v
  where v.id = p_vendor_id;
$$;

-- ---------------------------------------------------------------------------
-- create_my_store(): also takes "delivery_radius_km" (1-10; missing = 3).
-- Same signature, so grants are kept.
-- ---------------------------------------------------------------------------

create or replace function public.create_my_store(p_store jsonb, p_hours jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
  v_lat double precision;
  v_lng double precision;
  v_name text;
  v_pickup boolean;
  v_delivery boolean;
  v_fee numeric;
  v_min numeric;
  v_prep integer;
  v_capacity integer;
  v_radius numeric;
  r record;
begin
  if v_uid is null or not exists (
    select 1 from public.profiles p where p.id = v_uid and p.role = 'vendor'
  ) then
    raise exception 'NOT_VENDOR';
  end if;

  if exists (select 1 from public.vendors v where v.owner_id = v_uid) then
    raise exception 'STORE_EXISTS';
  end if;

  if p_store is null or jsonb_typeof(p_store) <> 'object' then
    raise exception 'INVALID_STORE';
  end if;

  -- Map pin
  begin
    v_lat := (p_store ->> 'lat')::double precision;
    v_lng := (p_store ->> 'lng')::double precision;
  exception when others then
    raise exception 'INVALID_LOCATION';
  end;
  if v_lat is null or v_lng is null or not (v_lat between -90 and 90) or not (v_lng between -180 and 180) then
    raise exception 'INVALID_LOCATION';
  end if;

  if not public.is_valid_timezone(coalesce(p_store ->> 'timezone', '')) then
    raise exception 'INVALID_TIMEZONE';
  end if;
  if coalesce(p_store ->> 'country_code', '') !~ '^[A-Z]{2}$' then
    raise exception 'INVALID_COUNTRY';
  end if;

  -- Store details (the same limits as the app's checkStore())
  v_name := trim(coalesce(p_store ->> 'name', ''));
  if v_name = '' or length(v_name) > 60 then
    raise exception 'INVALID_STORE';
  end if;
  for r in
    select t.k, t.lim
    from (values
      ('vendor_type', 40), ('tagline', 90), ('description', 300), ('area', 60), ('city', 60),
      ('region', 60), ('pickup_address', 200), ('contact_phone', 30)
    ) as t (k, lim)
  loop
    if length(trim(coalesce(p_store ->> r.k, ''))) > r.lim then
      raise exception 'INVALID_STORE';
    end if;
  end loop;

  begin
    v_pickup := coalesce((p_store ->> 'offers_pickup')::boolean, false);
    v_delivery := coalesce((p_store ->> 'offers_delivery')::boolean, false);
    v_fee := (p_store ->> 'delivery_fee')::numeric;
    v_min := (p_store ->> 'min_order')::numeric;
    v_prep := (p_store ->> 'prep_minutes')::integer;
    v_capacity := (p_store ->> 'daily_capacity')::integer;
    v_radius := coalesce((p_store ->> 'delivery_radius_km')::numeric, 3);
  exception when others then
    raise exception 'INVALID_STORE';
  end;
  if not (v_pickup or v_delivery)
    or (v_pickup and trim(coalesce(p_store ->> 'pickup_address', '')) = '')
    or v_fee is null or v_fee < 0 or v_fee > 10000 or round(v_fee, 2) <> v_fee
    or v_min is null or v_min < 0 or v_min > 100000 or round(v_min, 2) <> v_min
    or v_prep is null or v_prep < 0 or v_prep > 1440
    or v_capacity is null or v_capacity < 1 or v_capacity > 999
    or v_radius < 1 or v_radius > 10 or v_radius <> trunc(v_radius)
  then
    raise exception 'INVALID_STORE';
  end if;

  if p_hours is null or jsonb_typeof(p_hours) <> 'array' or jsonb_array_length(p_hours) = 0 then
    raise exception 'HOURS_REQUIRED';
  end if;

  begin
    insert into public.vendors (
      owner_id, name, vendor_type, tagline, description, area, city, region, country_code,
      timezone, location, pickup_address, contact_phone, offers_pickup, offers_delivery,
      delivery_fee, min_order, prep_minutes, is_open, daily_capacity, delivery_radius_km
    )
    values (
      v_uid,
      v_name,
      nullif(trim(p_store ->> 'vendor_type'), ''),
      nullif(trim(p_store ->> 'tagline'), ''),
      nullif(trim(p_store ->> 'description'), ''),
      nullif(trim(p_store ->> 'area'), ''),
      nullif(trim(p_store ->> 'city'), ''),
      nullif(trim(p_store ->> 'region'), ''),
      p_store ->> 'country_code',
      p_store ->> 'timezone',
      extensions.st_setsrid(extensions.st_makepoint(v_lng, v_lat), 4326)::extensions.geography,
      nullif(trim(p_store ->> 'pickup_address'), ''),
      nullif(trim(p_store ->> 'contact_phone'), ''),
      v_pickup,
      v_delivery,
      v_fee,
      v_min,
      v_prep,
      false,
      v_capacity,
      v_radius::integer
    )
    returning id into v_id;
  exception when unique_violation then
    raise exception 'STORE_EXISTS';
  end;

  -- Same checks as the Store tab; an error here rolls back the new store too.
  perform public.set_my_hours(p_hours);

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- place_order(): + the delivery spot (lat, lng, source). Delivery needs a real spot
-- (source 'gps' or 'pin', never 'default') inside the store's delivery area.
-- Pickup ignores them. A changed signature needs drop + create.
-- ---------------------------------------------------------------------------

drop function public.place_order(uuid, public.fulfillment_type, jsonb, text, text, timestamptz);

create function public.place_order(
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

-- ---------------------------------------------------------------------------
-- vendor_orders(): + the delivery spot and its distance from the store, only after accepting
-- (like the phone and address).
-- ---------------------------------------------------------------------------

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
  ended_at timestamptz,
  requested_at timestamptz,
  customer_name text,
  customer_phone text,
  delivery_address text,
  items jsonb,
  delivery_lat double precision,
  delivery_lng double precision,
  delivery_distance_m integer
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
    case when a.accepted then (round(extensions.st_distance(v.location, o.delivery_location) / 100) * 100)::int end
  from public.orders o
  join public.vendors v on v.id = o.vendor_id
  join public.profiles c on c.id = o.customer_id
  cross join lateral (select private.order_was_accepted(o.id) as accepted) a
  where v.owner_id = (select auth.uid())
    and (p_order_id is null or o.id = p_order_id)
  order by o.created_at desc;
$$;

-- ---------------------------------------------------------------------------
-- Logged-in users only.
-- ---------------------------------------------------------------------------

revoke execute on function
  public.nearby_vendors(double precision, double precision, integer),
  public.get_vendor(uuid),
  public.get_my_vendor(),
  public.my_favorites(double precision, double precision),
  public.delivery_check(uuid, double precision, double precision),
  public.place_order(uuid, public.fulfillment_type, jsonb, text, text, timestamptz, double precision, double precision, text),
  public.vendor_orders(bigint)
  from public, anon;

grant execute on function
  public.nearby_vendors(double precision, double precision, integer),
  public.get_vendor(uuid),
  public.get_my_vendor(),
  public.my_favorites(double precision, double precision),
  public.delivery_check(uuid, double precision, double precision),
  public.place_order(uuid, public.fulfillment_type, jsonb, text, text, timestamptz, double precision, double precision, text),
  public.vendor_orders(bigint)
  to authenticated;
