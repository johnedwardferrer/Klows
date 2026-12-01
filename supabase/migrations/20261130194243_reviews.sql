-- Step 11: ratings and reviews.
-- 1. reviews: one per completed order, written by that order's customer (1-5 stars and an
--    optional comment). The store's owner can add one reply. Any signed-in user can read.
--    A review and a reply are final (no edit, no delete).
-- 2. submit_review() / reply_to_review(): the app's way in, with clear error codes. Both are
--    security invoker, so the RLS policies below still decide; the table rules hold even
--    for a direct insert or update.
-- 3. nearby_vendors() and get_vendor() also return rating_avg and rating_count.
-- customer_id is hidden (column grants): never select('*') on reviews.

-- ---------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------

create table public.reviews (
  id bigint generated always as identity primary key,
  order_id bigint not null unique references public.orders (id) on delete cascade,
  customer_id uuid not null references public.profiles (id) on delete cascade,
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text check (comment is null or char_length(comment) between 1 and 500),
  reviewer_name text not null, -- "Juan D.", copied at review time
  created_at timestamptz not null default now(),
  vendor_reply text check (vendor_reply is null or char_length(vendor_reply) between 1 and 500),
  replied_at timestamptz,
  check ((vendor_reply is null) = (replied_at is null))
);

create index reviews_vendor_created_idx on public.reviews (vendor_id, created_at desc);
create index reviews_customer_idx on public.reviews (customer_id);

-- ---------------------------------------------------------------------------
-- Grants: customer_id is never readable. Customers insert only (order_id, rating, comment);
-- the trigger fills in the rest. Vendors update only vendor_reply.
-- ---------------------------------------------------------------------------

revoke all on public.reviews from anon, authenticated;
grant select (
  id, order_id, vendor_id, rating, comment, reviewer_name, created_at, vendor_reply, replied_at
) on public.reviews to authenticated;
grant insert (order_id, rating, comment) on public.reviews to authenticated;
grant update (vendor_reply) on public.reviews to authenticated;

-- ---------------------------------------------------------------------------
-- Trigger: trusted fields
-- ---------------------------------------------------------------------------

-- "Juan D." from "Juan Dela Cruz": the first name and the initial of the surname. Surname
-- particles (de, dela, van, ...) belong to the surname. One word stays as it is.
create function private.short_name(p_full_name text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  w text[] := regexp_split_to_array(trim(coalesce(p_full_name, '')), '\s+');
  n integer := coalesce(array_length(w, 1), 0);
  s integer;
begin
  if n = 0 or w[1] = '' then
    return 'Customer';
  end if;
  if n = 1 then
    return w[1];
  end if;
  s := n;
  while s > 2 and lower(w[s - 1]) in (
    'de', 'del', 'dela', 'della', 'delos', 'da', 'das', 'do', 'dos', 'di', 'du',
    'van', 'von', 'der', 'den', 'la', 'le', 'los', 'las', 'san', 'santa', 'st', 'st.', 'bin', 'al'
  ) loop
    s := s - 1;
  end loop;
  return w[1] || ' ' || upper(left(w[s], 1)) || '.';
end;
$$;

-- Before insert: the reviewer is the caller, the store comes from the order, and the name
-- and time are set here. Scripts using the secret key (no auth.uid(), e.g. the seed) may set
-- them themselves; the name is still filled in when missing.
create function private.reviews_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is not null then
    new.customer_id := v_uid;
    new.vendor_id := (select o.vendor_id from public.orders o where o.id = new.order_id);
    new.reviewer_name := null;
    new.created_at := now();
    new.vendor_reply := null;
    new.replied_at := null;
  end if;
  new.comment := nullif(trim(new.comment), '');
  if new.reviewer_name is null then
    new.reviewer_name := private.short_name(
      (select p.full_name from public.profiles p where p.id = new.customer_id)
    );
  end if;
  return new;
end;
$$;

-- Before update: one reply only, and its time is set here.
create function private.reviews_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return new; -- scripts with the secret key (seed)
  end if;
  new.vendor_reply := nullif(trim(new.vendor_reply), '');
  if new.vendor_reply is distinct from old.vendor_reply then
    if old.vendor_reply is not null then
      raise exception 'ALREADY_REPLIED';
    end if;
    new.replied_at := now();
  end if;
  return new;
end;
$$;

revoke all on function private.short_name(text), private.reviews_before_insert(),
  private.reviews_before_update() from public, anon, authenticated;

create trigger reviews_before_insert
  before insert on public.reviews
  for each row execute function private.reviews_before_insert();

create trigger reviews_before_update
  before update on public.reviews
  for each row execute function private.reviews_before_update();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.reviews enable row level security;

create policy "Logged-in users read reviews" on public.reviews
  for select to authenticated
  using (true);

-- Only the order's customer, only when the order is completed. order_id is unique, so one
-- review per order.
create policy "Customers review their completed orders" on public.reviews
  for insert to authenticated
  with check (
    customer_id = (select auth.uid())
    and exists (
      select 1 from public.orders o
      where o.id = reviews.order_id
        and o.customer_id = (select auth.uid())
        and o.vendor_id = reviews.vendor_id
        and o.status = 'completed'
    )
  );

-- Only the store's owner (and only vendor_reply, see the grants and the update trigger).
create policy "Owners reply to their reviews" on public.reviews
  for update to authenticated
  using (exists (
    select 1 from public.vendors v
    where v.id = reviews.vendor_id and v.owner_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.vendors v
    where v.id = reviews.vendor_id and v.owner_id = (select auth.uid())
  ));

-- ---------------------------------------------------------------------------
-- Functions the app calls
-- ---------------------------------------------------------------------------

-- The customer rates their completed order. Returns the review id.
-- Error codes: ORDER_NOT_FOUND (also someone else's order), ORDER_NOT_COMPLETED,
-- ALREADY_REVIEWED, INVALID_RATING, COMMENT_TOO_LONG.
create function public.submit_review(p_order_id bigint, p_rating integer, p_comment text default null)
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

-- The store's owner replies to a review of their store, once.
-- Error codes: REVIEW_NOT_FOUND (also another store's review), ALREADY_REPLIED,
-- REPLY_REQUIRED, REPLY_TOO_LONG.
create function public.reply_to_review(p_review_id bigint, p_reply text)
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
  where r.id = p_review_id and v.owner_id = (select auth.uid());
  if not found then
    raise exception 'REVIEW_NOT_FOUND';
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

-- ---------------------------------------------------------------------------
-- Store ratings in nearby_vendors() and get_vendor() (return type changes, so drop first)
-- ---------------------------------------------------------------------------

drop function public.nearby_vendors(double precision, double precision, integer);
drop function public.get_vendor(uuid);

-- Vendors within radius_m of the customer, nearest first.
-- Locations are rounded to about 100 m; the exact spot is never returned.
-- rating_avg is null when the store has no reviews.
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
  approx_lng double precision,
  rating_avg numeric,
  rating_count integer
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
    rs.avg, rs.cnt
  from public.vendors v
  cross join lateral (
    select round(avg(r.rating)::numeric, 1) as avg, count(*)::int as cnt
    from public.reviews r where r.vendor_id = v.id
  ) rs
  where v.id = p_vendor_id;
$$;

-- ---------------------------------------------------------------------------
-- Logged-in users only.
-- ---------------------------------------------------------------------------

revoke execute on function
  public.submit_review(bigint, integer, text),
  public.reply_to_review(bigint, text),
  public.nearby_vendors(double precision, double precision, integer),
  public.get_vendor(uuid)
  from public, anon;

grant execute on function
  public.submit_review(bigint, integer, text),
  public.reply_to_review(bigint, text),
  public.nearby_vendors(double precision, double precision, integer),
  public.get_vendor(uuid)
  to authenticated;
