-- Step 13: vendor onboarding.
-- 1. create_my_store(): a vendor account with no store creates one (with its hours) in one
--    transaction. SECURITY INVOKER, so the existing "Vendor accounts create their own store"
--    policy (owner_id = auth.uid(), role = vendor) and the hours policies still decide.
-- 2. nearby_vendors() leaves out stores with no products, so a brand-new empty store doesn't
--    show on the customer map or lists until the vendor adds food.
-- No RLS policy or grant is loosened.

-- p_store: {"name", "vendor_type", "tagline", "description", "area", "city", "region",
--   "pickup_address", "contact_phone", "offers_pickup", "offers_delivery", "delivery_fee",
--   "min_order", "prep_minutes", "daily_capacity", "lat", "lng", "timezone", "country_code"}
-- p_hours: the same shape as set_my_hours(); at least one range.
-- The store starts with "Taking orders" off (is_open = false). owner_id is always the caller.
-- Error codes: NOT_VENDOR, STORE_EXISTS, INVALID_STORE, INVALID_LOCATION, INVALID_TIMEZONE,
--   INVALID_COUNTRY, HOURS_REQUIRED, and set_my_hours()'s INVALID_HOURS, OVERLAPPING_HOURS.
create function public.create_my_store(p_store jsonb, p_hours jsonb)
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
  exception when others then
    raise exception 'INVALID_STORE';
  end;
  if not (v_pickup or v_delivery)
    or (v_pickup and trim(coalesce(p_store ->> 'pickup_address', '')) = '')
    or v_fee is null or v_fee < 0 or v_fee > 10000 or round(v_fee, 2) <> v_fee
    or v_min is null or v_min < 0 or v_min > 100000 or round(v_min, 2) <> v_min
    or v_prep is null or v_prep < 0 or v_prep > 1440
    or v_capacity is null or v_capacity < 1 or v_capacity > 999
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
      delivery_fee, min_order, prep_minutes, is_open, daily_capacity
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
      v_capacity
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

revoke execute on function public.create_my_store(jsonb, jsonb) from public, anon;
grant execute on function public.create_my_store(jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- nearby_vendors(): same as Step 11, plus "has at least one product".
-- Same signature and return type, so grants are kept.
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
  rating_count integer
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
    rs.avg, rs.cnt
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
