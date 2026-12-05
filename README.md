# Klows

Klows is a web app for ordering food from local home cooks, home bakers and snack and
street-food sellers. Customers find vendors near them on a map or a list, order for pickup
or seller delivery (cash only), and follow the order live. Vendors manage their store,
menu, opening hours, a daily order limit and their incoming orders.

The first demo region is Imus, Cavite, Philippines, but nothing in the app is tied to one
city or country. All stores in the demo data are made up.

## Features

- **Customers**: nearby stores on a map or list, filters (distance, budget, open now,
  delivers to you, rating), "Can serve you" by a chosen time, product options (size,
  add-ons), a cart with food from several stores (one order per store), live order
  tracking, order chat, notifications, reviews, favorites.
- **Vendors**: store setup with a map pin, menu and photos, opening hours, a daily order
  limit, accepting and updating orders, replies to reviews, sales insights.
- **Admin**: reports from users, hiding reviews, suspending stores or accounts (every
  action logged).
- **Privacy**: a Privacy Notice, consent at sign-up and "Delete my account" (Data Privacy
  Act of 2012, RA 10173).

## Built with

Next.js (App Router, TypeScript), Tailwind CSS, Supabase (Postgres with PostGIS, Auth,
Realtime, Storage), Leaflet with OpenStreetMap. The business rules (orders, statuses,
capacity, delivery area) are enforced in the database with Row Level Security and SQL
functions; the screens only show them.

## Run it

1. Create a Supabase project and install Node.js 22 or newer.
2. Copy `.env.example` to `.env.local` and fill in your Supabase URL and keys and a demo
   password (`SEED_PASSWORD`).
3. `npm install`
4. `npx supabase link`, then `npx supabase db push --remote` (creates the tables and
   functions from `supabase/migrations/`).
5. `npm run seed` (demo stores, products, past orders and accounts; prints the logins).
6. `npm run dev` and open http://localhost:3000
7. Optional, phone notifications when Klows is closed: see "Push notifications (Step 15b)" in
   `CLAUDE.md` (VAPID keys, a webhook secret and two Supabase Vault secrets).

## Tests

Each `npm run test:*` script (see `package.json` and `scripts/`) runs unit tests and then
real checks against the database, using only its own throwaway users and stores, which it
deletes afterwards. `npm run build` and `npm run lint` must pass too.

## Documents

- [User guide](docs/user-guide.md) for customers, vendors and the admin
- [Test cases](docs/test-cases.md) with results
- [`CLAUDE.md`](CLAUDE.md): the full technical brief (rules, data model, decisions)
- Photo credits: `seed/photos/CREDITS.md`, also shown in the app at `/credits`
