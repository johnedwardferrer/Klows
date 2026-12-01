# Klows — two-phone demo checklist (Milestone 1)

The demo passes when the whole run below passes **twice in a row**.
All demo accounts use the password in `SEED_PASSWORD` (`.env.local`).

## Before the demo

- [ ] Run `npm run seed` the day before the demo, so the past orders and reviews (last 30
      days, counted back from the day you seed) are fresh and none of them fall on demo day.
- [ ] On demo day, run `npm run seed` again only if the data needs a reset, THEN log in on
      both phones (seeding logs everyone out).
- [ ] Check the time: Ate Lorna is open 10 AM–7 PM Manila time; widen her hours in the Store
      tab if needed.
- [ ] Open the Vercel link once on each phone; use mobile data if the Wi-Fi is weak.
- [ ] Delivery spot (Step 16): delivery needs a real spot (GPS or a pin), never the default
      location, and Ate Lorna delivers within 3 km. On phone A, tap the Location chip, "Pick a
      spot on the map", and pin a spot about 1 km from Ate Lorna's store (Malagasang I-C,
      Imus). This works even if the demo room is outside Imus. Don't tap "Use my location"
      during the demo after that, or the GPS spot replaces the pin.
- [ ] Open the app at least once a week until the demo (Supabase pauses idle free projects
      after 7 days).

## Demo run

1. [ ] Phone A: `customer@klows.test`. Phone B: `lorna@klows.test`.
2. [ ] A: allow location, see vendors nearest first on the list and the map.
3. [ ] A: open Ate Lorna's store, add 2 items, check the cart total.
4. [ ] A: check out with delivery and cash, get the order number. (The pinned spot from
        "Before the demo" shows as "Delivering to Pinned spot".)
5. [ ] B: sees the new order within 10 seconds; customer address hidden.
6. [ ] B: Accept; address appears. A shows "Accepted".
7. [ ] B: Start preparing, Out for delivery, Completed; A shows each change.
8. [ ] B: switch the store to Closed; A cannot order and sees why. Switch it back.
9. [ ] A: order history shows the completed order.
10. [ ] B: log in as another vendor; Lorna's order is not visible.

## Rate and reply (Step 11)

Continue right after step 9 (B logged back in as `lorna@klows.test`).

11. [ ] A: Orders shows "How was it? Rate your order" on the completed order. Open it, tap 5
        stars, write a short comment, Send review. The card turns into "Your review".
12. [ ] B: Dashboard, the Reviews card's "need a reply" number is one higher (the seed leaves
        2). Open it, tap Reply on A's review, write a reply, Send reply. The reply shows under
        the review and the Reply button is gone.
13. [ ] A: open Ate Lorna's store, scroll to Reviews: the 5 stars, the comment ("Juan D.")
        and Lorna's reply are there, and the review count next to the status went up by 1.
        The order page shows the reply too (within 10 seconds).
14. [ ] A: Browse, Filters: Sort by "Top rated" and turn on "4 stars and up". Stores show
        their stars; "New" stores (fewer than 3 reviews) are left out.

## Recommendations and Insights (Step 12)

15. [ ] A: Home shows, in this order: Can serve you, Order again (food from A's past orders),
        Best sellers, Most loved, Popular near you, Nearest to you. No order counts anywhere.
16. [ ] A: open Ate Lorna's store: 3 menu items carry the "Best seller" tag.
17. [ ] A: Browse, Filters: Sort by "Most popular". The busiest stores come first; the Food tab
        shows the "Best seller" tags.
18. [ ] B (`lorna@klows.test`): Dashboard, Insights card. Sales today includes the order from
        step 7; the 7- and 30-day numbers, the 14 day bars, top items, busiest hours and repeat
        customers are filled in from the seeded past orders. Tap + on "Sold outside Klows" on the
        Dashboard and check that Insights shows the new count on its own line.

## New vendor sets up a store (Step 13, optional)

Use a new email each time (any address; e.g. `demo-store-1@example.com`). This makes a real
store in the database: delete that user in Supabase (Authentication → Users) after the demo.

19. [ ] B: Log out, Sign up as a vendor. The app opens "Set up your store" (no tabs yet).
20. [ ] B: Fill in the name and pickup address, tap "Set your spot on the map", "Use my GPS"
        (or tap the map), "Use this spot". The Location card says "Philippines · Manila time"
        (tap Change to see the pickers). Create my store: the Dashboard opens with "Your store
        is ready", "Taking orders" off.
21. [ ] A (near B): Browse doesn't list the new store yet (no food). B: Products, add one item.
        A: the store now shows in Browse and on the map (Closed until B turns on "Taking
        orders").
22. [ ] B: Store tab, "Your account": change the phone number, Save details. Change password
        works with the right current password; a wrong one says "Your current password is wrong."

## Order chat (Step 14)

A on `customer@klows.test`, B on `lorna@klows.test`. A places a new delivery order at Ate
Lorna's (as in steps 3–4); B accepts it.

23. [ ] A: on the order page, tap "Chat with Ate Lorna's Homemade Meals". Type "Less spicy
        please", tap Send. The text box stays right above the keyboard.
24. [ ] B: within a few seconds the Orders tab shows a badge and the order card shows "1 new".
        Open the order, tap "Chat with customer": the message is there. On A, "Seen" appears
        under the message.
25. [ ] B: tap the quick reply "On the way" (it goes into the box; nothing is sent yet), tap
        Send. A sees it within a few seconds. (If A is on the Orders list instead, the Orders
        tab shows a badge.)
26. [ ] B: finish the order (Start preparing, Out for delivery, Completed). Both can still
        send; under the box: "You can send messages until …" (24 hours after it ended).

## Notifications (Step 15)

A on `customer@klows.test`, B on `lorna@klows.test`. Before you start: on B, tap the screen
once after logging in (or tap the "Tap to turn on sound for new orders" bar), so the browser
allows the sound. Turn the phone's volume up. Store tab: "New order sound" is on.

27. [ ] A: place a new pickup order at Ate Lorna's. B, within a few seconds: a beep (Android
        also vibrates), a "New order #…" toast and a count on the bell.
28. [ ] B: tap the toast: the order opens and the bell count goes away. Tap Accept.
29. [ ] A, within a few seconds: a toast "Ate Lorna's … accepted your order." and a count on
        the bell. Tap the bell: the notification is highlighted; tap it: the order opens.
30. [ ] A: open the chat and send 2 messages. B (on the Dashboard): a toast for each; the bell
        shows 1, and Notifications shows one row "Juan D.: 2 new messages" with the latest
        text. Tap it: the chat opens; no toasts while you are in it.
31. [ ] A: Notifications, "Mark all as read": the bell count goes away.

## Favorites and delivery area (Step 16)

A on `customer@klows.test` (pinned spot about 1 km from Ate Lorna), B on `lorna@klows.test`.

32. [ ] A: tap the heart on Ate Lorna's store card. It turns solid ube and "Saved … to your
        favorites" shows. Home now has "Your favorites" right after "Order again". Account,
        Favorites lists the store; the heart is also on the storefront and the map preview.
33. [ ] A: Location chip, "Pick a spot on the map", pin a spot about 5 km from Ate Lorna. Her
        card and storefront say "Pickup only for your location"; at checkout, Delivery is greyed
        out ("Doesn't deliver to your location (it delivers within 3 km)"). Pickup still works.
34. [ ] A: Location chip, "Use default location", then checkout with Delivery: "Set your
        delivery spot" with "Use my GPS" and "Pick on map"; Place order stays off until a spot
        is set. Tap "Pick on map", tap the map about 1 km from Ate Lorna: checkout opens again
        with "Delivering to Pinned spot". Place the order.
35. [ ] B: the new order hides the address and the spot until Accept. After Accept: the
        address and "1.0 km from your store · Open map" (opens OpenStreetMap at the pin).
36. [ ] B: Store tab, "I deliver within 3 km": tap + to 6 km, Save store details. A (still
        5 km away, refresh): Delivery is available again.
