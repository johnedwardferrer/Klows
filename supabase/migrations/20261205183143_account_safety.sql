-- Step 20: account safety.
-- 1. store_blocks: a vendor blocks a customer from one of their orders. A blocked customer
--    can't place orders at that store (place_order(): BLOCKED_BY_STORE); every other store
--    still works, and orders already placed are handled as usual. Written only by
--    block_customer() / unblock_customer(); the store's owner reads its rows (never the
--    customer's id: no column grant). Customers read nothing (they learn it only from
--    place_order()'s error).
-- 2. place_order(): + BLOCKED_BY_STORE, + TOO_MANY_PENDING (a customer may have at most 2
--    pending orders at a time, at any stores).
-- 3. delete_account(): + removes the person's block rows (as customer and as vendor).
-- CAPTCHA and email confirmation are Supabase Auth settings (no SQL).
-- Part 1 can run twice ("if not exists", "or replace"): a first push stopped half-way.

-- ---------------------------------------------------------------------------
-- 1. store_blocks
-- ---------------------------------------------------------------------------

create table if not exists public.store_blocks (
  id bigint generated always as identity primary key,
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  customer_id uuid not null references public.profiles (id) on delete cascade,
  -- The order the vendor blocked from (shown on the vendor's list). Kept null if it's gone.
  order_id bigint references public.orders (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (vendor_id, customer_id)
);

create index if not exists store_blocks_customer_idx on public.store_blocks (customer_id);
create index if not exists store_blocks_order_idx on public.store_blocks (order_id);

alter table public.store_blocks enable row level security;

revoke all on public.store_blocks from anon, authenticated;
-- No customer_id: the vendor never needs the customer's account id.
grant select (id, vendor_id, order_id, created_at) on public.store_blocks to authenticated;

drop policy if exists "Store owners read their own blocks" on public.store_blocks;

create policy "Store owners read their own blocks" on public.store_blocks
  for select to authenticated
  using (vendor_id in (select v.id from public.vendors v where v.owner_id = (select auth.uid())));

-- block_customer(order id): the owner of the order's store blocks that order's customer.
-- The customer comes from the order, never from the browser. Returns the block id.
create or replace function public.block_customer(p_order_id bigint)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_order record;
  v_id bigint;
begin
  select o.id, o.vendor_id, o.customer_id, c.deleted_at as customer_deleted
  into v_order
  from public.orders o
  join public.vendors v on v.id = o.vendor_id
  join public.profiles c on c.id = o.customer_id
  where o.id = p_order_id and v.owner_id = v_uid;
  if v_uid is null or not found then
    raise exception 'ORDER_NOT_FOUND';
  end if;

  if not public.my_account_active() then
    raise exception 'ACCOUNT_SUSPENDED';
  end if;

  -- Nothing to block, and no new record about a deleted person.
  if v_order.customer_deleted is not null then
    raise exception 'CUSTOMER_DELETED';
  end if;

  insert into public.store_blocks (vendor_id, customer_id, order_id)
  values (v_order.vendor_id, v_order.customer_id, v_order.id)
  on conflict (vendor_id, customer_id) do nothing
  returning id into v_id;
  if v_id is null then
    raise exception 'ALREADY_BLOCKED';
  end if;
  return v_id;
end;
$$;

-- unblock_customer(block id): the store's owner removes one of their blocks.
create or replace function public.unblock_customer(p_block_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.store_blocks b
  using public.vendors v
  where b.id = p_block_id and v.id = b.vendor_id and v.owner_id = (select auth.uid());
  if not found then
    raise exception 'BLOCK_NOT_FOUND';
  end if;
end;
$$;

-- my_blocked_customers(): the caller's store's blocks, newest first, with the customer's name
-- (the same name the vendor sees on that customer's orders).
create or replace function public.my_blocked_customers()
returns table (id bigint, customer_name text, order_id bigint, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select b.id, c.full_name, b.order_id, b.created_at
  from public.store_blocks b
  join public.vendors v on v.id = b.vendor_id
  join public.profiles c on c.id = b.customer_id
  where v.owner_id = (select auth.uid())
  order by b.created_at desc, b.id desc;
$$;

-- order_customer_block(order id): the block id when the store's owner has blocked this
-- order's customer, else null (also for someone else's order). For the vendor's order page.
create or replace function public.order_customer_block(p_order_id bigint)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select b.id
  from public.orders o
  join public.vendors v on v.id = o.vendor_id
  join public.store_blocks b on b.vendor_id = o.vendor_id and b.customer_id = o.customer_id
  where o.id = p_order_id and v.owner_id = (select auth.uid());
$$;

revoke execute on function
  public.block_customer(bigint),
  public.unblock_customer(bigint),
  public.my_blocked_customers(),
  public.order_customer_block(bigint)
  from public, anon;

grant execute on function
  public.block_customer(bigint),
  public.unblock_customer(bigint),
  public.my_blocked_customers(),
  public.order_customer_block(bigint)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 2. place_order(): + BLOCKED_BY_STORE and TOO_MANY_PENDING (same signature, so its grants
--    are kept).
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
-- 3. delete_account(): + the person's block rows (same signature; service_role only).
-- ---------------------------------------------------------------------------

create or replace function public.delete_account(p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.profiles;
  v_store uuid;
  v_name text;
begin
  select * into p from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'USER_NOT_FOUND';
  end if;
  if p.deleted_at is not null then
    return p.role::text;
  end if;
  if p.role = 'admin' then
    raise exception 'CANNOT_DELETE_ADMIN';
  end if;

  -- Lock the store: place_order() locks it too, so no new order slips in while we check.
  select v.id into v_store from public.vendors v where v.owner_id = p_user_id for update;

  if exists (
    select 1 from public.orders o
    where (o.customer_id = p_user_id or o.vendor_id = v_store)
      and o.status in ('pending', 'accepted', 'preparing', 'ready_for_pickup', 'out_for_delivery')
  ) then
    raise exception 'ACTIVE_ORDERS';
  end if;

  -- The name others saw ("Juan D.") in their notifications about this person's orders.
  v_name := private.short_name(p.full_name);
  update public.notifications n
  set title = private.shorten(case when v_name <> '' then replace(n.title, v_name, 'Deleted user') else n.title end, 160),
      body = private.shorten(case
        when n.kind = 'message' then 'Message removed'
        when n.kind = 'review' then 'Deleted user · Order #' || n.order_id
        when v_name <> '' then replace(n.body, v_name, 'Deleted user')
        else n.body
      end, 400)
  where n.user_id <> p_user_id
    and n.order_id in (select o.id from public.orders o where o.customer_id = p_user_id);

  -- As a customer: past orders stay for the store, without personal details.
  update public.orders
  set delivery_address = null, delivery_location = null, note = null, anonymized_at = now()
  where customer_id = p_user_id;
  update public.reviews set comment = null, reviewer_name = 'Deleted user' where customer_id = p_user_id;
  delete from public.favorites where customer_id = p_user_id;
  -- Step 20: stores' blocks of this customer.
  delete from public.store_blocks where customer_id = p_user_id;

  -- Messages stay (the other side sees that they existed), without their text.
  update public.messages set body = 'Message removed' where sender_id = p_user_id;

  if v_store is not null then
    -- Customers' notifications about this store's chat messages and replies.
    update public.notifications n
    set body = case n.kind when 'message' then 'Message removed' else 'Reply removed' end
    where n.user_id <> p_user_id
      and n.kind in ('message', 'review_reply')
      and n.order_id in (select o.id from public.orders o where o.vendor_id = v_store);

    update public.reviews set vendor_reply = null, replied_at = null
    where vendor_id = v_store and vendor_reply is not null;
    -- Order lines keep their copied name and price (order_items.product_id becomes null).
    delete from public.products where vendor_id = v_store;
    delete from public.operating_hours where vendor_id = v_store;
    delete from public.outside_sales where vendor_id = v_store;
    delete from public.favorites where vendor_id = v_store;
    delete from public.store_blocks where vendor_id = v_store;
    -- The name stays on customers' past orders; the rest goes.
    update public.vendors
    set deleted_at = now(), is_open = false, location = null, pickup_address = null,
        contact_phone = null, tagline = null, description = null, area = null
    where id = v_store;
  end if;

  delete from public.notifications where user_id = p_user_id;
  update public.profiles
  set full_name = 'Deleted user', phone = null, address = null, deleted_at = now()
  where id = p_user_id;

  return p.role::text;
end;
$$;
