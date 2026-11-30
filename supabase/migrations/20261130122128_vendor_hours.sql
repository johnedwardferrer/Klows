-- set_my_hours: the vendor replaces their store's weekly hours in one transaction, so a
-- failed save never leaves the store with no hours.
-- SECURITY INVOKER: it runs as the calling user, so the "Owners ... hours" RLS policies
-- still decide what may be deleted and inserted.
-- p_hours: [{"day_of_week": 1, "opens": "08:00", "closes": "14:00"}, ...]
--   day_of_week 0 = Sunday .. 6 = Saturday; times are local times in the store's time zone.
--   A day with no ranges is closed. Several ranges per day are fine if they don't overlap.
-- Error codes: STORE_NOT_FOUND, INVALID_HOURS (bad shape, bad day or time, opens >= closes),
--   OVERLAPPING_HOURS.

create function public.set_my_hours(p_hours jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_vendor_id uuid;
  v_days smallint[];
  v_opens time[];
  v_closes time[];
begin
  select v.id into v_vendor_id
  from public.vendors v
  where v.owner_id = (select auth.uid());
  if v_vendor_id is null then
    raise exception 'STORE_NOT_FOUND';
  end if;

  -- At most 4 ranges for each of the 7 days.
  if p_hours is null or jsonb_typeof(p_hours) <> 'array' or jsonb_array_length(p_hours) > 28 then
    raise exception 'INVALID_HOURS';
  end if;

  begin
    select
      coalesce(array_agg((e ->> 'day_of_week')::smallint order by n), '{}'),
      coalesce(array_agg((e ->> 'opens')::time order by n), '{}'),
      coalesce(array_agg((e ->> 'closes')::time order by n), '{}')
    into v_days, v_opens, v_closes
    from jsonb_array_elements(p_hours) with ordinality as x (e, n);
  exception when others then
    raise exception 'INVALID_HOURS';
  end;

  if exists (
    select 1
    from unnest(v_days, v_opens, v_closes) as h (d, o, c)
    where d is null or o is null or c is null or d not between 0 and 6 or o >= c
  ) then
    raise exception 'INVALID_HOURS';
  end if;

  if exists (
    select 1
    from unnest(v_days, v_opens, v_closes) with ordinality as a (d, o, c, n)
    join unnest(v_days, v_opens, v_closes) with ordinality as b (d, o, c, n)
      on a.d = b.d and a.n < b.n and a.o < b.c and b.o < a.c
  ) then
    raise exception 'OVERLAPPING_HOURS';
  end if;

  delete from public.operating_hours where vendor_id = v_vendor_id;

  insert into public.operating_hours (vendor_id, day_of_week, opens, closes)
  select v_vendor_id, d, o, c
  from unnest(v_days, v_opens, v_closes) as h (d, o, c);
end;
$$;

revoke execute on function public.set_my_hours(jsonb) from public, anon;
grant execute on function public.set_my_hours(jsonb) to authenticated;
