-- CvSU Imus demo: demo stores and the public store point.
--
-- 1. vendors.is_demo: true only for the made-up seeded stores (set by the seed script with the
--    secret key). A store made by a user is never a demo store: the trigger below sets it to
--    false on every insert made with a user's session, and users have no update grant on it.
--    Customers read it through nearby_vendors(), get_vendor() and my_favorites().
--
-- 2. vendors.public_location: the store's pin moved 100-200 m in a random direction, picked
--    once per pin (again whenever the pin moves). Hidden column (no grant). EVERYTHING a
--    customer can ask about a store's place uses it: the map spot (still rounded to ~100 m),
--    the distance, the distance filters (radius), delivers_here, delivery_check(),
--    place_order()'s delivery-area check, best_sellers() and popular_near_you(). The exact pin
--    could otherwise be worked out by searching with many radii or delivery spots. Vendors and
--    admins keep the exact pin (get_my_vendor(), vendor_orders()'s delivery distance).
--    A delivery area is therefore centred up to 200 m from the pin; small next to 1-10 km.

alter table public.vendors add column is_demo boolean not null default false;
alter table public.vendors add column public_location extensions.geography(point, 4326);

update public.vendors
set public_location = extensions.st_project(location, 100 + random() * 100, random() * 2 * pi());

alter table public.vendors alter column public_location set not null;
create index vendors_public_location_idx on public.vendors using gist (public_location);

grant select (is_demo) on public.vendors to authenticated;

create function private.vendors_place_and_demo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.location is distinct from old.location then
    new.public_location := extensions.st_project(new.location, 100 + random() * 100, random() * 2 * pi());
  end if;
  -- Only scripts with the secret key (no auth.uid(), e.g. the seed) make demo stores.
  if tg_op = 'INSERT' and (select auth.uid()) is not null then
    new.is_demo := false;
  end if;
  return new;
end;
$$;

revoke all on function private.vendors_place_and_demo() from public, anon, authenticated;

create trigger vendors_place_and_demo
  before insert or update on public.vendors
  for each row execute function private.vendors_place_and_demo();

-- ---------------------------------------------------------------------------
-- Store lists: + is_demo, and the public point. A changed return type needs drop + create.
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
  is_demo boolean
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
    v.is_demo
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
  is_demo boolean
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
    v.is_demo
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
  is_demo boolean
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
    v.is_demo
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
-- Radius and delivery checks: the public point. Same signatures, so grants are kept.
-- ---------------------------------------------------------------------------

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
      v.public_location,
      extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography,
      least(greatest(radius_m, 0), 50000)
    )
      and private.store_listed(v.id)
  )) s
  order by s.sales_rank;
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
    select v.id, extensions.st_distance(v.public_location, me.g) as d
    from public.vendors v
    cross join me
    where extensions.st_dwithin(v.public_location, me.g, least(greatest(radius_m, 0), 50000))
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

-- delivery_check(vendor, lat, lng): does this store deliver to this spot? (storefront, cart,
-- checkout). Null when the store doesn't exist. place_order() decides with the same rule.
create or replace function public.delivery_check(p_vendor_id uuid, lat double precision, lng double precision)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.delivers_to(
    v.public_location, v.offers_delivery, v.delivery_radius_km,
    extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography
  )
  from public.vendors v
  where v.id = p_vendor_id;
$$;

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
    -- The store's public point (see the top of this migration), like delivery_check().
    if not private.delivers_to(v.public_location, v.offers_delivery, v.delivery_radius_km, v_spot) then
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
-- Logged-in users only (the three functions made again above).
-- ---------------------------------------------------------------------------

revoke execute on function
  public.nearby_vendors(double precision, double precision, integer),
  public.get_vendor(uuid),
  public.my_favorites(double precision, double precision)
  from public, anon;

grant execute on function
  public.nearby_vendors(double precision, double precision, integer),
  public.get_vendor(uuid),
  public.my_favorites(double precision, double precision)
  to authenticated;
