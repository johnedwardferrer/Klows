-- The "Owners manage ..." policies were FOR ALL, which overlapped the public SELECT policy
-- (Supabase advisor: multiple_permissive_policies). Same access, split per action.

drop policy "Owners manage their hours" on public.operating_hours;

create policy "Owners add hours" on public.operating_hours
  for insert to authenticated
  with check (exists (
    select 1 from public.vendors v
    where v.id = operating_hours.vendor_id and v.owner_id = (select auth.uid())
  ));

create policy "Owners update hours" on public.operating_hours
  for update to authenticated
  using (exists (
    select 1 from public.vendors v
    where v.id = operating_hours.vendor_id and v.owner_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.vendors v
    where v.id = operating_hours.vendor_id and v.owner_id = (select auth.uid())
  ));

create policy "Owners delete hours" on public.operating_hours
  for delete to authenticated
  using (exists (
    select 1 from public.vendors v
    where v.id = operating_hours.vendor_id and v.owner_id = (select auth.uid())
  ));

drop policy "Owners manage their products" on public.products;

create policy "Owners add products" on public.products
  for insert to authenticated
  with check (exists (
    select 1 from public.vendors v
    where v.id = products.vendor_id and v.owner_id = (select auth.uid())
  ));

create policy "Owners update products" on public.products
  for update to authenticated
  using (exists (
    select 1 from public.vendors v
    where v.id = products.vendor_id and v.owner_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.vendors v
    where v.id = products.vendor_id and v.owner_id = (select auth.uid())
  ));

create policy "Owners delete products" on public.products
  for delete to authenticated
  using (exists (
    select 1 from public.vendors v
    where v.id = products.vendor_id and v.owner_id = (select auth.uid())
  ));
