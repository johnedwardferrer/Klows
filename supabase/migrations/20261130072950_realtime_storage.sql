-- Realtime on orders (RLS applies: each user only receives their own orders' changes;
-- hidden columns such as delivery_address are not sent).
alter publication supabase_realtime add table public.orders;

-- Product photos: anyone can view; a vendor writes only inside "<their user id>/...".
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-photos', 'product-photos', true, 5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

create policy "Vendors read their own product photo folder" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'product-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Vendors upload to their own product photo folder" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'product-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'vendor'
    )
  );

create policy "Vendors update their own product photos" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'product-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'product-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Vendors delete their own product photos" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'product-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
