# Klows — step prompts for Claude Code

Use one step per session. Start each in plan mode, read the plan, then let it build.
Run `/clear` before the next step. Commit and push after every step that passes its check.

---

## Step 1 — Project setup and first deploy (Day 1)

```text
Read CLAUDE.md first. This folder already has CLAUDE.md, reference/, seed/, docs/ and .env.example.
Set up the Next.js app described in CLAUDE.md. create-next-app may refuse a non-empty folder:
if so, scaffold into a temporary folder and move the files here without overwriting existing files.
Install @supabase/supabase-js and @supabase/ssr. Set up the Supabase browser client, server client,
and session refresh in proxy.ts, following the official Supabase Next.js SSR guide.
Make .gitignore ignore .env.local but keep .env.example. Make a simple Klows landing page.
Initialize git. Show me the plan first.
```

Then (by hand): copy `.env.example` to `.env.local` and fill in your keys; push to GitHub;
import the repo in Vercel; add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
in Vercel; deploy.

**Done when:** the Vercel link opens on your phone over HTTPS.

---

## Step 2 — Database, rules, and functions (Day 2)

```text
Read CLAUDE.md. Use Supabase CLI migrations (npx supabase). Build the full database from the
"Data model", "Business rules", and "Location and privacy" sections: all tables with RLS policies;
a trigger that creates the profile row on sign-up from the user metadata (role, full_name, phone);
nearby_vendors(); place_order(); update_order_status(); a safe way for vendors to read their orders
that hides the customer's phone and address until the order is accepted; Realtime on orders; and
the product-photos storage bucket with its policies. Show me the tables, policies, and function
signatures before writing. After db push, add a small test script that proves: a customer cannot
read another customer's order; place_order fails when the store is closed, outside hours, or full;
an invalid status change fails.
```

**Done when:** `npx supabase db push` works, every table shows RLS on, and the test script passes.

---

## Step 3 — Seed script (Day 2)

```text
Read CLAUDE.md, section "Demo data". Write scripts/seed.ts and an npm "seed" script that reads
seed/klows-seed.json. Use SUPABASE_SECRET_KEY and the admin API. First delete old demo users
(emails ending in @klows.test) and their data. Create every customer and vendor user with
email_confirm true, password SEED_PASSWORD, and user metadata for the profile. Insert vendors
(location as a PostGIS point from lat and lng), operating_hours, and products. Print all logins
at the end.
```

**Done when:** `npm run seed` runs twice in a row with no errors; the dashboard shows 12 vendors
and 66 products.

---

## Step 4 — Login and roles (Day 3)

```text
Read CLAUDE.md. Add sign-up, login, and logout with email and password. Sign-up asks for name,
phone, and role (customer or vendor). After login, customers go to /home and vendors go to /vendor.
Protect routes in proxy.ts as described in CLAUDE.md. Match the look of reference/prototype.html.
```

By hand: in Supabase Auth settings, turn off email confirmation for the demo.

**Done when:** two phones log in at the same time (customer and vendor) and each lands on its own
home screen; the customer cannot open /vendor.

---

## Step 5 — Customer browsing and map (Day 4)

```text
Read CLAUDE.md. Build the customer screens with the bottom tab bar (Home, Browse, Cart, Orders,
Account), copying the look of reference/prototype.html. Home: location chip, search, categories,
nearby vendors. Browse: keyword search, category chips, list/map switch. Map: Leaflet with
OpenStreetMap, one marker per vendor, tap for a preview and a link to the store. Location: GPS,
tap on the map, or the default demo location, labelled. Data from nearby_vendors(). Storefront with
products, prices, hours, open or closed, and availability. Product page with a quantity picker.
```

**Done when:** on your phone the GPS prompt appears, and vendors show on the list and the map,
nearest first; search and categories filter correctly.

---

## Step 6 — Cart, checkout, and order tracking (Day 5)

```text
Read CLAUDE.md. Add the one-vendor cart (stored in the browser per user), with quantity change,
remove, and correct totals. Checkout: pickup or seller delivery (address required for delivery),
cash only, optional note, then call place_order(). Turn each place_order() error into a clear
message (closed, outside hours, unavailable product, full for today, below minimum order).
After ordering: confirmation with the order number, an order tracking page with a status timeline,
and an order history list. Live updates as described in CLAUDE.md "Live updates".
```

**Done when:** an order is saved with the right items and total, and a full or closed vendor blocks
the order with a clear message.

---

## Step 7 — Vendor screens (Day 6)

```text
Read CLAUDE.md. Build the vendor screens with tabs Dashboard, Orders, Products, Store, copying the
look of reference/prototype.html. Dashboard: new, active, and completed-today orders with counts and
a live badge for new orders. Order details: customer phone and address only after accepting.
Buttons call update_order_status(): Accept, Decline (pick a reason), Start preparing,
Ready for pickup or Out for delivery, Completed, Cancel (pick a reason). Products: add, edit,
remove, available switch, photo upload to the product-photos bucket. Store: open/closed switch,
daily capacity, operating hours, and store details.
```

**Done when:** phone A places an order, phone B sees it within 10 seconds, taps Accept, and phone A
shows "Accepted".

---

## Step 8 — Final check and rehearsal (Day 7)

```text
Read CLAUDE.md. Review the whole app before a live demo. Check: SUPABASE_SECRET_KEY is never in
client code or the browser bundle; RLS is on for every table; no console errors; every screen works
at 360 px wide; loading, empty, and error states exist. List the problems first, then fix them
one by one.
```

By hand: in Supabase Auth settings set the Site URL to your Vercel link; run `npm run seed`.

**Done when:** the two-phone demo checklist in the build plan passes twice in a row.

---

# Milestone 2 — step prompts

Same as Milestone 1: one step per session. Run `/clear`, turn on plan mode, paste the prompt,
read the plan, then let it build. Commit and push after every step that passes its check.

---

## Step 9 — Browse filters, budget, and radius

```text
Read CLAUDE.md. Step 9: better filtering on Browse (list and map use the same filters).
- Fix the category chips: one row that scrolls sideways, no cut-off text, the selected chip clearly
  highlighted.
- Add a Filters button (with a count of active filters) that opens a bottom sheet with Apply and Reset:
  Sort: Nearest, Lowest price (leave room for Top rated and Most popular, added in Steps 11 and 12).
  Distance: 1, 3, 5, 10 km (default 10 km).
  Budget: max price per item: P100, P200, P300, P500, Any, or a custom amount.
  Open now. Offers delivery.
- Budget: show only food at or under the budget; hide stores with no food within the budget or whose
  minimum order is above it.
- Distance: pass the radius to nearby_vendors(). On the map, show the user as a blue dot, draw the
  radius circle around them (soft ube fill, thin ube border), and fit the map to the circle.
  Show "N vendors within X km". The empty state suggests the next bigger radius.
- Keep filters in the URL so the back button works; remember radius and budget in the browser.
- Add tests for the filter logic. Check at 360 px. Commit before and after, then push.
Show me the plan first.
```

**Done when:** on your phone, choosing 1 km shrinks the circle and the list; a ₱100 budget hides stores and food above it; nothing is cut off.

---

## Step 10 — Can serve you (unique to Klows)

The idea: show only vendors who can really make your order at the time you want it, counting their sales outside Klows too.

```text
Read CLAUDE.md. Step 10: "Can serve you". Use each vendor's own time zone as CLAUDE.md says, never a
hardcoded zone (all seeded vendors are Asia/Manila).
- The customer picks when they want the food: "ASAP" (default) or a time today in 15-minute steps.
  Show the choice in the Home and Browse header and at checkout.
- For each vendor, earliest ready time = now + prep_minutes (+15 minutes for delivery).
  A vendor can serve the chosen time only if: the store is open, the time is inside its hours,
  the time is not earlier than its earliest ready time, and today's orders are below daily_capacity.
- Show "Ready by 6:45 PM" on vendor cards and the storefront. Add a "Can serve my time" filter,
  on by default. Vendors that cannot serve go in a separate "Can't serve at that time" list with
  the reason: closed, full today, too soon for their prep time, or outside hours.
- Orders save the requested time. place_order() checks it in the database, with new error codes
  for "too soon" and "outside hours at that time", and each gets a clear message.
- Vendor dashboard: a "Sold outside Klows" +/- counter for walk-in and Messenger sales today.
  These count toward today's daily capacity and reset each day.
- Migration plus tests with throwaway data only. Check at 360 px. Commit before and after, push.
Show me the plan first.
```

**Done when:** picking a time too soon for a vendor's prep time moves it to "Can't serve" with the reason; tapping "Sold outside Klows" until the limit marks the vendor full on the customer phone.

---

## Step 10b — Product options

Customers choose a size, sugar level, or add-ons, like on Grab and Foodpanda. Do it right after Step 10, because both change place_order(), and before Step 11, so the seeded past orders include options. About 1.5 to 2 days.

```text
Read CLAUDE.md. Step 10b: product options (like size, sugar level, add-ons). First add
"Step 10b Product options" to the roadmap in CLAUDE.md and docs/prompts.md.

- Tables: option_groups (product_id, name, kind 'one' or 'many', required, max_choices for 'many',
  sort_order) and options (group_id, name, extra_price >= 0, is_available, sort_order).
  RLS: anyone signed in can read; only the product's vendor can change them.
- order_items saves the chosen options as a copy (group name, option name, extra price), like name
  and price already are. Item price = base price + chosen extras.
- place_order() checks options in the database: each option belongs to that product and is
  available; every required group has a choice; 'one' groups have exactly one; 'many' groups stay
  within max_choices. It works out every price itself and never trusts prices from the browser.
  New error codes with clear messages (for example "Choose a size for Iced Coffee").
- Product page: radio buttons for 'one' groups, checkboxes for 'many' groups, "Required" labels,
  extra prices, and a live total. "Add to cart" stays disabled until required groups are chosen.
- Cart: the same product with different options is a separate line, with the options under the
  name. Old carts saved in the browser without options must still work.
- Vendor: in the product editor, add, edit, reorder, and remove option groups and options, and mark
  an option unavailable. Order details show each item's options clearly.
- The Step 9 budget filter and "Lowest price" sort use the base price.
- Seed: options on a few drinks (size, sugar level) and rice meals (extra rice, extra egg).
- Tests with throwaway data only: missing required choice, an option from another product, too many
  choices, and the right total. Check at 360 px. Commit before and after, push.
Show me the plan first.
```

**Done when:** an iced coffee with Large and an extra shot shows the right price in the cart and on the order; the vendor phone shows those options on the order; ordering without a required choice is blocked with a clear message.

If time runs out: skip options and add only a "Note for this item" box (for example "less sugar"); it takes about an hour.

---

## Step 11 — Ratings and reviews

```text
Read CLAUDE.md. Step 11: ratings and reviews.
- reviews table: order_id (unique), customer_id, vendor_id, rating 1-5, comment (max 500),
  vendor_reply, created_at. RLS: only the order's customer can create one, only when the order is
  completed, once per order; only that vendor can add one reply; any signed-in user can read.
- Customer: a "Rate your order" card on a completed order and in the Orders list.
- Storefront: average stars and count (for example "4.6 (23)"), a 5-to-1 star breakdown, and
  reviews newest first with vendor replies. Stores with fewer than 3 reviews show "New".
- Vendor: a Reviews section with a Reply button.
- Browse: stars on vendor cards; add "Top rated" sort and a "4 stars and up" filter to the
  Step 9 filter sheet.
- Seed: add past completed demo orders from the demo customers over the last 30 days, with sample
  reviews on some of them, so ratings are not empty. (Step 12 will reuse these orders.)
- Tests with throwaway data only. Commit before and after, push. Show me the plan first.
```

**Done when:** after a completed order, the customer leaves 5 stars and a comment, the vendor replies, and both show on the storefront.

---

## Step 12 — Recommendations and vendor analytics

```text
Read CLAUDE.md. Step 12: recommendations and analytics, using plain SQL counts and averages, no AI.
- Database functions: best_sellers (most ordered items from completed orders in the last 30 days,
  within the customer's radius), most_loved (highest average rating, at least 3 reviews),
  order_again (items from the customer's own past orders), popular_near_you.
- Home: sections for Best sellers, Most loved, Order again (only if the customer has past orders),
  and Popular near you. A "Best seller" badge on each store's top 3 items.
- Add "Most popular" to the sort options in the filter sheet.
- Vendor "Insights" screen: sales today, last 7 days, and last 30 days; orders per day as simple
  bars (ask before adding a chart library); top 5 items; busiest hours; repeat customers.
- Use the past demo orders from Step 11's seed so lists and charts are not empty.
- Tests with throwaway data only. Commit before and after, push. Show me the plan first.
```

**Done when:** Home shows the four sections with real numbers, and the vendor Insights screen matches the orders in the database.

---

## Step 13 — Vendor onboarding and account editing

```text
Read CLAUDE.md. Step 13: let new vendors set up a store, and let everyone edit their account.
- A vendor with no store sees "Set up your store" instead of "No store yet": name, type, description,
  contact phone, pickup address, pickup and delivery options, delivery fee, minimum order, prep time,
  daily capacity, opening hours, and the store location picked by tapping a map (with "Use my GPS").
  A database function creates the store for the signed-in vendor only, then opens the dashboard.
- Store tab: change the map location with the same picker.
- Account page for both roles: edit name, phone, and address; change password.
- Tests with throwaway data only. Commit before and after, push. Show me the plan first.
```

**Done when:** a brand-new vendor signs up on a phone, sets up a store with a map pin, and that store appears for a nearby customer.

---

## Step 14 — Order chat

Chat lives inside an order, so it covers special requests ("less spicy", "I'm at the gate") without becoming a full messaging app.

```text
Read CLAUDE.md. Step 14: order chat between the customer and the vendor of one order.
- messages table: order_id, sender_id, body (1 to 1000 characters), created_at, read_at.
  RLS: only that order's customer and vendor can read and send. Sending is allowed until 24 hours
  after the order is completed, declined, or cancelled; after that the chat is read-only.
- A Chat button on the order page for both sides opens the chat screen. New messages arrive through
  Realtime, with a 10-second refresh and a refresh when the page is visible again as a backup.
- Unread badge on the order card and on the Orders tab, for both customer and vendor.
- Vendor quick replies: "On the way", "Ready for pickup", "Sorry, this item is sold out".
- Text only: no images, no chat outside an order. No empty messages; at most about 1 message
  per second.
- Tests with throwaway users only (including that a third user cannot read the chat).
  Commit before and after, push. Show me the plan first.
```

**Done when:** on two phones, a message from the customer appears on the vendor phone within a few seconds with an unread badge, and the reply comes back the same way.

---

## Step 15 — Notifications

In-app notifications work on every phone while Klows is open, even in a background tab. The new-order sound matters most: a vendor's phone sits on the counter while they cook, and a silent new order is a missed order.

```text
Read CLAUDE.md. Step 15: in-app notifications for customers and vendors. No push yet.
- notifications table: user_id, kind (new_order, order_status, message, review, review_reply),
  title, body, link (the page to open), created_at, read_at. RLS: a user can read and mark read
  only their own rows. Nobody inserts from the browser.
- Create notifications in the database with triggers, not in the UI:
  new order → the vendor; every status change → the customer; a customer cancel → the vendor;
  new chat message → the other person; new review → the vendor; vendor reply → the customer.
  Never notify someone about their own action.
- Realtime on notifications, plus the 10-second refresh and a refresh when the page is visible
  again, as a backup.
- Bell icon in the header for both roles, with an unread count. Notifications screen: newest first,
  unread highlighted, tap opens the link and marks it read, "Mark all as read", and an empty state.
- While the app is open: a toast for each new notification, and "(N) Klows" in the tab title.
- Vendors: a short sound and vibration for a new order, with a "New order sound" switch on the
  Store tab. Browsers only allow sound after the first tap, so if sound is blocked, show a
  "Tap to turn on sound" bar.
- Tests with throwaway users only (including that a user cannot read another user's
  notifications). Check at 360 px. Commit before and after, push. Show me the plan first.
```

**Done when:** on two phones, the customer places an order and the vendor phone beeps and shows the bell count within a few seconds; the vendor taps Accept and the customer gets a toast; tapping a notification opens that order.

**Demo tip:** after logging in on the vendor phone, tap the screen once so the browser allows the sound.

---

## Optional: Step 15b — Push notifications

Do this last, after Step 16, and only if you have time. Push alerts arrive even when Klows is closed. Android Chrome supports them. On iPhone they work only after the user taps Share → Add to Home Screen and opens Klows from there (iOS 16.4 or later). For the demo, use an Android phone as the vendor.

```text
Read CLAUDE.md. Step 15b: web push notifications, so alerts arrive when Klows is closed.
Ask before adding the web-push package.
- Make Klows installable: web app manifest, icons, and a small service worker that only handles
  push and notification clicks (no offline caching).
- VAPID keys as env vars: NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (server only),
  VAPID_SUBJECT. Add them to .env.example without values.
- push_subscriptions table (user_id, endpoint unique, keys, created_at) with RLS: a user manages
  only their own.
- A "Turn on notifications" button on the Account and Store pages. Never ask on page load.
  Explain that iPhone needs Add to Home Screen first.
- Sending: a Supabase database webhook on new notifications rows calls a Next.js route /api/push
  with a shared secret (PUSH_WEBHOOK_SECRET). The route runs on the server only, sends to that
  user's subscriptions, and deletes subscriptions that are gone (404 or 410).
- Tapping a push opens the notification's link.
- Commit before and after, push. Show me the plan first.
```

By hand: add the new env vars in Vercel, and create the database webhook in Supabase (the plan will say how).

**Done when:** on an Android phone with Klows closed, a new order shows as a phone notification, and tapping it opens the order.

---

## Step 16 — Food photos, test cases, user guide

For photos, the best choice is your own (cook and shoot a few dishes) or free-licence photos with their credit kept. Put them in `seed/photos/` first.

```text
Read CLAUDE.md. Step 16: polish and documents.
- Photos: upload the images in seed/photos/ to the product-photos bucket in the seed script and link
  them to the matching seeded products. Keep the emoji tile as the fallback. Keep a credits file for
  any photo that is not ours.
- docs/test-cases.md: a test case for every feature (customer, vendor, filters, can serve you,
  reviews, recommendations, onboarding, chat, notifications), each with steps, expected result,
  pass or fail, and the date, run on Chrome on Android and on a desktop.
- docs/user-guide.md: short guides for customers and vendors, with screenshots.
- Update docs/demo-checklist.md with the new features.
- Commit before and after, push. Show me the plan first.
```

**Done when:** seeded products show real photos, and every test case has a pass or fail result with a date.
