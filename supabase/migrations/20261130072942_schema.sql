-- Klows schema: types, tables, grants, Row Level Security, and the profile trigger.
-- No city, region, country or time zone is hardcoded here (see CLAUDE.md "Geographic scope").

create extension if not exists postgis with schema extensions;

-- Internal helpers live in "private", which the API does not expose.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------

create type public.user_role as enum ('customer', 'vendor');
create type public.fulfillment_type as enum ('pickup', 'delivery');
create type public.order_status as enum (
  'pending', 'accepted', 'preparing', 'ready_for_pickup',
  'out_for_delivery', 'completed', 'declined', 'cancelled'
);

-- True when tz is a real IANA time zone name (e.g. 'Asia/Manila').
-- In public (not private) because a CHECK constraint calls it as the inserting user.
create function public.is_valid_timezone(tz text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from pg_catalog.pg_timezone_names where name = tz);
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.user_role not null,
  full_name text not null,
  phone text,
  address text,
  created_at timestamptz not null default now()
);

create table public.vendors (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.profiles (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  vendor_type text,
  tagline text,
  description text,
  area text,
  city text,
  region text,
  country_code text not null check (country_code ~ '^[A-Z]{2}$'),
  timezone text not null check (public.is_valid_timezone(timezone)),
  location extensions.geography(point, 4326) not null,
  pickup_address text,
  contact_phone text,
  offers_pickup boolean not null default true,
  offers_delivery boolean not null default false,
  delivery_fee numeric(10, 2) not null default 0 check (delivery_fee >= 0),
  min_order numeric(10, 2) not null default 0 check (min_order >= 0),
  prep_minutes integer not null default 30 check (prep_minutes >= 0),
  is_open boolean not null default false,
  daily_capacity integer not null default 10 check (daily_capacity > 0),
  created_at timestamptz not null default now(),
  check (offers_pickup or offers_delivery)
);

-- Local times in the vendor's time zone. Overnight ranges are not supported in Milestone 1.
create table public.operating_hours (
  id bigint generated always as identity primary key,
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 0 and 6), -- 0 = Sunday
  opens time not null,
  closes time not null,
  check (opens < closes)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  description text,
  price numeric(10, 2) not null check (price >= 0),
  category text not null check (
    category in ('rice', 'noodles', 'trays', 'merienda', 'street', 'bread', 'cakes', 'drinks')
  ),
  emoji text not null default '🍽️',
  photo_url text,
  is_available boolean not null default true,
  popular boolean not null default false,
  created_at timestamptz not null default now()
);

-- The order id doubles as the order number shown to people (#1001, #1002, ...).
create table public.orders (
  id bigint generated always as identity (start with 1001) primary key,
  customer_id uuid not null references public.profiles (id) on delete cascade,
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  fulfillment public.fulfillment_type not null,
  delivery_address text,
  subtotal numeric(10, 2) not null check (subtotal >= 0),
  delivery_fee numeric(10, 2) not null default 0 check (delivery_fee >= 0),
  total numeric(10, 2) not null check (total >= 0),
  payment_method text not null default 'cash' check (payment_method = 'cash'),
  status public.order_status not null default 'pending',
  note text check (length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (fulfillment = 'pickup' or delivery_address is not null)
);

create table public.order_items (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  name text not null,   -- copied at order time
  price numeric(10, 2) not null, -- copied at order time
  qty integer not null check (qty > 0)
);

create table public.order_status_history (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders (id) on delete cascade,
  status public.order_status not null,
  reason text,
  changed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------

create index vendors_location_idx on public.vendors using gist (location);
create index operating_hours_vendor_day_idx on public.operating_hours (vendor_id, day_of_week);
create index products_vendor_idx on public.products (vendor_id);
create index orders_vendor_created_idx on public.orders (vendor_id, created_at desc);
create index orders_customer_created_idx on public.orders (customer_id, created_at desc);
create index order_items_order_idx on public.order_items (order_id);
create index order_status_history_order_idx on public.order_status_history (order_id, created_at);

-- ---------------------------------------------------------------------------
-- Grants. The app requires login, so "anon" gets nothing.
-- Some columns are hidden with column grants; never select('*') on vendors or orders.
--   vendors.location, vendors.pickup_address -> get_my_vendor(), customer_orders()
--   orders.delivery_address                  -> vendor_orders(), customer_orders()
-- Orders, items and history are written only by place_order() / update_order_status().
-- ---------------------------------------------------------------------------

revoke all on public.profiles, public.vendors, public.operating_hours, public.products,
  public.orders, public.order_items, public.order_status_history
  from anon, authenticated;

grant select on public.profiles to authenticated;
grant update (full_name, phone, address) on public.profiles to authenticated;

grant select (
  id, owner_id, name, vendor_type, tagline, description, area, city, region, country_code,
  timezone, contact_phone, offers_pickup, offers_delivery, delivery_fee, min_order,
  prep_minutes, is_open, daily_capacity, created_at
) on public.vendors to authenticated;
grant insert on public.vendors to authenticated;
grant update (
  name, vendor_type, tagline, description, area, city, region, country_code, timezone,
  location, pickup_address, contact_phone, offers_pickup, offers_delivery, delivery_fee,
  min_order, prep_minutes, is_open, daily_capacity
) on public.vendors to authenticated;

grant select, insert, update, delete on public.operating_hours to authenticated;
grant select, insert, update, delete on public.products to authenticated;

grant select (
  id, customer_id, vendor_id, fulfillment, subtotal, delivery_fee, total, payment_method,
  status, note, created_at, updated_at
) on public.orders to authenticated;
grant select on public.order_items to authenticated;
grant select on public.order_status_history to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.vendors enable row level security;
alter table public.operating_hours enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;

-- profiles: each user sees and edits only their own row (role is not editable, see grants).
create policy "Users read their own profile" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

create policy "Users update their own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- vendors: any logged-in user can browse (public columns only); owners manage their store.
create policy "Logged-in users read vendors" on public.vendors
  for select to authenticated
  using (true);

create policy "Vendor accounts create their own store" on public.vendors
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'vendor'
    )
  );

create policy "Owners update their store" on public.vendors
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- operating_hours
create policy "Logged-in users read hours" on public.operating_hours
  for select to authenticated
  using (true);

create policy "Owners manage their hours" on public.operating_hours
  for all to authenticated
  using (exists (
    select 1 from public.vendors v
    where v.id = operating_hours.vendor_id and v.owner_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.vendors v
    where v.id = operating_hours.vendor_id and v.owner_id = (select auth.uid())
  ));

-- products
create policy "Logged-in users read products" on public.products
  for select to authenticated
  using (true);

create policy "Owners manage their products" on public.products
  for all to authenticated
  using (exists (
    select 1 from public.vendors v
    where v.id = products.vendor_id and v.owner_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.vendors v
    where v.id = products.vendor_id and v.owner_id = (select auth.uid())
  ));

-- orders: the customer who placed it, or the vendor who owns the store. Read only.
create policy "Customers and vendors read their orders" on public.orders
  for select to authenticated
  using (
    customer_id = (select auth.uid())
    or exists (
      select 1 from public.vendors v
      where v.id = orders.vendor_id and v.owner_id = (select auth.uid())
    )
  );

-- order_items and history: visible when the parent order is visible (orders RLS applies).
create policy "Read items of visible orders" on public.order_items
  for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_items.order_id));

create policy "Read history of visible orders" on public.order_status_history
  for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_status_history.order_id));

-- ---------------------------------------------------------------------------
-- Profile row on sign-up, from the user metadata (role, full_name, phone, address).
-- ---------------------------------------------------------------------------

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, role, full_name, phone, address)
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
    nullif(trim(new.raw_user_meta_data ->> 'address'), '')
  );
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
