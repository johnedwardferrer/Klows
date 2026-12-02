-- Step 18 fix: removing a vendor's replies must clear replied_at too (reviews_check:
-- vendor_reply and replied_at are both set or both null). Same signature, so the grants
-- (service_role only) are kept.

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
