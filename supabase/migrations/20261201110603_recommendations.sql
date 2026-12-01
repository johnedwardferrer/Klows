-- Step 12: recommendations and vendor analytics. Plain SQL counts, no AI.
-- 1. best_sellers() / store_best_sellers(): the most ordered food (completed orders in the
--    last 30 days). popular_near_you(): the stores with the most completed orders in the
--    last 30 days. These count everyone's orders, so they are security definer, and they
--    return RANKS ONLY (1 = most ordered), never the counts: any logged-in user can call
--    them, and a store's sales volume is the vendor's own business.
-- 2. order_again(): food from the caller's own completed orders (security invoker; RLS).
-- 3. vendor_insights(): the caller's store's exact numbers (sales, orders per day, top
--    items, busiest hours, repeat customers) in the store's time zone (security invoker; RLS).
-- "Most loved" needs no function: nearby_vendors() already returns rating_avg/rating_count.

-- ---------------------------------------------------------------------------
-- Shared count (private: not callable by app users)
-- ---------------------------------------------------------------------------

-- Food from these stores ordered in at least 2 completed orders in the last 30 days, ranked
-- by number of orders, then quantity. sales_rank = across all these stores; store_rank =
-- within its own store. The product must still exist and belong to the store.
create function private.product_sales_30d(p_vendor_ids uuid[])
returns table (product_id uuid, vendor_id uuid, sales_rank integer, store_rank integer)
language sql
stable
security definer
set search_path = ''
as $$
  with s as (
    select oi.product_id, o.vendor_id, count(distinct o.id) as n, sum(oi.qty) as q
    from public.orders o
    join public.order_items oi on oi.order_id = o.id
    join public.products p on p.id = oi.product_id and p.vendor_id = o.vendor_id
    where o.vendor_id = any (p_vendor_ids)
      and o.status = 'completed'
      and o.created_at >= now() - interval '30 days'
    group by oi.product_id, o.vendor_id
    having count(distinct o.id) >= 2
  )
  select
    s.product_id,
    s.vendor_id,
    (row_number() over (order by s.n desc, s.q desc, s.product_id))::int,
    (row_number() over (partition by s.vendor_id order by s.n desc, s.q desc, s.product_id))::int
  from s;
$$;

revoke all on function private.product_sales_30d(uuid[]) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Functions the app calls
-- ---------------------------------------------------------------------------

-- Best-selling food in the stores within radius_m of the customer, best first.
-- store_rank 1-3 = that store's "Best seller" badge.
create function public.best_sellers(lat double precision, lng double precision, radius_m integer default 10000)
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
      v.location,
      extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography,
      least(greatest(radius_m, 0), 50000)
    )
  )) s
  order by s.sales_rank;
$$;

-- One store's top 3 food (the "Best seller" badge on the storefront).
create function public.store_best_sellers(p_vendor_id uuid)
returns table (product_id uuid, store_rank integer)
language sql
stable
security definer
set search_path = ''
as $$
  select s.product_id, s.store_rank
  from private.product_sales_30d(array[p_vendor_id]) s
  where s.store_rank <= 3
  order by s.store_rank;
$$;

-- Stores within radius_m with at least one completed order in the last 30 days, most
-- orders first (nearest first on a tie).
create function public.popular_near_you(lat double precision, lng double precision, radius_m integer default 10000)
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
    select v.id, extensions.st_distance(v.location, me.g) as d
    from public.vendors v
    cross join me
    where extensions.st_dwithin(v.location, me.g, least(greatest(radius_m, 0), 50000))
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

-- Food from the caller's own completed orders, most recently ordered first. Products that
-- were deleted are left out.
create function public.order_again()
returns table (product_id uuid, vendor_id uuid, last_ordered_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select oi.product_id, o.vendor_id, max(o.created_at) as last_ordered_at
  from public.orders o
  join public.order_items oi on oi.order_id = o.id
  join public.products p on p.id = oi.product_id and p.vendor_id = o.vendor_id
  where o.customer_id = (select auth.uid()) and o.status = 'completed'
  group by oi.product_id, o.vendor_id
  order by last_ordered_at desc, oi.product_id
  limit 20;
$$;

-- The caller's store's numbers. Completed orders count on the day they were completed in
-- the store's time zone (the Dashboard's "Sales today" uses the same rule); busiest hours
-- use the time the order was placed. Sales = order totals (delivery fee included); an
-- item's sales = its price x qty. Sales outside Klows have no amount, so only today's count
-- is returned (outside_today), separately.
-- Error code: STORE_NOT_FOUND.
create function public.vendor_insights()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_tz text;
  v_today date;
  v_from timestamptz;
  v_result jsonb;
begin
  select v.id, v.timezone into v_id, v_tz
  from public.vendors v
  where v.owner_id = (select auth.uid());
  if not found then
    raise exception 'STORE_NOT_FOUND';
  end if;

  v_today := (now() at time zone v_tz)::date;
  v_from := (v_today - 29)::timestamp at time zone v_tz; -- start of the oldest of the 30 days

  with done as (
    select o.id, o.customer_id, o.total, o.created_at, (o.updated_at at time zone v_tz)::date as day
    from public.orders o
    where o.vendor_id = v_id and o.status = 'completed' and o.updated_at >= v_from
  ),
  totals as (
    select jsonb_agg(
      jsonb_build_object(
        'days', d.n,
        'orders', (select count(*) from done where done.day > v_today - d.n),
        'sales', (select coalesce(sum(done.total), 0) from done where done.day > v_today - d.n)
      ) order by d.n
    ) as j
    from unnest(array[1, 7, 30]) as d (n)
  ),
  per_day as (
    select jsonb_agg(jsonb_build_object('date', x.day, 'orders', x.orders, 'sales', x.sales) order by x.day) as j
    from (
      select g.day, count(done.id)::int as orders, coalesce(sum(done.total), 0) as sales
      from (select v_today - k as day from generate_series(0, 13) as k) g
      left join done on done.day = g.day
      group by g.day
    ) x
  ),
  top as (
    select jsonb_agg(
      jsonb_build_object('name', t.name, 'qty', t.qty, 'orders', t.orders, 'sales', t.sales)
      order by t.qty desc, t.sales desc, t.name
    ) as j
    from (
      select
        (array_agg(oi.name order by done.created_at desc))[1] as name,
        sum(oi.qty)::int as qty,
        count(distinct done.id)::int as orders,
        sum(oi.price * oi.qty) as sales
      from done
      join public.order_items oi on oi.order_id = done.id
      group by coalesce(oi.product_id::text, 'name:' || oi.name)
      order by qty desc, sales desc, name
      limit 5
    ) t
  ),
  hrs as (
    select jsonb_agg(jsonb_build_object('hour', h.hour, 'orders', h.orders) order by h.hour) as j
    from (
      select extract(hour from done.created_at at time zone v_tz)::int as hour, count(*)::int as orders
      from done
      group by 1
    ) h
  ),
  cust as (
    select count(*)::int as customers, (count(*) filter (where c.n >= 2))::int as repeaters
    from (select done.customer_id, count(*) as n from done group by done.customer_id) c
  )
  select jsonb_build_object(
    'timezone', v_tz,
    'today', v_today,
    'totals', totals.j,
    'per_day', per_day.j,
    'top_items', coalesce(top.j, '[]'::jsonb),
    'hours', coalesce(hrs.j, '[]'::jsonb),
    'customers', cust.customers,
    'repeat_customers', cust.repeaters,
    'outside_today', coalesce(
      (select os.qty from public.outside_sales os where os.vendor_id = v_id and os.sale_date = v_today), 0
    )
  )
  into v_result
  from totals, per_day, top, hrs, cust;

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Logged-in users only.
-- ---------------------------------------------------------------------------

revoke execute on function
  public.best_sellers(double precision, double precision, integer),
  public.store_best_sellers(uuid),
  public.popular_near_you(double precision, double precision, integer),
  public.order_again(),
  public.vendor_insights()
  from public, anon;

grant execute on function
  public.best_sellers(double precision, double precision, integer),
  public.store_best_sellers(uuid),
  public.popular_near_you(double precision, double precision, integer),
  public.order_again(),
  public.vendor_insights()
  to authenticated;
