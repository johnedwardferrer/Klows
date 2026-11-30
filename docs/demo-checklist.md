# Klows — two-phone demo checklist (Milestone 1)

The demo passes when the whole run below passes **twice in a row**.
All demo accounts use the password in `SEED_PASSWORD` (`.env.local`).

## Before the demo

- [ ] Run `npm run seed`, THEN log in on both phones (seeding logs everyone out).
- [ ] Check the time: Ate Lorna is open 10 AM–7 PM Manila time; widen her hours in the Store
      tab if needed.
- [ ] Open the Vercel link once on each phone; use mobile data if the Wi-Fi is weak.
- [ ] Open the app at least once a week until the demo (Supabase pauses idle free projects
      after 7 days).

## Demo run

1. [ ] Phone A: `customer@klows.test`. Phone B: `lorna@klows.test`.
2. [ ] A: allow location, see vendors nearest first on the list and the map.
3. [ ] A: open Ate Lorna's store, add 2 items, check the cart total.
4. [ ] A: check out with delivery and cash, get the order number.
5. [ ] B: sees the new order within 10 seconds; customer address hidden.
6. [ ] B: Accept; address appears. A shows "Accepted".
7. [ ] B: Start preparing, Out for delivery, Completed; A shows each change.
8. [ ] B: switch the store to Closed; A cannot order and sees why. Switch it back.
9. [ ] A: order history shows the completed order.
10. [ ] B: log in as another vendor; Lorna's order is not visible.
