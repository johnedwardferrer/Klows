# Klows — two-phone demo checklist

The demo passes when the whole run below passes **twice in a row**.
All demo accounts use the password in `SEED_PASSWORD` (`.env.local`).
Milestone 1 is "Demo run" (steps 1–10); each later section adds one Milestone 2 feature.
Step-by-step test cases with results: `docs/test-cases.md`. How to use the app:
`docs/user-guide.md`.

## Before the demo

- [ ] Run `npm run seed` the day before the demo, so the past orders and reviews (last 30
      days, counted back from the day you seed) are fresh and none of them fall on demo day.
- [ ] On demo day, run `npm run seed` again only if the data needs a reset, THEN log in on
      both phones (seeding logs everyone out).
- [ ] Check the time: Ate Lorna is open 10 AM–7 PM Manila time; widen her hours in the Store
      tab if needed.
- [ ] Open the Vercel link once on each phone; use mobile data if the Wi-Fi is weak.
- [ ] Delivery spot (Step 16): delivery needs a real spot (GPS or a pin), never the default
      location. The demo is at the CvSU Imus campus; Ate Lorna is about 1.4 km away and
      delivers within 3 km, so phone A just uses its real GPS: allow location when asked (or
      Location chip, "Use my location"). The chip says "Your current location" with a GPS tag.
      The Vercel link is HTTPS, so GPS works.
- [ ] Fallback only, if GPS is off, refused or wrong indoors: Location chip, "Pick a spot on the
      map", and pin a spot on the campus. Don't tap "Use my location" after that, or the GPS
      spot replaces the pin.
- [ ] Every seeded store is made up and shows a "Demo store" label; the landing page says so.
- [ ] Admin (Step 17): `admin@klows.test` is seeded. If you hid or suspended something while
      rehearsing, undo it in `/admin` (the report's actions) or run `npm run seed`.
- [ ] Open the app at least once a week until the demo (Supabase pauses idle free projects
      after 7 days).

## Demo run

1. [ ] Phone A: `customer@klows.test`. Phone B: `lorna@klows.test`.
2. [ ] A: allow location, see vendors nearest first on the list and the map.
   [ ] A: Browse, Filters, Distance: 1 km shows only the stalls around campus; 3, 5, 10 and
       20 km each add more (20 km adds the Dasmariñas and General Trias stores). Set it back
       to 10 km.
3. [ ] A: open Ate Lorna's store, add 2 items, check the cart total.
4. [ ] A: check out with delivery and cash, get the order number. (Checkout shows
        "Delivering to Your current location"; "Pinned spot" if you used the fallback pin.)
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

A on `customer@klows.test` (GPS on campus, about 1.4 km from Ate Lorna), B on `lorna@klows.test`.

32. [ ] A: tap the heart on Ate Lorna's store card. It turns solid ube and "Saved … to your
        favorites" shows. Home now has "Your favorites" right after "Order again". Account,
        Favorites lists the store; the heart is also on the storefront and the map preview.
33. [ ] A: Location chip, "Pick a spot on the map", pin a spot about 5 km from Ate Lorna. Her
        card and storefront say "Pickup only for your location"; at checkout, Delivery is greyed
        out ("Doesn't deliver to your location (it delivers within 3 km)"). Pickup still works.
34. [ ] A: Location chip, "Use default location", then checkout with Delivery: "Set your
        delivery spot" with "Use my GPS" and "Pick on map"; Place order stays off until a spot
        is set (the default, "CvSU Imus", is never used for delivery). Tap "Pick on map", tap
        the campus: checkout opens again with "Delivering to Pinned spot". Place the order.
35. [ ] B: the new order hides the address and the spot until Accept. After Accept: the
        address and "1.4 km from your store · Open map" (about; opens OpenStreetMap at the pin).
36. [ ] B: Store tab, "I deliver within 3 km": tap + to 6 km, Save store details. A (still
        5 km away, refresh): Delivery is available again.

## Reports and the admin (Step 17)

Phone A on `lorna@klows.test` (the vendor reports), phone B on `admin@klows.test`. The seed
already leaves 2 open reports (a store and a review) on real targets, so `/admin` has
something to show even if the live part fails. Before you start, note Ate Lorna's rating on
her storefront (e.g. "★ 4.7 (19)") from a customer phone or a screenshot.

37. [ ] B: log in as `admin@klows.test`: "Klows admin" opens on Open (2) with the 2 demo
        reports, oldest first. Tap one ("View"): the store or the review in full, and the
        actions.
38. [ ] A: Dashboard, Reviews card, pick a review, tap "Report", choose "Abusive", write a
        short note, "Send report": "Thanks, we'll look into it." Report the same review again:
        "You already reported this."
39. [ ] B (within 15 seconds, or pull to refresh): Open (3); the new card says
        "…-star review of Ate Lorna's Homemade Meals", reason Abusive, by Ate Lorna's.
        Tap View, "Hide review", add a note, "Yes, hide review". The report moves to Done;
        Log shows "Hid a review" with the note.
40. [ ] Customer phone (`customer@klows.test` or log A in as one): Ate Lorna's storefront no
        longer shows that review, and the rating/count changed. A (Lorna): the review is gone
        from Reviews too.
41. [ ] B: on the same report, "Show review again" brings it back (the rating goes back too).
42. [ ] Optional, suspensions: B opens the demo store report (Oven ni Carmi), "Suspend store":
        the store disappears from the customer's Browse/map, its link says "This store isn't
        available". "Unsuspend store" brings it back. Suspending an account (e.g. from an order
        report): that person sees only "Your account is suspended" after login. Unsuspend after
        the demo, or run `npm run seed`.

## Privacy and account deletion (Step 18)

Use a NEW email each time (e.g. `demo-delete-1@example.com`); never delete a seeded account.

43. [ ] A: Log out, open the landing page: "Privacy Notice" and "Photo credits" links at the
        bottom. Tap "Privacy Notice": it opens without logging in.
44. [ ] A: Sign up as a customer. Leave "I agree to the Privacy Notice" unticked: the account
        isn't made. Tick it, Create account: Home opens.
45. [ ] A: Account, "Delete my account": the screen lists what is removed and what stays.
        Enter the password, "Delete my account": "Your account was deleted". Logging in with
        that email and password no longer works.
46. [ ] A (`customer@klows.test`) with an order that isn't finished yet: "Delete my account"
        shows "You have 1 order that isn't finished yet…" and no form.

## Photos and opening hours (Step 19)

47. [ ] A: Home and Ate Lorna's store show real food photos; food without a photo keeps its
        emoji tile. Account, "Photo credits" lists each photo with its author and licence.
48. [ ] B (any vendor, e.g. `lorna@klows.test`): Store tab, Opening hours. Set one day to
        5:00 PM – 6:00 AM (remove the next day's hours first if they overlap): no red error;
        under the row "Closes 6 AM on Tuesday"; the next day says "Until 6 AM (from Monday)".
        Save hours, reload: still one row. Put her hours back (10 AM–7 PM) afterwards, or run
        `npm run seed`.

## Where the stores are (CvSU Imus demo)

Seen from the CvSU Imus campus (Palico IV, 14.4286, 120.9472). Customers get distances from
each store's public point (100–200 m from its pin), so these can be off by up to 0.2 km;
`npm run seed` prints the exact ones at the end. "To campus" = delivers to a customer there.

| Store | Area | km | Delivery |
|---|---|---|---|
| Ate Grace's Isaw at BBQ (night) | Palico I | 0.4 | 3 km, to campus |
| Kuya Ramil's Burger Cart (night) | Palico IV | 0.4 | pickup only |
| Mang Ben's Binatog at Mais | Palico II | 0.5 | pickup only |
| Ate Joy's Snack Corner | Palico II | 0.6 | 2 km, to campus |
| Kuya Dan's Fishball Cart | Tanzang Luma I | 0.6 | pickup only |
| Tito Boy's Taho & Merienda | Tanzang Luma I | 0.7 | pickup only |
| Mang Isko's Balut at Penoy (night) | Tanzang Luma II | 0.7 | pickup only |
| Rodel's Night Kapihan (night) | Palico I | 0.6 | pickup only |
| **Ate Lorna's Homemade Meals** | Bayan Luma I | 1.4 | 3 km, to campus |
| Gotohan ni Aling Lydia (night) | Tanzang Luma V | 1.6 | 3 km, to campus |
| Nanay Pilar's Bulalo at Mami (night) | Medicion I-A | 1.7 | 5 km, to campus |
| Tess's Carinderia & Longganisa | Medicion I-A | 1.7 | 5 km, to campus |
| Kakanin ni Lola Ising | Medicion I-B | 2.0 | 3 km, to campus |
| Lugawan ni Mang Romy (night) | Bayan Luma V | 2.0 | 3 km, to campus |
| Ate Weng's Midnight Silog (night) | Tanzang Luma VI | 2.3 | 4 km, to campus |
| Oven ni Carmi (closed) | Buhay na Tubig | 2.7 | 4 km |
| Bakes by Mika | Pag-asa I | 3.3 | 2 km (pickup only for campus) |
| Bert's Sisig at Pulutan (night) | Bucandala IV | 3.9 | 3 km (pickup only for campus) |
| Kusina ni Aling Nena | Mariano Espeleta I | 4.1 | 5 km, to campus |
| Aling Bebang's Ihaw-Ihaw | Malagasang I-A | 4.1 | pickup only |
| Panaderya ni Mang Celso (night) | Magdalo | 4.2 | 2 km (pickup only for campus) |
| Tita Baby's Lomi House (night) | Malagasang I-G | 6.1 | 5 km (pickup only for campus) |
| Kuya Jun's Pares House (night) | Anabu II-D | 6.1 | 4 km (pickup only for campus) |
| Aling Siony's Bibingka at Puto Bumbong | Santa Isabel, Kawit | 6.5 | 3 km |
| JM's Silog House | Pasong Buaya I | 6.9 | 4 km (pickup only for campus) |
| Ate Rose's Pancit Malabon | Molino IV, Bacoor | 7.3 | 5 km |
| Mang Rudy's Lechon Manok | Pasong Camachile I, General Trias | 9.0 | 4 km |
| Bea's Milk Tea Hub | Zone I, Dasmariñas | 11.0 | 3 km |
| Kuya Paolo's Shawarma Rice (evening) | Burol I, Dasmariñas | 11.3 | 4 km |
| Kusina ni Kuya Marvin (evening) | Buenavista I, General Trias | 13.1 | 5 km |
| Tita Mels' Leche Flan at Ube Halaya | Sampaloc I, Dasmariñas | 14.8 | 3 km |
| Ate Liza's Empanada at Pastillas | Manggahan, General Trias | 15.6 | 2 km |
