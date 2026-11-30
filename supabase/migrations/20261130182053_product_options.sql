-- Step 10b: product options (size, sugar level, add-ons).
-- 1. option_groups / options: a product's choices. Anyone signed in can read them; only the
--    product's vendor can change them (RLS below, and set_product_options()).
-- 2. order_items.options: a copy of the chosen options ({group, name, extra_price}), like
--    name and price. order_items.price is now the unit price = base price + chosen extras.
-- 3. place_order(): every item may carry "options": [option ids]. A missing "options" key
--    counts as no options, so carts from before this step keep working. place_order()
--    checks the options and works out every price itself.
--    New error codes (error.details has {"product", "group", "max"} as JSON):
--      OPTION_NOT_FOUND   an option that isn't one of that product's
--      OPTION_UNAVAILABLE a chosen option is unavailable, or a required group has no
--                         available option left (then the product can't be ordered)
--      OPTION_REQUIRED    a required group has no choice
--      TOO_MANY_OPTIONS   more than one in a 'one' group, more than max_choices in 'many'

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.option_groups (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  kind text not null check (kind in ('one', 'many')),
  required boolean not null default false,
  -- Only for 'many' groups: how many options the customer may pick.
  max_choices integer check (max_choices between 1 and 12),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  check ((kind = 'one' and max_choices is null) or (kind = 'many' and max_choices is not null))
);

create table public.options (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.option_groups (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  extra_price numeric(10, 2) not null default 0 check (extra_price between 0 and 100000),
  is_available boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index option_groups_product_idx on public.option_groups (product_id, sort_order);
create index options_group_idx on public.options (group_id, sort_order);

revoke all on public.option_groups, public.options from anon, authenticated;
grant select, insert, update, delete on public.option_groups, public.options to authenticated;

alter table public.option_groups enable row level security;
alter table public.options enable row level security;

create policy "Logged-in users read option groups" on public.option_groups
  for select to authenticated
  using (true);

create policy "Owners add option groups" on public.option_groups
  for insert to authenticated
  with check (exists (
    select 1 from public.products p
    join public.vendors v on v.id = p.vendor_id
    where p.id = option_groups.product_id and v.owner_id = (select auth.uid())
  ));

create policy "Owners update option groups" on public.option_groups
  for update to authenticated
  using (exists (
    select 1 from public.products p
    join public.vendors v on v.id = p.vendor_id
    where p.id = option_groups.product_id and v.owner_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.products p
    join public.vendors v on v.id = p.vendor_id
    where p.id = option_groups.product_id and v.owner_id = (select auth.uid())
  ));

create policy "Owners delete option groups" on public.option_groups
  for delete to authenticated
  using (exists (
    select 1 from public.products p
    join public.vendors v on v.id = p.vendor_id
    where p.id = option_groups.product_id and v.owner_id = (select auth.uid())
  ));

create policy "Logged-in users read options" on public.options
  for select to authenticated
  using (true);

create policy "Owners add options" on public.options
  for insert to authenticated
  with check (exists (
    select 1 from public.option_groups g
    join public.products p on p.id = g.product_id
    join public.vendors v on v.id = p.vendor_id
    where g.id = options.group_id and v.owner_id = (select auth.uid())
  ));

create policy "Owners update options" on public.options
  for update to authenticated
  using (exists (
    select 1 from public.option_groups g
    join public.products p on p.id = g.product_id
    join public.vendors v on v.id = p.vendor_id
    where g.id = options.group_id and v.owner_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.option_groups g
    join public.products p on p.id = g.product_id
    join public.vendors v on v.id = p.vendor_id
    where g.id = options.group_id and v.owner_id = (select auth.uid())
  ));

create policy "Owners delete options" on public.options
  for delete to authenticated
  using (exists (
    select 1 from public.option_groups g
    join public.products p on p.id = g.product_id
    join public.vendors v on v.id = p.vendor_id
    where g.id = options.group_id and v.owner_id = (select auth.uid())
  ));

-- Order items keep a copy of the chosen options.
alter table public.order_items add column options jsonb not null default '[]'::jsonb;

-- ---------------------------------------------------------------------------
-- set_product_options: the vendor saves all of one product's groups and options in one
-- transaction. Rows that keep their id are updated (so carts holding those option ids keep
-- working), rows without an id are added, rows left out are deleted.
-- SECURITY INVOKER: the owner RLS policies above still decide what may change.
-- p_groups: [{"id"?: uuid, "name": "Size", "kind": "one" | "many", "required": true,
--             "max_choices": null | 1..12,
--             "options": [{"id"?: uuid, "name": "Large", "extra_price": 20, "is_available": true}]}]
-- Up to 6 groups, 1–12 options each. Order in the array = order on screen.
-- Error codes: PRODUCT_NOT_FOUND, INVALID_OPTIONS.
-- ---------------------------------------------------------------------------

create function public.set_product_options(p_product_id uuid, p_groups jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  c_uuid constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  g jsonb;
  o jsonb;
  g_n integer;
  o_n integer;
  v_group_id uuid;
  v_option_id uuid;
  v_name text;
  v_kind text;
  v_max integer;
  v_extra numeric;
  v_count integer;
  v_keep_groups uuid[] := '{}';
  v_keep_options uuid[];
  v_all_ids text[];
begin
  if not exists (
    select 1 from public.products p
    join public.vendors v on v.id = p.vendor_id
    where p.id = p_product_id and v.owner_id = (select auth.uid())
  ) then
    raise exception 'PRODUCT_NOT_FOUND';
  end if;

  if p_groups is null or jsonb_typeof(p_groups) <> 'array' or jsonb_array_length(p_groups) > 6 then
    raise exception 'INVALID_OPTIONS';
  end if;

  -- Every id that is sent must be unique and must already belong to this product
  -- (groups) or to that same group (options).
  select coalesce(array_agg(x), '{}') into v_all_ids
  from (
    select ge ->> 'id' as x from jsonb_array_elements(p_groups) ge where ge ? 'id' and ge ->> 'id' is not null
    union all
    select oe ->> 'id' from jsonb_array_elements(p_groups) ge,
      jsonb_array_elements(case when jsonb_typeof(ge -> 'options') = 'array' then ge -> 'options' else '[]'::jsonb end) oe
    where oe ? 'id' and oe ->> 'id' is not null
  ) s;
  if exists (select 1 from unnest(v_all_ids) x where x !~ c_uuid)
    or (select count(distinct x) from unnest(v_all_ids) x) <> cardinality(v_all_ids) then
    raise exception 'INVALID_OPTIONS';
  end if;

  -- Groups the vendor kept: remove the others first (their options go with them).
  for g in select value from jsonb_array_elements(p_groups) loop
    if jsonb_typeof(g) <> 'object' then
      raise exception 'INVALID_OPTIONS';
    end if;
    if g ->> 'id' is not null then
      if not exists (
        select 1 from public.option_groups og
        where og.id = (g ->> 'id')::uuid and og.product_id = p_product_id
      ) then
        raise exception 'INVALID_OPTIONS';
      end if;
      v_keep_groups := v_keep_groups || (g ->> 'id')::uuid;
    end if;
  end loop;

  delete from public.option_groups
  where product_id = p_product_id and not (id = any (v_keep_groups));

  for g, g_n in select value, ordinality from jsonb_array_elements(p_groups) with ordinality loop
    v_name := trim(coalesce(g ->> 'name', ''));
    v_kind := g ->> 'kind';
    if length(v_name) not between 1 and 40
      or v_kind is null or v_kind not in ('one', 'many')
      or jsonb_typeof(g -> 'required') is distinct from 'boolean'
      or jsonb_typeof(g -> 'options') is distinct from 'array'
    then
      raise exception 'INVALID_OPTIONS';
    end if;
    v_count := jsonb_array_length(g -> 'options');
    if v_count not between 1 and 12 then
      raise exception 'INVALID_OPTIONS';
    end if;
    if v_kind = 'one' then
      if g -> 'max_choices' is not null and jsonb_typeof(g -> 'max_choices') <> 'null' then
        raise exception 'INVALID_OPTIONS';
      end if;
      v_max := null;
    else
      if jsonb_typeof(g -> 'max_choices') is distinct from 'number'
        or (g ->> 'max_choices')::numeric <> trunc((g ->> 'max_choices')::numeric)
        or (g ->> 'max_choices')::numeric not between 1 and v_count
      then
        raise exception 'INVALID_OPTIONS';
      end if;
      v_max := (g ->> 'max_choices')::integer;
    end if;

    if g ->> 'id' is not null then
      v_group_id := (g ->> 'id')::uuid;
      update public.option_groups
      set name = v_name, kind = v_kind, required = (g ->> 'required')::boolean,
          max_choices = v_max, sort_order = g_n
      where id = v_group_id;
    else
      insert into public.option_groups (product_id, name, kind, required, max_choices, sort_order)
      values (p_product_id, v_name, v_kind, (g ->> 'required')::boolean, v_max, g_n)
      returning id into v_group_id;
    end if;

    -- Options of this group: ids must already be in this group.
    v_keep_options := '{}';
    for o in select value from jsonb_array_elements(g -> 'options') loop
      if jsonb_typeof(o) <> 'object' then
        raise exception 'INVALID_OPTIONS';
      end if;
      if o ->> 'id' is not null then
        if not exists (
          select 1 from public.options op where op.id = (o ->> 'id')::uuid and op.group_id = v_group_id
        ) then
          raise exception 'INVALID_OPTIONS';
        end if;
        v_keep_options := v_keep_options || (o ->> 'id')::uuid;
      end if;
    end loop;

    delete from public.options where group_id = v_group_id and not (id = any (v_keep_options));

    for o, o_n in select value, ordinality from jsonb_array_elements(g -> 'options') with ordinality loop
      v_name := trim(coalesce(o ->> 'name', ''));
      if length(v_name) not between 1 and 40
        or jsonb_typeof(o -> 'extra_price') is distinct from 'number'
        or jsonb_typeof(o -> 'is_available') is distinct from 'boolean'
      then
        raise exception 'INVALID_OPTIONS';
      end if;
      v_extra := (o ->> 'extra_price')::numeric;
      if v_extra not between 0 and 100000 or v_extra <> round(v_extra, 2) then
        raise exception 'INVALID_OPTIONS';
      end if;

      if o ->> 'id' is not null then
        update public.options
        set name = v_name, extra_price = v_extra, is_available = (o ->> 'is_available')::boolean,
            sort_order = o_n
        where id = (o ->> 'id')::uuid;
      else
        insert into public.options (group_id, name, extra_price, is_available, sort_order)
        values (v_group_id, v_name, v_extra, (o ->> 'is_available')::boolean, o_n)
        returning id into v_option_id;
      end if;
    end loop;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- place_order: items may carry options. Same signature as Step 10.
-- ---------------------------------------------------------------------------

-- One order line: a product, how many, and the chosen option ids (sorted, no repeats).
create type private.order_line as (pid uuid, qty integer, opts uuid[]);

create or replace function public.place_order(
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
  v_subtotal numeric(10, 2) := 0;
  v_lines private.order_line[];
  v_line private.order_line;
  v_pids uuid[];
  v_earliest timestamptz;
  v_order_id bigint;
  v_product public.products;
  v_bad record;
  v_unit numeric(10, 2);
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
    customer_id, vendor_id, fulfillment, delivery_address,
    subtotal, delivery_fee, total, payment_method, status, note, requested_at
  )
  values (
    v_uid, v.id, p_fulfillment, v_address,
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
-- Reading functions: items now include their options.
-- ---------------------------------------------------------------------------

create or replace function public.vendor_orders(p_order_id bigint default null)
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

create or replace function public.customer_orders(p_order_id bigint default null)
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
  public.set_product_options(uuid, jsonb),
  public.place_order(uuid, public.fulfillment_type, jsonb, text, text, timestamptz),
  public.vendor_orders(bigint),
  public.customer_orders(bigint)
  from public, anon;

grant execute on function
  public.set_product_options(uuid, jsonb),
  public.place_order(uuid, public.fulfillment_type, jsonb, text, text, timestamptz),
  public.vendor_orders(bigint),
  public.customer_orders(bigint)
  to authenticated;
