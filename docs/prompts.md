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

# Milestone 2 roadmap

- **Step 9 — Browse filters, budget, and radius:** filter sheet (sort, 1–10 km distance, budget per item, open now, delivery) shared by list and map, with a radius circle on the map.
- **Step 10 — Can serve you:** the customer picks ASAP or a time today; vendors show "Ready by …" and those that can't serve are listed with the reason; vendors count "Sold outside Klows" sales toward capacity.
- **Step 11 — Ratings and reviews:** customers rate completed orders (one per order), vendors reply once, stars and breakdown on the storefront, "Top rated" sort; seeded past orders and reviews.
- **Step 12 — Recommendations and vendor analytics:** Best sellers, Most loved, Order again and Popular near you on Home (plain SQL, no AI), "Most popular" sort, and a vendor Insights screen.
- **Step 13 — Vendor onboarding and account:** "Set up your store" with a map pin picker for new vendors, map pin editing in the Store tab, and account editing plus password change for both roles.
- **Step 14 — Order chat:** text-only chat inside an order between its customer and vendor, live with unread badges, read-only 24 hours after the order ends.
- **Step 15 — Notifications:** in-app notifications made by database triggers, with a bell, toasts, and a new-order sound for vendors (optional Step 15b: web push, done after Step 16).
- **Step 16 — Photos, test cases, user guide:** real product photos in the seed, `docs/test-cases.md`, `docs/user-guide.md`, and an updated demo checklist.
