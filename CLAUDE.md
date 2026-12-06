# Klows — project brief for Claude Code

Klows is a web-based multi-vendor food ordering and vendor discovery app for local food
vendors (home cooks, home bakers, snack and street-food sellers). Customers find nearby vendors
on a map or list, order for pickup or seller delivery, and track the order. Vendors manage their
store, products, hours, availability, a daily order limit, and incoming orders.

Klows launches in **Imus, Cavite, Philippines** (the first demo region and the seed data), but it
must work in any city, region, or country. See "Geographic scope".

**Milestone 1** (a working two-phone demo: a customer on one phone and a vendor on another phone
log in, order, and see each other's status updates, using seeded data) is done (Steps 1–8).
The work now is **Milestone 2** — see "Milestone 2 roadmap". Keep it simple, clean, and working.
Clean UI like a normal food ordering app; nothing fancy.

## Stack

- Next.js (latest, App Router, TypeScript, `src/` folder), Tailwind CSS
- Supabase: Postgres with PostGIS, Auth (email + password), Realtime, Storage
- `@supabase/supabase-js` and `@supabase/ssr` (browser client, server client, session refresh in `proxy.ts`)
- Leaflet + OpenStreetMap tiles for maps (load Leaflet only in the browser)
- Hosting: Vercel (auto-deploys from GitHub). Database: one Supabase project (Singapore region)
- Ask before adding any other dependency.

## Commands

- `npm run dev` — local dev server
- `npm run build` — must pass before every commit
- `npm run lint`
- `npm run seed` — runs `scripts/seed.ts`; resets and reloads demo data (safe to run again)
- `npx supabase migration new <name>` then `npx supabase db push --remote` — database changes
- `npm run test:db` — runs `scripts/test-db.ts` against the linked project (throwaway
  `@klows-dbtest.test` users, cleaned up after). Run it after every database change.
- `npm run test:auth` — runs `scripts/test-auth.ts`: unit tests for the role/redirect rules, then
  real login/sign-up/logout/redirect checks against a running app (`npm run dev` first; set
  `AUTH_TEST_URL` if not `http://localhost:3000`). Throwaway `@klows-authtest.test` users.
  Run it after any auth or routing change.
- `npm run test:orders` — runs `scripts/test-orders.ts`: unit tests for the cart and order texts,
  then real orders against the linked project using ONLY its own throwaway store and users
  (`@klows-ordertest.test`, never the seeded demo stores), deleted afterwards even on failure.
  Run it after any cart, checkout or order change.
- `npm run test:vendor` — runs `scripts/test-vendor.ts`: unit tests for the vendor order rules and
  the product/store/hours/photo checks, then the vendor flows against the linked project (live
  new-order event, Accept → customer sees Accepted, every status step, decline/cancel reasons,
  hidden customer details, products, photo uploads, open switch, capacity, `set_my_hours`) using
  ONLY its own throwaway stores and users (`@klows-vendortest.test`), deleted afterwards (photos
  too) even on failure. Takes a few minutes. Run it after any vendor screen or order change.
  Its stores use a time zone where it is mid-day (so "today" can't change mid-run); every
  write's result is checked; requests that got no answer are listed at the end. Test rule:
  supabase-js returns a dropped request as `{ error }` (it doesn't throw), so never ignore
  a result.
- `npm run test:browse` — runs `scripts/test-browse.ts`: unit tests for the Browse filter rules
  (`src/lib/browse-filters.ts`), then `nearby_vendors` at 1/3/5/10/20 km and the budget rules on
  throwaway stores placed in the ocean far from the demo stores (`@klows-browsetest.test`),
  deleted afterwards even on failure. Run it after any Browse, search or filter change.
- `npm run test:serve` — runs `scripts/test-serve.ts`: unit tests for the "Can serve you" rules
  (`src/lib/serve-time.ts`, with fixed clocks and several time zones), then `place_order()` with
  a requested time, the new error codes and "Sold outside Klows" on a throwaway store whose time
  zone is picked so its local time is mid-day (`@klows-servetest.test`), deleted afterwards even
  on failure. Step 21: also the pre-order rules (unit, fixed clocks: prep from opening, ASAP
  refused, tomorrow refused, breaks, a night store across midnight, texts, statuses) and, on
  its own stores, `place_order()` before opening (OUTSIDE_HOURS for ASAP, READY_TOO_SOON at
  opening, `preorder` saved and shown to both sides, the "Pre-order · For …" notification,
  `opens_at` in all three store lists, switched off, full) and a 6 PM – 2 AM night store in
  its own zone (7 PM today placed, 1 AM refused, the daily limit on its own day). Run it
  after any change to ready times, the time picker, capacity, pre-orders or place_order.
- `npm run test:options` — runs `scripts/test-options.ts`: unit tests for the option rules
  (`src/lib/product-options.ts`), cart lines with options, old saved carts and the editor checks,
  then option RLS, `set_product_options()` and `place_order()` with options (missing required
  choice, an option from another product, too many choices, unavailable options, the right total,
  items with no `options` key) on its own throwaway stores (`@klows-optiontest.test`), deleted
  afterwards even on failure. Run it after any change to options, the cart or place_order.
- `npm run test:reviews` — runs `scripts/test-reviews.ts`: unit tests for the review rules
  (`src/lib/reviews.ts`) and a scan for `select('*')` / `returning *` on reviews, then
  `submit_review()`, `reply_to_review()`, the reviews RLS, column grants and triggers (who may
  review/reply, once each, forged ids refused, `customer_id` unreadable while the app's own
  lookups still work, "Juan D." names) and `rating_avg`/`rating_count` in `get_vendor()` /
  `nearby_vendors()`, on its own throwaway stores (`@klows-reviewtest.test`), deleted afterwards
  even on failure. Run it after any change to reviews, ratings or those two functions.
- `npm run test:insights` — runs `scripts/test-insights.ts`: unit tests for the Home list rules
  (`src/lib/recommendations.ts`) and the Insights helpers (`src/lib/insights.ts`), then
  `best_sellers()`, `store_best_sellers()`, `popular_near_you()`, `order_again()` and
  `vendor_insights()` on known past orders (only completed orders of the last 30 days count, the
  radius, the 2-order minimum, the public functions return ranks and no counts, own food only,
  every Insights number in a non-Manila time zone, own store only, logged-out refused) on its
  own throwaway stores (`@klows-insighttest.test`), deleted afterwards even on failure. Run it
  after any change to recommendations, Insights, or the orders those functions count.
- `npm run test:onboarding` — runs `scripts/test-onboarding.ts`: unit tests for the place
  helpers (`src/lib/place.ts`), `checkNewStore()` and the account checks (`src/lib/account.ts`),
  then `create_my_store()` (exact pin, hours, "Taking orders" off, one store per account,
  customers/logged-out refused, every bad input refused with no half-made store, forged
  `owner_id` ignored), `nearby_vendors()` leaving out a store with no products, moving the pin
  (own store only), profile editing (own row, role locked) and password change
  (`changePasswordWith`: wrong current refused, new works, old doesn't, the session stays
  logged in) on its own throwaway users and stores (`@klows-onboardtest.test`), deleted
  afterwards even on failure. Run it after any change to store setup, the Store tab's
  location, account editing or `nearby_vendors()`.
- `npm run test:chat` — runs `scripts/test-chat.ts`: unit tests for the chat rules
  (`src/lib/chat.ts`), then `send_message()`, `mark_chat_read()`, `my_unread_messages()` and
  the messages RLS, grants and triggers (only the order's customer and the store's owner read
  and send; a third customer/vendor reads nothing, can't send and gets no Realtime event;
  forged `sender_id`, empty, 1001 characters and two messages within a second refused;
  `read_at` only on the other person's messages, set once; no edit, no delete;
  `orders.ended_at` set by `update_order_status()` for completed/declined/cancelled; open at
  23 h 59 min after it ended, closed at 24 h 1 min; changing another column of an ended order
  doesn't reopen it) on its own throwaway stores (`@klows-chattest.test`), deleted afterwards
  even on failure. Run it after any change to chat, `ended_at` or `update_order_status()`.
- `npm run test:notifications` — runs `scripts/test-notifications.ts`: unit tests for the
  notification rules (`src/lib/notifications.ts`: toasts, the grouped chat row's toast per
  message, none inside that chat, read on its page, "(N)" tab title, safe links), then the
  triggers (new order -> vendor with "ASAP"/"For 3:00 PM", every status change -> customer,
  customer cancel -> vendor, chat -> the other person, review -> vendor, reply -> customer;
  never your own action), chat grouping (one unread row per user per order: count, latest
  text, moves to the top, a new row once read; Realtime INSERT then UPDATEs), RLS, grants and
  the trigger (own rows only, no insert, no delete, only `read_at`, set once),
  `mark_notifications_read()`, no notifications from secret-key scripts, and no Realtime
  event for a third user, on its own throwaway stores (`@klows-notiftest.test`), deleted
  afterwards even on failure. Run it after any change to notifications or to the orders,
  messages or reviews that trigger them.
- `npm run test:delivery` — runs `scripts/test-delivery.ts`: unit tests for the delivery rules
  (`src/lib/delivery.ts`), the favorites helpers (`src/lib/favorites.ts`), "Doesn't deliver to
  you" in `canServe()`, the "Delivers to you" filter and the store form's radius, then the
  favorites RLS and grants (own rows only, forged `customer_id`, vendors and logged-out users
  read nothing, no favorite counts in any function), `my_favorites()`, `delivers_here`,
  `delivery_check()`, `place_order()` with the delivery spot (LOCATION_REQUIRED for no spot
  or the default location, OUTSIDE_DELIVERY_AREA, pickup needs none), the hidden
  `delivery_location` (the vendor sees it only after accepting), changing the radius (owner
  only, 1–10), `create_my_store()` with a radius, the store's public point (100–200 m from
  the pin; distance, radius, `delivery_check()` and `place_order()` use it; nobody reads or
  writes it; a new one when the pin moves) and `is_demo` (a user's own insert can't set it),
  on its own throwaway stores
  (`@klows-deliverytest.test`), deleted afterwards even on failure. Run it after any change to
  favorites, the delivery area, checkout's delivery spot or `place_order()`.
- `npm run test:admin` — runs `scripts/test-admin.ts`: unit tests for the report rules
  (`src/lib/reports.ts`) and a scan for `select('*')` on reports/admin_actions, then: nobody
  can make themselves admin (sign-up metadata, profile update) or write `suspended_at` /
  `hidden_at`; customers, vendors and logged-out users get nothing from every admin function;
  `submit_report()` and the reports RLS (only what you can see, own reports only, forged
  reporter refused, `admin_note` unreadable, one open report per target); every admin action
  logged; a hidden review (writer and admin only, out of every rating, no reply); a suspended
  store (out of every list, `place_order()` STORE_SUSPENDED, orders already placed still
  handled); a suspended account (no orders, messages, reviews, replies, reports; a vendor's
  store unlisted, computed from the owner); unsuspending; dismissing. Own throwaway stores
  (`@klows-admintest.test`), deleted afterwards (with the test admin's log) even on failure.
  Run it after any change to reports, the admin area, suspensions, hidden reviews, or the
  functions they touch.
- `npm run test:privacy` — runs `scripts/test-privacy.ts`: unit tests for `src/lib/privacy.ts`
  (consent version, checkbox value, which phone storage keys are cleared, messages), then
  consent at sign-up (saved with the version, none without or for a made-up version, not
  writable by users, `accept_privacy_notice()`), `delete_account()` (refused for every
  browser caller; wrong password and ACTIVE_ORDERS for both roles change nothing), the
  "Done when" flow (a signed-up customer completes real orders, reviews, chats, favorites,
  deletes the account through `deleteAccountWith()`; the vendor still sees the orders from
  "Deleted user" with no phone/address/spot/note; stars kept, comment gone; "Message
  removed"; names gone from the vendor's notifications; login gone; the leftover token
  can't order, message, report or edit; no notifications to it), a vendor deleting (store off
  every list, place_order refused, food/hours/favorites/photos gone, pin/phone/pickup address
  cleared, name kept on the customer's order, replies and messages removed), admins can't be
  deleted, a second run is harmless, and a script deleting a normal login still removes
  everything. Own throwaway users and stores (`@klows-privacytest.test`), deleted afterwards
  (the "Deleted user" profiles and photos too) even on failure. Run it after any change to
  consent, account deletion, `delete_account()` or the tables it touches.
- `npm run test:push` — runs `scripts/test-push.ts`: unit tests for `src/lib/push.ts` (push
  service addresses only, keys, the card's states, iPhone detection, tags, payload, 404/410),
  the webhook checks in `src/lib/push-server.ts`, the service worker `public/sw.js` in a
  sandbox (alert with a safe link, none while Klows is in front except Safari, a tap opens
  or moves to the page, never another site) and the proxy matcher; then
  `save_push_subscription()` (own rows, bad addresses/keys, logged out/suspended/deleted
  refused, an endpoint moves to the account that saves it, 10 per account), the RLS and
  grants, a deleted account's rows removed, `sendPushFor()` with a fake sender (404/410
  removed, others kept, read/unknown not sent); then `/api/push` on a running app
  (`PUSH_TEST_URL`, default `http://localhost:3000`: secret, body, sent/skipped, `/sw.js`,
  the manifest and icons served without login); then, ONLY when the Vault secrets are set,
  the trigger really calling the deployed route (new row, grouped update, not mark-read, no
  phones = no call), read with a read-only `supabase db query` on `net._http_response`
  (otherwise SKIP). Own throwaway users (`@klows-pushtest.test`), deleted afterwards. Run it
  after any change to push, notifications, logout or `proxy.ts`.
- `npm run test:safety` — runs `scripts/test-safety.ts` (Step 20): unit tests for the new
  `place_order()` messages and `src/lib/blocks.ts` (and that `MAX_PENDING_ORDERS` matches the
  migration), then the 2-pending-orders limit (TOO_MANY_PENDING at any store, nothing saved,
  a problem with the order itself reported first, cancelling/accepting/preparing frees a slot,
  two checkouts at two stores at the same moment: only one passes, 3 rounds) and store
  blocks (`block_customer()` owner only, forged/other store/customer/logged-out refused,
  ALREADY_BLOCKED, suspended vendor, CUSTOMER_DELETED; `order_customer_block()`,
  `my_blocked_customers()`; the table's RLS and grants: owner reads without `customer_id`,
  nobody writes directly; BLOCKED_BY_STORE at that store only, before TOO_MANY_PENDING;
  orders already placed still accepted and chatted; unblocking; `delete_account()` removes
  the blocks as customer and as vendor) on its own throwaway stores in the ocean
  (`@klows-safetytest.test`), deleted afterwards even on failure. Run it after any change to
  blocks, the pending limit or `place_order()`.
- **Test logins (Step 20)**: every suite logs its throwaway users in through
  `scripts/test-session.ts` (`testSignIn`): the real password on a SECRET-key client (Supabase
  Auth asks no CAPTCHA token of the service role), then the session is handed to a normal
  publishable-key client, so RLS applies as before. So the suites work with CAPTCHA on. Never
  use the public `signUp()` in a test (CAPTCHA, and it would email a `.test` address): make
  users with `admin.auth.admin.createUser({ email_confirm: true, user_metadata })` (the
  sign-up trigger still runs). `captchaIsOn()` / `emailConfirmIsOn()` read the live settings.
  `test:auth` says which are on; with CAPTCHA on it logs in by writing the app's login cookie
  (`@supabase/ssr`) and SKIPs the checks only the login form can show, and adds "refused
  without a token" checks; the confirmation link is tested with `admin.generateLink()` links
  (no email sent).

## Environment variables

- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — safe for the browser
- `SUPABASE_SECRET_KEY` — bypasses all Row Level Security. Use ONLY in `scripts/` and server-only
  code. Never import it into client components, never prefix it with `NEXT_PUBLIC_`.
  Step 18: the app server needs it too (Vercel, "Secret" type) for "Delete my account":
  `src/lib/supabase/admin.ts` (`import "server-only"`), used only by
  `src/lib/account-delete-action.ts`, the login action's "finish a half-done deletion",
  (Step 15b) `src/app/api/push/route.ts` and (Step 20) `createPasswordCheckClient()`: the
  current-password check of "Change password" and "Delete my account" (Supabase Auth's
  CAPTCHA doesn't apply to the service role; the person is already logged in).
- Step 20: `NEXT_PUBLIC_TURNSTILE_SITE_KEY` — the Cloudflare Turnstile site key (public,
  Vercel "Config" type, Production), read only in `src/lib/config.ts`. Empty = no security
  check widget. The Turnstile SECRET key lives only in Supabase (Authentication → Attack
  Protection), never in Vercel or the repo. Setup steps: `docs/account-safety-setup.md`.
- `SEED_PASSWORD` — password for all demo accounts (seed script only)
- Step 15b (push): `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (browser), `VAPID_PRIVATE_KEY`,
  `VAPID_SUBJECT` (`mailto:klowsapp@gmail.com`) and `PUSH_WEBHOOK_SECRET` (server only,
  Vercel "Secret" type except the public key). Make the keys once with
  `npx web-push generate-vapid-keys`; changing them breaks every saved subscription (each
  phone must turn notifications on again). `PUSH_WEBHOOK_SECRET` must equal the Vault secret
  `klows_push_secret`.
- `NEXT_PUBLIC_DEFAULT_LAT`, `NEXT_PUBLIC_DEFAULT_LNG`, `NEXT_PUBLIC_DEFAULT_LOCATION_LABEL` —
  optional default customer location. When empty, the app uses the Imus demo location
  (see "Location and privacy"). Read them in one config module only.
- Real values live in `.env.local` (git-ignored). `.env.example` lists the names with no values.
  If `.gitignore` ignores `.env*`, add `!.env.example` so the example is committed.

## Roles

- `customer`, `vendor` and (Step 17) `admin`, stored in `profiles.role`. `admin` is set only
  by the seed script or SQL: sign-up accepts exactly `customer` or `vendor`
  (`parseSignupRole`), the sign-up trigger makes anything else a customer, and users have no
  update grant on `role`. One seeded admin: `admin@klows.test`.
- After login: customers go to `/home`, vendors go to `/vendor`, admins go to `/admin`.
- `proxy.ts` protects routes: `/vendor/*` for vendors only; `/admin/*` for admins only;
  customer pages for customers only. Public pages: `/`, `/login`, `/signup`, (Step 20)
  `/check-email` (logged-in users are sent to their home). Step 20: `/confirm-email` (the
  email confirmation link) is open to everyone, like `/privacy`. A suspended account (Step 17, `profiles.suspended_at`) is sent to
  `/suspended` ("Your account is suspended", Log out) from every page, and `requireRole()`
  sends it there too. Step 18: `/privacy` (the Privacy Notice) is open to everyone, logged
  in or not, suspended or not; Step 19: so is `/credits` (Photo credits, `CREDITS_PATH`); Step 15b:
  `proxy.ts` skips `/sw.js`, `/manifest.webmanifest` and `/api/push` entirely. An account whose `profiles.privacy_version` isn't the
  current `PRIVACY_VERSION` (`src/lib/privacy.ts`) is sent to `/consent` ("Review and
  accept the Privacy Notice", tick + "Accept and continue", Log out) from every other page
  (suspension wins), by `proxy.ts`, `requireRole()` and the login action.
  Rules live in `src/lib/auth/roles.ts`.
- The role always comes from `profiles.role` (`fetchAccount` / `getViewer` in `src/lib/auth/viewer.ts`,
  which also read `suspended_at` and, Step 18, `deleted_at` and `privacy_version`; a deleted
  profile is "unknown", so it gets no page), never from `user_metadata` (users can edit that). Accept
  exactly `customer`, `vendor` or `admin` (`parseRole`).
- Fail closed: a logged-in user with no profile, an invalid role, or a failed role lookup is sent
  to `/login?error=account` (public, so no redirect loop) and gets no protected page.
- `proxy.ts` is navigation only. Every protected Server Component and Server Action calls
  `requireRole('customer' | 'vendor' | 'admin')` first; RLS stays the data security boundary.
  (`requireRole` is wrapped in React `cache()`, so a layout and its page share one lookup.)
- Customer screens live in `src/app/(customer)/`: `/home`, `/browse`
  (`?q=&cat=&tab=food&view=map` + filters `sort=price|rating|popular&km=3&max=200&open=1&del=1&stars=4`),
  `/store/[id]` (storefront), `/product/[id]`, `/cart`, `/checkout`, `/orders`, `/orders/[id]`
  (tracking; `?placed=1` adds the confirmation), `/orders/[id]/chat` (Step 14), `/account`, `/notifications` (Step 15), `/favorites` (Step 16, from Account), `/account/delete` (Step 18). The storefront is
  `/store/...`, never `/vendor/...`, because `/vendor/*` is the vendor-only area.
- Vendor screens live in `src/app/vendor/` (as built, Step 7): `/vendor` (dashboard),
  `/vendor/orders` (`?f=new|active|done|closed`), `/vendor/orders/[id]`,
  `/vendor/orders/[id]/chat` (Step 14), `/vendor/products`,
  `/vendor/products/new`, `/vendor/products/[id]`, `/vendor/store`, `/vendor/reviews` (Step 11,
  reached from the Dashboard's Reviews card), `/vendor/insights` (Step 12, from the
  Dashboard's Insights card) and `/vendor/account` (Step 13, from the Store tab's "Your
  account" row) and `/vendor/notifications` (Step 15, from the bell) and
  `/vendor/account/delete` (Step 18); the 4 tabs stay. Step 20: "Block this customer" on
  the vendor's order page, "Blocked customers" (Unblock) on `/vendor/account`. All
  writes are Server Actions in `src/app/vendor/actions.ts` (each calls `requireRole('vendor')`,
  then runs with the vendor's session so RLS applies), except marking notifications read
  (Step 15, see "Notifications"). A vendor account with no store sees "Set up your store" (Step 13,
  `src/app/vendor/store-setup.tsx`, rendered by the vendor layout, no tab bar) on every
  `/vendor/*` URL; after it, `/vendor?welcome=1` shows the "Your store is ready" card.
- Admin screens live in `src/app/admin/` (Step 17; no tab bar, "Klows admin" header with Log
  out): `/admin` (`?f=open|done|log`: open reports oldest first, closed ones, the action
  log; refreshes every 15 s) and `/admin/reports/[id]` (the report, the target in full,
  the actions with a confirm sheet and a note, "What Klows did"). Writes are Server Actions in
  `src/app/admin/actions.ts` (`applyAdminChange`, `dismissReport`).

## Data model (Supabase, all tables have RLS ON)

- `profiles` (id = auth user id, role, full_name, phone, address; Step 18: privacy_consent_at,
  privacy_version, deleted_at). Step 18: the profile no longer cascades from `auth.users`; a
  trigger (`private.auth_user_deleted`) deletes it when its login is deleted UNLESS
  `deleted_at` is set (a "Deleted user" left for the other side's records), so every
  script's cleanup works as before. Tests that make "Deleted user" profiles delete them
  themselves (deleting a profile still cascades).
- `vendors` (owner_id, name, vendor_type, tagline, description, area, city, region, country_code,
  timezone, location geography point, pickup_address, contact_phone, offers_pickup,
  offers_delivery, delivery_fee, min_order, prep_minutes, is_open, daily_capacity,
  delivery_radius_km — Step 16: 1–10 km, default 3, how far the store delivers)
  - `area` = neighborhood or barangay label; `city`, `region` = free text; `country_code` =
    ISO 3166-1 alpha-2 (e.g. `PH`); `timezone` = IANA name (e.g. `Asia/Manila`), required.
- `operating_hours` (vendor_id, day_of_week 0=Sunday..6=Saturday, opens, closes) — a vendor can
  have more than one range per day
- `products` (vendor_id, name, description, price, category, emoji, photo_url, is_available, popular)
- `orders` (customer_id, vendor_id, fulfillment pickup|delivery, delivery_address, subtotal,
  delivery_fee, total, payment_method = 'cash', status, note, created_at, requested_at)
  - `requested_at` (Step 10) = when the customer wants it; null = ASAP.
  - `preorder` (Step 21) = placed while the store was outside its hours (a pre-order for
    later today). Set ONLY by `place_order()`; readable; returned by `vendor_orders()` /
    `customer_orders()`.
  - `delivery_location` (Step 16) = the delivery spot (geography point; null for pickup).
    Hidden (no column grant), like `delivery_address`; the vendor reads it through
    `vendor_orders()` only after accepting.
  - `ended_at` (Step 14) = when it became completed, declined or cancelled. Set ONLY by
    `update_order_status()` (backfilled from the history); null while active. The chat's
    24-hour limit uses it, never `updated_at` (other updates must not reopen a chat).
- `outside_sales` (vendor_id, sale_date = the vendor's local date, qty 0–999) (Step 10) —
  "Sold outside Klows". Owner can read; written only by `change_outside_sales()`.
- `favorites` (Step 16) (customer_id, vendor_id, created_at; one row per pair). Only that
  customer reads, adds (sends only `vendor_id`; `customer_id` = the caller) and removes their
  own rows; vendors and everyone else read nothing. No function returns a favorite count.
- `order_items` (order_id, product_id, name, price, qty, options) — name, price and options copied
  at order time. `price` = unit price (base + option extras); `options` (Step 10b) =
  `[{group, name, extra_price}]`, `[]` when none.
- `option_groups` (product_id, name, kind 'one'|'many', required, max_choices — only for 'many',
  sort_order) and `options` (group_id, name, extra_price ≥ 0, is_available, sort_order) (Step 10b).
  Any signed-in user reads them; only the product's vendor changes them (RLS). Deleting a product
  deletes its groups and options.
- `order_status_history` (order_id, status, reason, changed_by, created_at)
- `messages` (Step 14) (order_id, sender_id, body 1–1000 characters after trimming,
  created_at, read_at). Order chat. Readable when the order is (its customer and the store's
  owner). Users insert only `order_id`, `body`; a BEFORE trigger sets `sender_id` = the caller,
  `created_at`, `read_at` = null, trims the body and refuses a 2nd message from the same
  person in the same order within 1 second (TOO_FAST, with an advisory lock). Insert policy:
  `public.chat_open(status, ended_at)` (active, or ended < 24 hours ago). Users update only
  `read_at`, only on the other person's messages; a trigger keeps the first time set (never
  cleared, never a made-up time). No edit, no delete. In the Realtime publication.
- `notifications` (Step 15) (user_id, kind new_order|order_status|message|review|review_reply,
  title, body, link = an app path, order_id, message_count, created_at, read_at). Created ONLY
  by database triggers (`private.notify_order_status` on `order_status_history`,
  `private.notify_message` on `messages`, `private.notify_review` on `reviews`); never about
  your own action; nothing when there is no `auth.uid()` (scripts with the secret key, e.g. the
  seed's past orders). Users read only their own rows and update only `read_at` (trigger: set
  once, to now, never cleared); no insert, no delete. Chat is grouped: at most one UNREAD
  `message` row per user per order (unique partial index); a new message updates it (count,
  title "Juan D.: 3 new messages", latest text shortened to 100 characters, `created_at` =
  now); once read, the next message makes a new row. No prices in the texts (money is only
  formatted by `formatPrice`). In the Realtime publication.
- `push_subscriptions` (Step 15b) (user_id, endpoint unique, p256dh, auth, created_at): one
  row per browser that turned phone notifications on. The endpoint must be a push service
  (CHECK: `googleapis.com`, `push.services.mozilla.com`, `push.apple.com`,
  `notify.windows.com`; `PUSH_HOSTS` in `src/lib/push.ts`), so our server never posts
  anywhere else. Users read and delete only their own rows; no insert or update grant: rows
  come only from `save_push_subscription(endpoint, p256dh, auth)` (security definer;
  NOT_ALLOWED for logged out/suspended/deleted, INVALID_SUBSCRIPTION), which moves an
  endpoint already saved by another account to the caller and keeps the newest 10 per
  account. A trigger removes an account's rows when `profiles.deleted_at` is set.
- `reviews` (Step 11) (order_id unique, customer_id, vendor_id, rating 1–5, comment ≤ 500 or null,
  reviewer_name, created_at, vendor_reply ≤ 500, replied_at). One per completed order, by that
  order's customer; the store's owner adds one reply. Both are final (no edit, no delete).
  Any signed-in user reads them. `customer_id` is hidden (column grants): **never
  `select('*')` on reviews** — use `REVIEW_COLUMNS` (`src/lib/reviews.ts`); the customer finds
  their own reviews by `order_id` (`loadOrderReviews`). Customers may insert only `order_id`,
  `rating`, `comment`; a BEFORE trigger sets `customer_id` = the caller, `vendor_id` from the
  order, `reviewer_name` ("Juan D.": first name + surname initial, surname particles like
  de/dela/van kept with the surname) and the times. Vendors may update only `vendor_reply`,
  once (trigger: ALREADY_REPLIED). Scripts with the secret key (no `auth.uid()`, e.g. the seed)
  may set every column; the name is still filled in.
- `reports` (Step 17) (reporter_id, target_type store|review|order|user, target_id text,
  reason Fake account|Spam|Abusive|Unsafe food|No-show|Other, note ≤ 500 — required for
  Other, status open|resolved|dismissed, admin_note, created_at, resolved_at, resolved_by).
  One OPEN report per reporter per target (unique partial index). Users send only the target,
  reason and note (a trigger sets the reporter = the caller and status open); insert policy
  `public.can_report()`: only what you can see — a listed store that isn't yours, a review
  that isn't hidden or yours, your own order (customer or the store's owner), a user you
  share an order with; an active customer/vendor account. Users read only their own reports
  and never `admin_note`/`resolved_by` (no column grant); no update, no delete. App way in:
  `submit_report(type, id, reason, note?)` → NOT_ALLOWED (admins), ACCOUNT_SUSPENDED,
  INVALID_TARGET, INVALID_REASON, NOTE_REQUIRED, NOTE_TOO_LONG, TARGET_NOT_FOUND,
  ALREADY_REPORTED; messages in `reportMessage()` (`src/lib/reports.ts`). Server Actions
  `submitReport` in `src/app/(customer)/actions.ts` and `src/app/vendor/actions.ts` (via
  `src/lib/reports-server.ts`). `ReportButton` (`src/components/reports/report-button.tsx`):
  storefront "Report this store", both order pages "Report a problem", each review on the
  vendor's screens "Report"; reasons per target (`REASONS_FOR`), then "Thanks, we'll look
  into it."
- `admin_actions` (Step 17) (admin_id, action hide_review|unhide_review|suspend_store|
  unsuspend_store|suspend_account|unsuspend_account|dismiss_report, target_type, target_id,
  report_id, note, created_at). Written ONLY by the admin functions; admins read it.
- Suspensions and hidden reviews (Step 17): `profiles.suspended_at`, `vendors.suspended_at`
  (hidden column; the owner reads `suspended` from `get_my_vendor()`), `reviews.hidden_at`.
  No user can write them. A store is LISTED (`private.store_listed()`) when it isn't
  suspended AND its owner's account isn't — computed from both, never copied, so the two
  suspensions stay independent.
- Admin functions (Step 17, security definer, each checks `public.is_admin()` inside:
  NOT_ADMIN; messages in `adminMessage()`): `admin_set_review_hidden(id, hidden, note?,
  report_id?)` (REVIEW_NOT_FOUND), `admin_set_store_suspended(id, suspended, …)`
  (STORE_NOT_FOUND), `admin_set_account_suspended(id, suspended, …)` (USER_NOT_FOUND,
  CANNOT_SUSPEND_ADMIN), `admin_dismiss_report(id, note)` (note required; REPORT_NOT_FOUND,
  REPORT_CLOSED). Each saves one `admin_actions` row; with a report id, it resolves that
  report, and hide/suspend also resolve the other open reports on the same target. Reading:
  `admin_reports('open'|'done')`, `admin_report(id)` (jsonb: the target in full, other open
  reports, the actions on it), `admin_log()`.
- Effects (Step 17, in the database): hidden reviews are read only by their writer (the order
  page shows "Hidden by Klows", so the rate card never comes back) and admins, count in no
  rating, and can't be replied to; `loadStoreReviews()` also filters them. Unlisted stores
  are left out of `nearby_vendors()`, `my_favorites()`, `get_vendor()` (storefront "This
  store isn't available"; cart/checkout "no longer available" + "Clear cart", or "Remove this
  store's food" when the cart has other stores),
  `best_sellers()`, `store_best_sellers()`, `popular_near_you()`; `place_order()` refuses
  them (STORE_SUSPENDED); orders already placed can still be handled; the vendor's
  Dashboard shows "Your store is suspended". A suspended account can't place orders
  (ACCOUNT_SUSPENDED), send messages, write reviews or replies (policies + the functions'
  ACCOUNT_SUSPENDED) or send reports.
- Storage bucket `product-photos`: public read; a vendor writes only to their own folder
  (`<auth user id>/<file>`). Max 5 MB; jpeg, png, webp.

### Database as built (Step 2)

- `orders.id` is a bigint starting at 1001 and is the order number shown to people.
- One store per vendor account (`vendors.owner_id` is unique). No overnight hours in the
  database (opens < closes). The hours editor (`HoursEditor`) still lets a vendor type one
  overnight row (5:00 PM – 6:00 AM, "Closes 6 AM on Tuesday"): `splitOvernight()` saves it as
  that day until 23:59 + the next day from 00:00 (closing at 00:00 = until 23:59), and
  `joinOvernight()` shows such pairs as one row again (`src/lib/vendor-store.ts`).
- Hidden columns (column grants): `vendors.deleted_at`, `orders.anonymized_at` (Step 18), `vendors.location`, `vendors.pickup_address`,
  `vendors.suspended_at`, `vendors.public_location`, `orders.delivery_address`, `reviews.customer_id`,
  `reports.admin_note`, `reports.resolved_by`. **Never `select('*')` on `vendors`,
  `orders`, `reviews` or `reports`** — list columns.
  Read the hidden data only through these functions (all require login):
  - `nearby_vendors(lat, lng, radius_m)` and `get_vendor(p_vendor_id)` — public store info with
    `open_now`, `full_today`, `approx_lat`/`approx_lng` (the public point rounded to ~100 m), and (Step 11)
    `rating_avg` (1 decimal, null with no reviews) and `rating_count`, and (Step 16)
    `delivery_radius_km`, and `is_demo`; `nearby_vendors()` also returns `delivers_here` (the store delivers
    and the given spot is inside its area; false when it doesn't deliver). Step 21: all three
    (with `my_favorites()`) return `opens_at` = the next opening later today
    (`private.store_opens_at()`: today's first range that opens after the local time now)
    while the store is switched on but outside its hours; else null
  - **The store's public point** (`vendors.public_location`, CvSU demo fix): the pin moved
    100–200 m in a random direction, picked by a trigger (`private.vendors_place_and_demo`)
    on insert and whenever `location` changes; nobody can read or write it. EVERYTHING a
    customer can ask about a store's place uses it, never the exact pin: the map spot, the
    distance, the radius of `nearby_vendors()` / `best_sellers()` / `popular_near_you()`,
    `delivers_here`, `delivery_check()` and `place_order()`'s delivery-area check. Reason:
    with exact radius or delivery checks, anyone could find the pin (a real house) by
    searching with many radii or spots. Vendors (`get_my_vendor()`, the delivery distance in
    `vendor_orders()`) and admins keep the exact pin. A delivery area is centred up to 200 m
    from the pin (small next to 1–10 km). Tests that check exact edges set `public_location`
    to the pin with the secret key (an update that doesn't change `location` keeps it).
  - `vendors.is_demo` (CvSU demo): a made-up seeded store; "Demo store" (`DemoTag`) on its
    card and storefront. Set only by the seed (secret key): the same trigger makes it false
    on every insert with a user's session, and users have no update grant on it.
  - `my_favorites(lat, lng)` (Step 16) — the caller's favorite stores at any distance, newest
    first, same columns as `nearby_vendors()`
  - `delivery_check(p_vendor_id, lat, lng)` (Step 16) — true/false, null for an unknown store
    (storefront and checkout; only the browser knows the location). These, and
    `place_order()`, use one rule: `private.delivers_to()`.
  - `get_my_vendor()` — the vendor's own store with exact `lat`/`lng`, `pickup_address`, `orders_today`
  - `vendor_orders(p_order_id?)` — `customer_phone`, `delivery_address` and (Step 16)
    `delivery_lat`/`delivery_lng`/`delivery_distance_m` (from the store, rounded to 100 m) are
    null until accepted
  - `customer_orders(p_order_id?)` — `pickup_address` is null until accepted
- `place_order(p_vendor_id, p_fulfillment, p_items [{product_id, qty}], p_delivery_address?, p_note?, p_ready_at?, p_delivery_lat?, p_delivery_lng?, p_delivery_source?)`
  returns the order id. Delivery (Step 16) needs the customer's spot with source `gps` or
  `pin` (never `default`: LOCATION_REQUIRED) inside the store's area (OUTSIDE_DELIVERY_AREA);
  the spot is saved in `orders.delivery_location`. Pickup ignores the spot. `p_ready_at` (Step 10) = the requested time, null = ASAP.
  Step 21 (pre-orders): outside its hours right now, ASAP gets OUTSIDE_HOURS, but a time
  later today inside its hours is accepted as a pre-order (`orders.preorder` = true); its
  earliest time = the next opening + prep (+15 min delivery), rounded up to 5 minutes
  (`private.earliest_ready_at()`), else READY_TOO_SOON. Each item may
  carry `options: [option ids]` (Step 10b); a missing or null `options` key = no options (so
  older browsers keep working). Lines are merged by product + set of options. Error codes in
  `error.message`: NOT_CUSTOMER, ACCOUNT_SUSPENDED (Step 17), VENDOR_NOT_FOUND,
  STORE_SUSPENDED (Step 17: the store or its owner is suspended), STORE_CLOSED, OUTSIDE_HOURS,
  INVALID_FULFILLMENT, PICKUP_NOT_OFFERED, DELIVERY_NOT_OFFERED, ADDRESS_REQUIRED,
  LOCATION_REQUIRED, OUTSIDE_DELIVERY_AREA,
  READY_OUTSIDE_HOURS (the time isn't today or isn't inside the hours; for ASAP: the store closes
  before the food would be ready), READY_TOO_SOON (earlier than now + prep time), EMPTY_CART,
  INVALID_ITEMS, INVALID_QTY (1–99), PRODUCT_NOT_FOUND, PRODUCT_UNAVAILABLE, OPTION_NOT_FOUND
  (not one of that product's options), OPTION_UNAVAILABLE (a chosen option is off, or a required
  group has no available option left), OPTION_REQUIRED, TOO_MANY_OPTIONS (more than 1 in 'one',
  more than max_choices in 'many'), BELOW_MIN_ORDER, FULLY_BOOKED, (Step 20) BLOCKED_BY_STORE
  (this store blocked the customer; checked right after STORE_SUSPENDED), TOO_MANY_PENDING
  (the customer already has 2 pending orders at any stores; checked LAST, after
  FULLY_BOOKED, under a per-customer advisory lock taken after the store lock, so two
  checkouts at two stores can't both pass). The option codes put
  `{"product", "group", "max"}` (JSON) in `error.details` (`parseOptionDetail()`), so the
  message can say "Choose a size for Iced Coffee".
- `set_product_options(p_product_id, p_groups)` (Step 10b) saves all of one product's groups and
  options in one transaction, `security invoker` (owner RLS applies). Rows sent with their id are
  updated (so option ids in carts stay valid), rows without an id are added, rows left out are
  deleted. Up to 6 groups, 1–12 options each. Error codes PRODUCT_NOT_FOUND, INVALID_OPTIONS.
- `change_outside_sales(p_delta)` (Step 10) adds ±n to today's "Sold outside Klows" count for the
  caller's store (the store's local day, never below 0, max 999) and returns the new count.
  Error codes STORE_NOT_FOUND, INVALID_DELTA. `get_my_vendor()` returns `orders_today` (Klows
  orders + outside sales) and `outside_today`; `vendor_orders()` / `customer_orders()` return
  `requested_at`.
- `submit_review(p_order_id, p_rating, p_comment?)` (Step 11) returns the review id; error codes
  ORDER_NOT_FOUND (also someone else's order), ORDER_NOT_COMPLETED, ALREADY_REVIEWED,
  INVALID_RATING, COMMENT_TOO_LONG. `reply_to_review(p_review_id, p_reply)`: REVIEW_NOT_FOUND
  (also another store's review), ALREADY_REPLIED, REPLY_REQUIRED, REPLY_TOO_LONG. Both are
  `security invoker` (RLS decides); messages in `reviewMessage()` (`src/lib/reviews.ts`). Server
  Actions: `submitReview` (`src/app/(customer)/orders/actions.ts`), `replyToReview`
  (`src/app/vendor/actions.ts`).
- `create_my_store(p_store jsonb, p_hours jsonb)` (Step 13) returns the new store id.
  `security invoker` (the existing "Vendor accounts create their own store" policy decides);
  `owner_id` is always the caller (one sent in is ignored); the store starts with `is_open`
  false; the hours go through `set_my_hours()` in the same transaction (bad hours leave no
  store). `p_store` = the Store tab's fields + `daily_capacity`, `lat`, `lng`, `timezone`,
  `country_code`. Error codes NOT_VENDOR, STORE_EXISTS, INVALID_STORE, INVALID_LOCATION,
  INVALID_TIMEZONE, INVALID_COUNTRY, HOURS_REQUIRED (no ranges), INVALID_HOURS,
  OVERLAPPING_HOURS; messages in `storeSetupMessage()` (`src/lib/vendor-store.ts`). Server
  Action `createStore`. The Store tab moves the pin / changes time zone and country with a
  direct update (`saveLocation`, owner RLS; an unknown zone fails the CHECK, code 23514).
- Order chat (Step 14), all `security invoker` (RLS decides): `send_message(p_order_id,
  p_body)` returns the message; error codes ORDER_NOT_FOUND (also someone else's order),
  EMPTY_MESSAGE, MESSAGE_TOO_LONG, CHAT_CLOSED, TOO_FAST; messages in `chatMessage()`
  (`src/lib/chat.ts`). `mark_chat_read(p_order_id)` marks the other person's messages read
  and returns how many. `my_unread_messages()` → `order_id, unread` (badges).
  `vendor_orders()` / `customer_orders()` also return `ended_at`. Server Actions
  `sendMessage` / `markChatRead` in both roles' `actions.ts`, via `src/lib/chat-server.ts`.
- `nearby_vendors()` (Step 13) leaves out stores with no products (any product row, available
  or not), so a brand-new empty store isn't on the customer map or lists. `get_vendor()`
  still returns it (a storefront link keeps working).
- `store_blocks` (Step 20) (vendor_id, customer_id, order_id = the order it was done from,
  created_at; one per store and customer). RLS on; the store's owner reads `id, vendor_id,
  order_id, created_at` (never `customer_id`: no column grant); customers read nothing; no
  user insert/update/delete. Written only by `block_customer(p_order_id)` (security
  definer; the store's owner of that order; the customer comes from the order; ORDER_NOT_FOUND
  also for someone else's order, ACCOUNT_SUSPENDED, CUSTOMER_DELETED, ALREADY_BLOCKED;
  returns the block id) and `unblock_customer(p_block_id)` (BLOCK_NOT_FOUND). Reading:
  `my_blocked_customers()` → `id, customer_name, order_id, created_at` (newest first),
  `order_customer_block(p_order_id)` → the block id or null. Messages in `blockMessage()`
  (`src/lib/blocks.ts`); calls in `src/lib/blocks-server.ts`; Server Actions
  `blockCustomer` / `unblockCustomer`. A block only stops NEW orders at that store
  (`place_order()`); orders already placed are handled as usual; the customer gets no
  notification. `delete_account()` deletes the person's blocks (as customer and as vendor).
- `update_order_status(p_order_id, p_new_status, p_reason?)` error codes: ORDER_NOT_FOUND (also
  for someone else's order), INVALID_TRANSITION, REASON_REQUIRED, INVALID_REASON.
- `mark_notifications_read(p_ids bigint[] default null)` (Step 15, security invoker) marks your
  own unread notifications read (the listed ids, or all when null) and returns how many.
- Realtime: subscribe to `orders`; RLS limits events to your own orders and hidden columns are
  not sent. Treat an event as "refetch", and wait for the channel's `system` message
  (`extension: postgres_changes`, `status: ok`) before relying on it.
- `set_my_hours(p_hours [{day_of_week, opens, closes}])` (Step 7) replaces the caller's store
  hours in one transaction. `security invoker`, so the owner RLS policies still apply. Up to 28
  ranges; error codes STORE_NOT_FOUND, INVALID_HOURS (bad shape/day/time, opens ≥ closes),
  OVERLAPPING_HOURS. The app also limits each day to 4 ranges (`src/lib/vendor-store.ts`).
- Vendors edit products, store details, `is_open` and `daily_capacity` directly through the
  tables (RLS + column grants). Product photos: the browser shrinks the photo (max 1200 px JPEG)
  and uploads it to `product-photos/<user id>/<uuid>.<ext>` on Save; the Server Action accepts
  only a URL inside the vendor's own folder (`ownPhotoPath`) and deletes replaced or removed photos.
- The sign-up trigger reads `role`, `full_name`, `phone`, `address` from user metadata
  (missing/unknown role → customer). Users cannot change their own role.
- Recommendations (Step 12, all require login; only completed orders count). These three count
  everyone's orders (security definer), so they return **ranks only, never counts** (a
  store's sales volume is the vendor's business; keep it that way):
  - `best_sellers(lat, lng, radius_m)` → `product_id, vendor_id, sales_rank, store_rank`: food
    in 2+ completed orders created in the last 30 days, in stores within the radius; ranked by
    number of orders, then quantity. `sales_rank` = across those stores, `store_rank` = within
    its store. Shared count: `private.product_sales_30d()`.
  - `store_best_sellers(p_vendor_id)` → `product_id, store_rank` (top 3 only).
  - `popular_near_you(lat, lng, radius_m)` → `vendor_id, popular_rank`: stores within the
    radius with completed orders in the last 30 days, most first, nearest first on a tie.
  - `order_again()` → `product_id, vendor_id, last_ordered_at` (security invoker): food from the
    caller's own completed orders (no time limit, deleted products left out), newest first, 20.
  - `vendor_insights()` → one jsonb (security invoker, the caller's own store; error
    STORE_NOT_FOUND): `totals` (1/7/30 days: orders, sales), `per_day` (last 14 days, zeros
    included), `top_items` (5, by qty, with item sales = price × qty), `hours` (orders by local
    hour placed), `customers`, `repeat_customers` (2+ orders), `outside_today`. Completed orders
    count on the local day they were completed (`updated_at`, the same rule as the Dashboard's
    "Sales today"), last 30 days; sales = order totals (delivery fee included). Exact numbers
    are fine here: they're the vendor's own.

Categories (ids): rice, noodles, trays, merienda, street, bread, cakes, drinks — see
`seed/klows-seed.json` for names and icons.

## Business rules (enforce in the database, not only in the UI)

- **Orders are created only by `place_order()`** (SQL function, one transaction): lock the
  vendor row; check the store is open (`is_open`) and inside today's operating hours (Step 21:
  or, for a pre-order, that the requested time later today is inside them); every
  product is available and belongs to that vendor; delivery only if the vendor offers it;
  subtotal ≥ min_order; and today's orders (not declined or cancelled) < daily_capacity.
  Then insert the order, items, and the first history row. Return clear error codes.
- **"Today" and "now" use the vendor's time zone** (`now() at time zone v.timezone`), never a
  hardcoded zone. Operating hours are local times in that zone. The database runs in UTC; store
  timestamps as `timestamptz`.
- **Status changes only through `update_order_status(order_id, new_status, reason)`**:
  - Statuses: pending, accepted, preparing, ready_for_pickup, out_for_delivery, completed,
    declined, cancelled.
  - Customer: may cancel only while pending.
  - Vendor: accept or decline a pending order (decline needs a reason); accepted → preparing;
    preparing → ready_for_pickup (pickup orders) or out_for_delivery (delivery orders);
    either → completed; may cancel an accepted or preparing order with a reason.
  - Decline/cancel reasons: No capacity left, Closed, Too far, Not enough time.
  - Every change adds a row to `order_status_history`.
- Capacity = maximum number of ORDERS per calendar day (in the vendor's time zone). Declined or
  cancelled orders free a slot;
  completed orders still count. Sales outside Klows (walk-in, Messenger: the dashboard's "Sold
  outside Klows" counter) count too and start again at 0 each day (`private.vendor_orders_today`).
- **Can serve you (Step 10)**: the customer picks ASAP (default) or a time later today in
  15-minute steps (`WhenProvider`, saved in the browser by `src/lib/when-store.ts`; a time that
  has passed is ASAP). Earliest ready time = now + `prep_minutes` (+15 min for delivery), rounded
  up to 5 minutes. A store can serve only if it is switched on, not full today, and the time
  (for ASAP: the earliest ready time) is inside its hours (closing time included) and not
  before the earliest ready time. ASAP needs it open right now; a time later today may be a
  pre-order (Step 21, below). The rule lives in
  `src/lib/serve-time.ts` (pure, used by Home, Browse, the map, the storefront and checkout) and
  again in `place_order()`, which decides. All of it uses the store's time zone; the picker's
  "today" is the phone's day. Lists use pickup timing (delivery when the store only delivers or
  the "Offers delivery" filter is on); checkout uses the customer's choice. Orders show
  "For 3:00 PM" or "ASAP" (`WantedPill`) to the vendor (cards and order page) and on the
  customer's tracking page and Orders list.
- **Pre-orders (Step 21)**: a customer may order while the store is outside its hours, for
  a time LATER TODAY (the store's own day, its time zone) inside its hours; ASAP still needs
  the store open right now. Rules (decided 2026-12-07): (1) later today only, never
  tomorrow; (2) the "Taking orders" switch (`is_open`) must be on, no other vendor setting;
  (3) prep starts at opening: opens 10:00, 30 min prep -> earliest 10:30 (10:45 delivery);
  (4) everything else unchanged: the daily limit (the store's today), the 2-pending limit,
  the vendor accepts or declines (also while outside their hours). Same rule in
  `canServe()` (`nextOpenToday()`, reason `opens_later`, `Serve.preorder`/`opensAt`) and in
  `place_order()`, which decides.
  - Store status `preorder` (`vendorStatus()`: switched on, closed now, `opens_at` set, not
    full): pill "Opens 10:00 AM" + ube "Pre-order" tag (`StatusPill`, `PreorderTag`); its
    food can go in the cart (`canAddToCart()`, `productBlock()`, product page note), but it
    isn't "open now" (`canOrder()`: the Open now filter, Home sorting). A store with no more
    hours today stays `closed_now`.
  - Storefront "Your time": "Pre-order for later today" + "Pick a time", then "Pre-order ·
    Ready by 12:00 PM"; cards "Pre-order · Ready by …"; map markers grey unless it can serve
    the chosen time. Cart: "{store} opens at 10:00 AM. You can pre-order…" (`CheckNotes`).
    Checkout: with ASAP, "Pick a time later today to pre-order" and Place order stays off;
    with a time, "This is a pre-order. {store} opens at 10:00 AM and will confirm your order
    then." Confirmation (`/orders/[id]?placed=1`, pending): "Pre-order for 12:00 PM. The store
    will confirm when they open at 10:00 AM." (opening time from `get_vendor().opens_at`).
  - Vendor: "Pre-order" tag next to "For 12:00 PM" (`WantedPill preorder`) on order cards
    and the order page; the new-order notification body ends "Pre-order · For 12:00 PM"
    (`private.notify_order_status`, `wantedText()`). The vendor's own status pill never shows
    `preorder` (`get_my_vendor()` has no `opens_at`); its "outside your hours" text says
    customers can pre-order for later today.
- **Ratings and reviews (Step 11)**: rules in `src/lib/reviews.ts` (pure + loaders). A store
  with fewer than 3 reviews shows "New" instead of its average; otherwise "★ 4.6 (23)"
  (`RatingBadge`). Customer: "How was it? Rate your order" on completed orders in the Orders
  list (links to `#rate`), and a "Rate your order" card on the order page (`rate-card.tsx`:
  5 stars of 44 px, optional comment, "Send review"), which then shows "Your review" and the
  store's reply (picked up by the 10-second refresh). Storefront: rating next to the status
  pill (links to `#reviews`), and a Reviews section after the menu (average, 5-to-1 bars, the
  5 newest, then "Show all reviews"). Vendor: Dashboard Reviews card (rating, "n need a
  reply") → `/vendor/reviews` ("Needs reply" / "All" chips, Reply sheet), and the review with
  Reply on the vendor's completed order page. Shared parts: `src/components/ui/stars.tsx`,
  `review-parts.tsx`, `src/components/vendor/review-reply.tsx`.
- **Recommendations and Insights (Step 12)**: plain SQL counts, no AI. Rules in
  `src/lib/recommendations.ts` (pure). Home order: Can serve you → Order again (only with past
  orders, only food from stores in range, loaded on the server) → Best sellers → Most loved
  (`hasGoodRating`: 3+ reviews, 4.0+, best first; from `nearby_vendors()`, no SQL function) →
  Popular near you → Nearest to you. Every list hides when empty and puts food you can order
  now first. **Customers never see order counts**, only the order of the lists and the ube
  "Best seller" tag (`BestSellerTag` in `product-card.tsx`) on a store's top 3 (product cards
  on Home/Browse, storefront menu rows). Vendor Insights (`/vendor/insights`, rules in
  `src/lib/insights.ts`): Sales today / 7 / 30 days, "Sold outside Klows today" as its own line
  with a note that it isn't in the sales numbers, orders per day (14 CSS bars, today darker),
  top 5 items, busiest hours, repeat customers. No chart library.
- **Product options (Step 10b)**: rules in `src/lib/product-options.ts` (pure; the same checks
  as `place_order()`, which decides and works out every price). Product page: radio buttons for
  'one', checkboxes for 'many', "Required"/"Optional", "+₱20", live total; a required 'one'
  group starts on its first available option with no extra (e.g. "Regular"); "Add to cart" is
  off until every required group has a choice. A product with options has `has_options`, so
  the mango "+" opens its page instead of adding. A required group with no available option
  makes the product unavailable to customers (`options_blocked`, folded into `is_available` by
  `customerProduct()`; vendor screens use `numericProduct()` and show a warning instead).
  Budget filter and "Lowest price" use the base price. Vendor product editor: "Options" card
  (`options-editor.tsx`), groups edited in a sheet, ↑/↓ to reorder, saved with the product.
- **Vendor onboarding (Step 13)**: "Set up your store" asks for name, type, description,
  contact phone, area, city, the map pin, country + time zone, pickup/delivery, pickup
  address, delivery fee, minimum order, prep time, orders per day and opening hours
  (starts at Mon–Sat 9:00–17:00, at least one range). Checks: `checkNewStore()`
  (`src/lib/vendor-store.ts`, pure), again in `create_my_store()`. The pin is required (never
  the default spot by accident) and set in `PinPickerSheet` (`src/components/vendor/
  pin-picker.tsx` + `pin-map.tsx`): a full-screen Leaflet map (tap or drag the pin, "Use my
  GPS"), full screen so the map never fights with scrolling the form; the same picker is in
  the Store tab's Location card. Country and time zone show as one line "Philippines ·
  Manila time" with a "Change" link to two pickers (`PlaceLine`,
  `src/components/vendor/place-picker.tsx`; rules in `src/lib/place.ts`). Time zone starts as
  the phone's when it is a valid option, else Asia/Manila. Country starts as the Philippines,
  unless one of the phone's languages has a region whose country uses the phone's time zone
  (`countryTimeZones()`, from Intl): English (US) on a phone set to Asia/Manila stays the
  Philippines; en-US + America/New_York gives the US; a browser that can't tell (Firefox)
  stays the Philippines. These are form starting values only; every rule uses the store's
  saved time zone. The hours editor's time inputs (`.time-field` in `globals.css`) are
  trimmed so "10:00 AM – 07:00 PM" shows in full at 360 px.
- **Account editing (Step 13)**: both roles edit name, mobile number and address and change
  their password (`AccountForms`, `src/components/account/account-forms.tsx`; checks in
  `src/lib/account.ts`; writes in `src/lib/account-server.ts`, called by `saveAccount` /
  `changePassword` in `src/app/(customer)/account/actions.ts` and `src/app/vendor/actions.ts`).
  Email is read-only. Password change: the current password is checked on a separate
  session-less client (`passwordCheckClient`), then the new one is set on the user's own
  session, so this phone stays logged in (if Supabase asks for a recent login, the own
  session logs in again with the checked password first).
- **Order chat (Step 14)**: rules in `src/lib/chat.ts` (pure + loaders). Chat button on both
  order pages ("Chat with {store}" / "Chat with customer", unread count; "View chat" once
  closed; hidden when closed with no messages). Chat screen (`ChatView`,
  `src/components/chat/chat-view.tsx`, shared): full screen (no tab bar), sized to the
  visual viewport so the text box stays above the phone keyboard (iPhone keyboards don't
  shrink the window), 16 px text box (no zoom), Enter sends only with a mouse/keyboard
  (`pointer: fine`), "Sending…" then the message, "Seen" under your newest read message, day
  lines in the store's time zone, "New messages" button when scrolled up. Opening it marks
  the other person's messages read. Vendor quick replies fill the box (not sent): "Ready for
  pickup" (pickup orders) or "On the way" (delivery orders), and "Sorry, this item is sold
  out". Closed: the box is replaced by "This chat is closed…". Badges (`ChatUnreadProvider`
  in both layouts, first counts loaded by the layout; `UnreadPill`): order cards show
  "1 new"; the customer's Orders tab counts orders with unread messages; the vendor's Orders
  tab counts orders that are new OR have unread messages (each once, `ordersNeedingVendor`).
  Text only: no images, no chat outside an order.
- **Notifications (Step 15)**: rules in `src/lib/notifications.ts` (pure + loader).
  `NotificationProvider` (`src/components/notifications/notification-provider.tsx`, in both
  layouts, first list loaded by the layout) keeps the newest 50 and the unread count live
  (`useLive` on `notifications` with `pollHidden`, so a background tab still refreshes).
  - Bell with the unread count (`BellButton`; `TopBar`'s `bell` prop) on the tab screens only:
    customer Home, Browse, Cart, Orders, Account; vendor `VendorHeader`. Notifications screen
    (`NotificationList`): newest first, unread on ube-soft with a dot, tap opens the link,
    "Mark all as read", loading/empty/error states.
  - Toast for each new notification (a grouped chat row toasts again for each new message,
    keyed by id + `created_at`), except a chat notification while you are in that chat. The
    whole toast opens the link; × closes it; each disappears 6 s after it appeared. This
    toast replaced the vendor's old "New order #…" toast in `VendorProvider`.
  - "(N) " in front of the page title (kept there with a MutationObserver).
  - Being on a notification's page (its link without `#`/`?`: the order, its chat, Reviews)
    marks it read, also when it arrives while you are there.
  - Marking read goes straight to the database with the browser client
    (`markNotificationsReadWith`), NOT a Server Action: Next runs a page's Server Actions one
    at a time, and a hung automatic "read" once left the vendor's Accept on "Saving…". Safe
    because RLS, the `read_at`-only grant and the trigger decide.
  - Vendors: new order = a two-tone Web Audio beep (no sound file) + `navigator.vibrate`
    (Android; iPhones ignore it) (`src/lib/sound.ts`). "New order sound" switch on the Store
    tab, saved per phone (`klows.sound.v1.<userId>`, on by default). Browsers block sound
    until the first tap: any tap turns it on; until then "Tap to turn on sound for new
    orders" shows above the tab bar (not on the chat screen). The bar handles `pointerdown`,
    and the page-wide unlock skips it (otherwise the bar vanishes before its own tap lands).
- **Push notifications (Step 15b)**: the in-app notifications, also as phone alerts when
  Klows is closed. Rules in `src/lib/push.ts` (pure), browser side in `src/lib/push-client.ts`,
  sending in `src/lib/push-server.ts`.
  - Installable: `src/app/manifest.ts` (standalone, icons in `public/icons/`, `apple-icon.png`,
    `appleWebApp`). `public/sw.js` handles ONLY `push` and `notificationclick` (no fetch
    handler, no offline caching): it shows the alert (skipped while a Klows tab is visible and
    focused, since the toast shows it; Safari always shows, or it stops pushes), and a tap
    moves an open Klows tab to the link or opens a window; only same-site paths, else `/`.
  - "Phone notifications" card (`PushCard`, `src/components/notifications/push-card.tsx`) on
    customer Account and the vendor Store tab: "Turn on notifications" asks the browser ONLY
    from that tap (never on page load), then "Turn off notifications". iPhone outside the
    Home Screen app: "tap Share, then Add to Home Screen…" and no button; blocked: how to
    allow it; no push: "Try Chrome on Android".
  - A shared phone: `klows.push.v1.<user id>` (localStorage) marks that this account turned
    it on in this browser. `syncPush()` (NotificationProvider, every page load, never asks)
    re-saves this account's subscription (or makes a new one if the browser dropped it), and
    drops a subscription it doesn't own, so nobody gets another account's alerts. Log out
    (`LogoutButton`: `onSubmit` cleans up for at most 3 s, then submits the same Server
    Action, so it still works without JavaScript) deletes this browser's row and
    unsubscribes; the mark stays, so the same account gets alerts again after logging in.
    Deleting an account: the database removes its rows, `ClearDeletedData` unsubscribes.
  - Sending: `private.push_notification()` triggers on `notifications` AFTER INSERT and AFTER
    UPDATE OF `created_at` (a grouped chat row's new message; marking read never sends),
    only when the user has a subscription, call `net.http_post` (pg_net, after commit) to the
    Vault secret `klows_push_url` with `Authorization: Bearer <klows_push_secret>` and body
    `{"id": <notification id>}`. No Vault secrets = nothing sent (in-app still works).
    `/api/push` (`src/app/api/push/route.ts`, skipped by `proxy.ts` like `sw.js` and the
    manifest) checks the secret in constant time, reads the row with the secret key (never
    trusts the body), skips read rows, sends `{title, body, link, tag}` with web-push (tag:
    one alert per order `klows-order-<id>`, per chat `klows-chat-<id>`, else per row; TTL
    6 h urgent for orders/chat, 24 h normal for reviews) and deletes subscriptions that
    answer 404/410. Answers `{id, status, sent, gone, failed}` (pg_net keeps it in
    `net._http_response`, which test:push reads).
  - By hand, once per Supabase project / deployment (repo is public, so never in a
    migration): Vercel env vars (above), then in the Supabase SQL editor
    `select vault.create_secret('https://<the Vercel domain>/api/push', 'klows_push_url');`
    and `select vault.create_secret('<PUSH_WEBHOOK_SECRET>', 'klows_push_secret');`
    (change one with `vault.update_secret(id, value)`). The demo: an Android phone as the
    vendor (iPhones only from the Home Screen, iOS 16.4+).
- **Favorites (Step 16)**: rules in `src/lib/favorites.ts` (pure + loaders).
  `FavoritesProvider` (customer layout, first ids loaded by the layout) holds the ids;
  `HeartButton` (44 px, filled ube when saved, `aria-pressed`) on `VendorCard` (next to the
  card's link, never inside it), the storefront banner and the map preview. A tap changes the
  heart at once and saves straight to the database with the browser client (RLS decides, like
  marking notifications read); on failure it goes back with "Couldn't save…". Home: "Your
  favorites" after "Order again" (favorites in range, open first), hidden when empty.
  Account > Favorites (`/favorites`, `my_favorites()`, any distance). Favorite counts are
  never loaded or shown.
- **Privacy, consent and account deletion (Step 18, RA 10173)**: rules in
  `src/lib/privacy.ts` (pure). Contact on the notice: "Klows project team, CvSU Imus",
  klowsapp@gmail.com (`PRIVACY_CONTACT`).
  - `/privacy` (`src/app/privacy/page.tsx`) describes exactly what the code and database keep
    (check it when a table or column changes). Linked from sign-up, the landing page and both
    roles' Account pages (`PrivacyLinks`: "Privacy Notice", "Delete my account").
  - Sign-up: an unticked, required "I agree to the Privacy Notice" checkbox (`PrivacyCheckbox`,
    value `agree`), checked again by the `signup` action; the sign-up data carries
    `privacy_version` and the sign-up trigger saves it with `privacy_consent_at` = now (only a
    YYYY-MM-DD value). Users have no update grant on them; `accept_privacy_notice(version)`
    (the `/consent` screen, `acceptPrivacy` action) is the only other way. Changing
    `PRIVACY_VERSION` asks everyone again. The seed marks demo accounts as agreed.
  - "Delete my account" (`/account/delete`, `/vendor/account/delete`, `DeleteAccountForm`):
    lists what is removed and what stays, asks for the password; blocked (no form) while
    the user has active orders (`countActiveOrders`, RLS-visible orders not completed,
    declined or cancelled). `deleteMyAccount` (both roles' actions) → `runDeleteAccount` →
    `deleteAccountWith()` (`src/lib/account-delete-server.ts`, no Next imports): (1) the
    password on a session-less client, (2) `delete_account(user id)` with the secret key
    (service role only, one transaction; USER_NOT_FOUND, CANNOT_DELETE_ADMIN, ACTIVE_ORDERS;
    already deleted = returns the role again), (3) `finishAccountDeletion()`: the
    `product-photos/<id>/` files, then the login (each tried 3 times), then sign-out and
    `/?deleted=1` ("Your account was deleted"; `ClearDeletedData` removes this account's
    Klows localStorage keys and the phone-wide ones, keyed by the id the form put in
    sessionStorage `klows.deleting`). If (3) fails: `/login?deleted=retry`; logging in to a
    deleted profile finishes (3) and says "This account was deleted."
  - `delete_account()` as a customer: profile → "Deleted user", phone/address null,
    `deleted_at`; orders keep items/totals/times/status but lose `delivery_address`,
    `delivery_location`, `note` (`anonymized_at`, which also satisfies the delivery-address
    CHECK); reviews keep the stars, `comment` null, `reviewer_name` "Deleted user"; their
    messages' text → "Message removed"; favorites and own notifications deleted; the other
    side's notifications about their orders lose the name ("Deleted user"), message text and
    review comment. As a vendor, also: replies removed (`vendor_reply`, `replied_at` null),
    customers' notifications about the store's messages/replies → "Message removed"/"Reply
    removed", products (order lines keep the copied name/price), hours, outside sales and
    customers' favorites of the store deleted; the store row keeps its name (customers' past
    orders) with `deleted_at`, `is_open` false and no pin, public point, pickup address,
    phone, tagline, description or area (`vendors_location_required` allows no pin only
    when deleted). Reports and the admin log stay (safety records).
  - A deleted account counts as inactive (`my_account_active()`: no orders, messages,
    reviews, replies, reports with a still-valid token), can't update its profile (policy),
    gets no notifications (`private.notifications_skip_deleted`), and its store is unlisted
    (`store_listed()` checks `deleted_at` on the store and the owner).
- **Account safety (Step 20)**: all of it works with the two Supabase Auth switches on or
  off (`docs/account-safety-setup.md` has the by-hand setup and the order to turn them on).
  - CAPTCHA: Cloudflare Turnstile through Supabase Auth's built-in CAPTCHA support (no npm
    package). `Turnstile` (`src/components/auth/turnstile.tsx`, loads Cloudflare's script
    with `next/script`, explicit render; compact under 300 px so a 360 px phone never
    scrolls sideways) on the login, sign-up and "Send the link again" forms; the button
    stays off until it has a token; it resets after every answer (one token, one try). The
    actions pass `captchaToken` (`CAPTCHA_FIELD`, rules in `src/lib/captcha.ts`); a refused
    token says "The security check didn't work. Try it again." No widget when the site key
    is empty. Server-side password checks use the secret key (see Environment variables).
  - Email confirmation through Gmail SMTP (klowsapp@gmail.com, app password, set in
    Supabase). Sign-up with no session → `/check-email` ("Check your email", the address
    from a 1-hour httpOnly cookie `klows_check_email`, never the URL; "Send the link again"
    = `resendConfirmation`). Login before confirming: "Please confirm your email first" +
    "Send the link again". The email's link (Supabase "Confirm signup" template)
    is `{{ .SiteURL }}/confirm-email?token_hash={{ .TokenHash }}&type=email`; the page shows
    "Confirm my email" and only the button uses the one-time link (`confirmEmail` →
    `verifyOtp`, mail scanners open links), then the same rules as a login (`finishLogin`:
    consent, suspended, deleted, home). Works on any phone. A used/expired link: "This
    link has expired or was already used…" + "Send a new link". Seeded `@klows.test`
    accounts are created confirmed.
  - At most `MAX_PENDING_ORDERS` = 2 pending orders per customer at any stores
    (TOO_MANY_PENDING, see `place_order()`); the multi-store cart note says so.
  - Store blocks (see `store_blocks`): "Block this customer" (shield link next to "Report a
    problem" on the vendor's order page, confirm sheet: the order itself isn't changed) →
    "You blocked this customer. Manage"; "Blocked customers" card on `/vendor/account`
    (`#blocked`) with Unblock (confirm sheet). The customer sees only "X isn't taking orders
    from you" from `place_order()` (no storefront or cart change, by decision).
  - Privacy Notice `2026-12-06` (bumped in Step 20: Cloudflare, the Gmail sender, blocks,
    email confirmation); everyone accepts it once on `/consent`; the seed creates demo
    accounts with the current version.
- **Delivery area (Step 16)**: rules and words in `src/lib/delivery.ts`; the database decides.
  Vendors set "I deliver within X km" (1–10, `DeliveryRadiusField`, shown only when delivery
  is on) on setup and the Store tab. Store cards and the storefront say "Pickup only for your
  location" when the store delivers but not to the customer's location; a store that only
  delivers, and not there, can't serve (`no_delivery_here` in `canServe()`, "Doesn't deliver
  to you"). The storefront and checkout ask `delivery_check()` (`useDeliveryCheck`).
  Checkout: outside the area, Delivery is greyed out with the reason; with the default
  location, Delivery shows "Set your delivery spot" ("Use my GPS", "Pick on map" = Browse's map
  picker with `back=checkout`, which returns to checkout after the pin) and Place order stays
  off; with GPS or a pin it shows "Delivering to …" with Change. Checkout sends the spot and
  its source. The vendor's order page shows "2.4 km from your store · Open map"
  (OpenStreetMap) after accepting.
- **One cart per store, one order per store** (changed 2026-12-05; was one vendor per cart
  with a "Start a new cart?" sheet). The cart holds food from several stores, each store's
  food in its own `Cart`; adding from another store just adds (no question). Each store is
  checked out on its own (`/checkout?store=<vendor id>`), so `place_order()` still gets ONE
  store's items and decides everything as before; after ordering only that store's food is
  removed. The cart page shows ONE card per store (ube header band "Order 1 of 2" + store
  name, its checks, items, then a tinted footer with subtotal, minimum and a "Check out this
  order" button; a trash button "Remove this store's food"), with the note
  "Each store is a separate order…"; with one store it looks as before ("Go to checkout"
  in the bottom bar). The "View cart" bar and the Cart tab count all stores' food; the bar
  shows "2 stores" instead of a total (no single total: separate orders). `/checkout`
  without `?store=` uses the only store, or with several says "Choose a store to check out".
  - As built (Step 6): rules in `src/lib/cart.ts` (pure, 1–99 per item, money in centavos;
    several stores: `Carts`, `addToCarts`, `updateCart`, `removeCart`, `cartOf`,
    `parseCarts`); saved in localStorage per user (`src/lib/cart-store.ts`, key
    `klows.cart.v1.<userId>`, a list of carts; a single cart saved before 2026-12-05 still
    loads) and shared by `CartProvider` (customer layout; `carts`, `cartFor(id)`, and
    `setQty`/`remove`/`clear`/`refresh` take the store id), which also shows the "Added"
    toast. The mango "+" adds 1 at once; the product page adds the chosen qty.
    Step 10b: each line has a `key` (`lineKey`: product id + sorted option ids) and an `options`
    copy; the same product with other options is another line. Carts saved before Step 10b
    (no `key`/`options`) still load. `orderItems()` sends product ids, qty and option ids only.
  - Cart and checkout re-check each store and its products from the database (`useCartCheck`, one per store) and
    block checkout when the store is closed/full, an item is gone or unavailable, or the
    subtotal is below the minimum. `place_order()` still checks everything.
  - Checkout calls the `placeOrder` Server Action (`src/app/(customer)/checkout/actions.ts`),
    sending only product ids and quantities. Error codes become messages in one place:
    `placeOrderMessage()` in `src/lib/orders.ts`.
- Cash only. No payment gateway, no GCash.
- Fulfillment: customer pickup or seller-managed delivery. No riders.

## Geographic scope

- No city, province, or country is hardcoded in business logic, SQL functions, or RLS. "Imus"
  (and "CvSU Imus") may appear only in seed data, the default-location fallback, and marketing
  copy; the nearby-city names only in seed data.
- Every vendor has coordinates (PostGIS `geography`). "Nearby" always means a distance query from
  the customer's coordinates, never a match on city or area names.
- The setup form's starting country/time zone (Asia/Manila, PH; Step 13) is a UI default like
  the default location, not business logic.
- Addresses are free text. No Philippines-specific validation (barangay lists, postal codes,
  `+63`/`09` phone formats). Store phone numbers as entered.
- The map centers on the customer's location, not on a fixed city.
- Currency: Milestone 1 uses Philippine pesos only, but every price is formatted through one
  helper (`formatPrice`), so a per-vendor currency can be added later without touching screens.

## Location and privacy

- `nearby_vendors(lat, lng, radius_m default 10000)` returns vendors within the radius (10 km by
  default), nearest first, with the distance.
- Customer location: browser GPS (with permission), or a tap on the map, or the default location.
  The default comes from the `NEXT_PUBLIC_DEFAULT_*` variables, falling back to the Imus demo
  location ("CvSU Imus", the campus in Palico IV, Imus: 14.4286, 120.9472, from OpenStreetMap).
  Always label which one is used.
  - As built (Step 5): the choice is saved in the browser (`src/lib/location-store.ts`, localStorage)
    and shared by `LocationProvider`. GPS is asked once on the first visit; a "Use my location"
    button (location sheet, Home/Browse note, map) asks again from a tap. GPS needs HTTPS.
  - Home, Browse and the map all load data through `fetchNearby()` (`src/lib/vendors.ts`), which
    calls `nearby_vendors` via `useNearby(radiusM)`, plus (Step 12) `best_sellers` and
    `popular_near_you` for the same radius (`bestSellers`, `popular`; empty if they fail). Home uses `NEARBY_RADIUS_M` (10 km,
    `src/lib/config.ts`); Browse and the map pass the chosen distance (Step 9). It also loads the
    stores' hours (for ready times) and refreshes quietly every 60 s and when the page is
    visible again (Step 10), so a store that fills up shows as full without a reload.
- Browse filters (as built, Step 9): rules in `src/lib/browse-filters.ts` (pure; tested by
  `test:browse`), sheet in `src/components/customer/filter-sheet.tsx`.
  - Sort: Nearest, Lowest price, Top rated (Step 11: highest average, then more reviews; "New"
    stores after every rated one, nearest first), Most popular (Step 12, `sort=popular`: stores
    by `popular_rank`, food by `sales_rank`; unranked ones after, nearest first) (`SORTS`).
    Distance 1/3/5/10/20 km (default 10; 20 km added for the CvSU demo's nearby-city stores; Home stays 10 km). "Spend up to" budget: ₱100/200/300/500, Any, or a
    custom whole amount. Open now. "Delivers to you" (`del=1`; Step 16: only stores whose
    delivery area includes the customer's location, `delivers_here`). "Can serve my time" (Step 10, on by
    default, `serve=0` in the URL when off): stores that can't serve the chosen time move to a
    "Can't serve at that time" list with the reason, and get a grey marker on the map.
    "4 stars and up" (Step 11, `stars=4`): only rated stores (3+ reviews) averaging 4.0 or
    more; "New" stores are left out. Shown as a removable chip like the budget.
    Apply and Reset add a history entry.
  - Budget = how much the customer wants to spend: show only food at or under it; hide stores
    whose minimum order is above it or that have no available food within it. The storefront
    hides nothing but tags items "Over budget"; cart and checkout show "₱50 over your ₱200
    budget" as a note only, never a block (`budget-bits.tsx`).
  - The URL is the source of truth. Radius and budget are also remembered in the browser
    (`src/lib/browse-prefs.ts`, key `klows.browse.v1`) and filled into the URL only once, when
    Browse opens without them, so Back always shows the filters it showed before.
  - Map: the user is a blue dot (`me` token) for every source, with the GPS / pin / default tag;
    a distance circle (`.radius-circle` in `globals.css`, soft ube fill, thin ube border); the
    map fits the circle when the location or distance changes. Empty states offer the next
    bigger distance.
  - The map (`src/components/customer/map-panel.tsx`) is loaded with `next/dynamic` `ssr: false`
    and imports `leaflet/dist/leaflet.css`. Markers use `approx_lat`/`approx_lng` only.
- The map shows approximate vendor locations (the store's public point, 100–200 m from the
  pin, rounded to ~100 m; see "The store's public point"). Distances and every radius or
  delivery check customers can ask use that point too. The exact pickup address is shown to
  the customer only after the vendor accepts.
- The vendor sees the customer's phone and delivery address only after accepting the order.

## Live updates

- Supabase Realtime on `orders` for status changes and new orders, PLUS a 10-second refresh and a
  refresh when the page becomes visible again, as a backup (phones sleep).
- **Time limits (fixes before Step 16, `src/lib/timeout.ts`)**: every Supabase request from
  our server (`src/lib/supabase/server.ts` and `proxy.ts`, `global.fetch = fetchWithTimeout()`)
  gives up after 10 s and comes back as `{ error }`. Cause: Node's fetch has no overall time
  limit (it waits up to 300 s for an answer); on 2026-12-01 a request from our server to
  Supabase stalled on the network and never arrived, and since Next runs a page's Server
  Actions one at a time, the vendor's Accept waited behind it on "Saving…". The vendor's
  order buttons (`useOrderAction`) also stop waiting after 15 s and show "Couldn't save.
  Check your connection and try again." (also shown when the server's call timed out).
  A stalled session or role check still fails closed (`/login` or `/login?error=account`),
  as any network failure there already did.
  - As built (Step 6): `useLiveOrders(refetch, orderId?)` in `src/components/use-live-orders.ts`
    does all three; every event just calls `refetch`. Reuse it for the vendor screens.
  - Fixed in Step 7: it calls `supabase.realtime.setAuth()` BEFORE joining. On a fresh page load
    the session is still loading; a channel that joins without the user's token joins as logged
    out, and Realtime refuses a filtered subscription ("invalid column for filter id"), so the
    page silently fell back to the 10-second refresh. Keep this order for any new channel.
    Order times are shown in the vendor's time zone (`formatClock`/`formatDateTime`).
  - As built (Step 7): `VendorProvider` (`src/components/vendor/vendor-provider.tsx`, in the vendor
    layout) loads `vendor_orders()` + `get_my_vendor()` and keeps them live with ONE
    `useLiveOrders`. It feeds the dashboard, the Orders list, the Orders tab badge (number of new
    orders) and a "New order #…" toast. The order page adds its own `useLiveOrders(refetch, id)`.
    Vendor order rules (next button per status, groups, "completed today" in the store's time zone)
    are in `src/lib/vendor-orders.ts`.
  - Step 14: `useLive(refetch, sources)` (same file) listens to several tables on one channel
    (`orders`, `messages`, `notifications` (Step 15), optional filters) with the same
    setAuth-first order and backup refresh; `useLiveOrders` is a wrapper. Step 15:
    `{ pollHidden: true }` keeps the 10-second refresh going in a background tab. The chat screen listens to its order's messages and
    the order; `ChatUnreadProvider` to all your messages (RLS limits the events).

## UI guidelines

- Mobile-first (design at 360–430 px wide), then let it stretch on larger screens.
- Look and flows follow `reference/prototype.html` (open it in a browser; local only, git-ignored
  since 2026-12-05, like `docs/demo-checklist.md` and `docs/prompts.md`). Reuse its patterns:
  bottom tab bar, store cards with status pills, product cards with a mango "+" button, sticky
  "View cart" bar, bottom action bar on cart/checkout, order timeline.
  Copy only its look and flows. Do NOT copy its demo-only parts: the Customer/Vendor demo switch,
  localStorage data, GCash, capacity "units", busy/paused/"in another area" states, mobile-vendor
  stops, or the Reset demo data button. This file (CLAUDE.md) wins over the prototype.
- Theme ("ube and mango"). All colors, radii, shadows and the font are Tailwind tokens in ONE
  place: `@theme` in `src/app/globals.css`. Never put hex/rgb values in components; use tokens.
  - `primary` (ube) `#6D28D9`, `primary-dark` `#5B21B6`, `primary-soft` `#F3EEFE`; `primary`
    buttons are a soft `primary` → `primary-dark` gradient
  - `accent` (mango) `#FBBF24` with `on-accent` text `#3B2A00` — ONLY for the "+" add buttons
    and the View cart bar
  - `bg` `#F8F7FB`, `surface` `#FFFFFF`, `line` (borders, grey fills) `#EEECF3` (greys with a
    faint ube tint: the Klows look)
  - `ink` (text) `#111827`, `muted` (secondary text) `#626977` (darker than gray-500 so it
    passes 4.5:1 contrast on grey fills and ube-soft panels)
  - `me` `#2563EB` — ONLY for the customer's own location dot on the map
  - `star` `#F59E0B` — ONLY for rating stars and the rating bars (Step 11)
  - Status only: `open` `#16A34A`, `busy` (full) `#D97706`, `error` `#DC2626`, each with
    `-soft` (pill background) and `-ink` (text) shades. Closed = neutral grey (`neutral` pill,
    grey map marker), never red. Red is for errors only.
  - `tile-*` = soft food tile colors.
- Font: Plus Jakarta Sans via `next/font` (400, 500, 600, 700) in `src/app/layout.tsx`. No
  `font-extrabold` (800 isn't loaded).
- Shapes: cards `rounded-card` (16px) + `shadow-card` (very soft, ube-tinted); buttons and inputs
  `rounded-btn` (12px); pills `rounded-full`; floating panels `shadow-raised`; primary buttons
  `shadow-btn`.
- White headers (no colored header bar), except the hero headers of the landing page,
  login/sign-up and customer Home, which use `.hero-wash` (a faint ube-to-white fade, colors
  only). Active tab in ube, its icon on a `primary-soft` pill. Generous space between sections
  (`mt-8`).
- Logo (`Brand`, `src/components/brand.tsx`): the mango "K" on an ube square, the same mark
  as `src/app/icon.svg`, next to "klows". Keyboard focus ring and selected text are ube
  (`@layer base` in `globals.css`).
- Buttons: use `Button` / `buttonClass()` from `src/components/ui/button.tsx` — `primary` (ube,
  white text), `secondary` (white, ube outline), `neutral` (grey). Pills: `Pill` / `StatusPill`
  (`open`, `busy`, `neutral`, `error`).
- Sideways-scrolling rows use `ScrollRow` (faded edges show there is more to swipe). A sheet
  with action buttons passes them as `BottomSheet`'s `footer`, so only the content scrolls and
  the buttons never cover it.
- Polish rules (UI pass, 2026-12-06): mouse hover states use plain `hover:` (Tailwind v4
  applies them only with a mouse, so phones never keep a hover color); pressable things
  show the hand cursor (`@layer base`); `prefers-reduced-motion` turns animations off
  (`globals.css`); money, counts and quantities use `tabular-nums`. `BottomSheet` locks the
  page behind it (`useScrollLock`, also used by the full-screen pin picker), keeps Tab
  inside and gives focus back on close. Product photos go through `FoodPhoto`
  (`src/components/food-photo.tsx`): a photo that fails to load shows the emoji tile.
- Shared parts for both sides are in `src/components/ui/`: `TabBar`, `TopBar`, `BottomSheet`, `Chip`, `ScrollRow`,
  `EmptyState`, `Pill`/`StatusPill`, order parts (`ItemLines`, `Totals`, `Timeline`), `Switch` +
  `SettingRow`, `Stepper`, `TextField`/`TextAreaField` (with `error`), `Notice`. Reuse them.
- Where `reference/prototype.html` differs (its green look), this theme wins.
- Customer tabs: Home, Browse, Cart, Orders, Account. Vendor tabs: Dashboard, Orders, Products, Store.
- Prices as Philippine pesos: `₱1,250`, always via `formatPrice` (`Intl.NumberFormat('en-PH')`).
- Products without a photo show their emoji on a soft colored tile (as in the prototype).
- Plain, short English in the UI. Buttons say exactly what they do ("Place order", "Accept order").
- Every screen needs a loading state, an empty state, and a clear error message.
  Fallbacks (Step 8): unknown URLs show `src/app/not-found.tsx` (keep it a Server Component);
  unexpected crashes show `src/app/error.tsx` (Next 16 passes `retry`, not `reset`).
  Loading screens (UI pass): `loading.tsx` files built from `src/components/ui/skeleton.tsx`
  (`Bone`, `SkeletonPage`, `SkeletonTopBar`, `SkeletonCard`, `SkeletonLines`,
  `GenericSkeleton`), shaped like Home, the storefront, a food page, Orders, an order, the
  vendor Dashboard and admin. `src/app/vendor/loading.tsx` is the Dashboard's, so every
  other folder under `src/app/vendor/` has its own small generic `loading.tsx`.
- Touch targets at least 44 px. No horizontal scrolling on phones.
- Desktop (cheap, no separate layouts): the app is a centered column `--app-w` wide
  (`max-w-(--app-w)`; 36rem, or on the customer/vendor areas marked `.app-wide` 48rem
  from 1024 px and 60rem from 1280 px), with a `desk` backdrop on both sides (body gradient in `globals.css`). Fixed
  bars (tab bar, action bar, cart bar, chat) use the same width. Store lists show 2 per row at
  `lg:` and 3 at `xl:`; food grids 3 and 4. `ScrollRow` shows ‹ › buttons with a mouse (`pointer-fine:`);
  use `ScrollRow` for every sideways row so mouse users can scroll it.

## Demo data

- The live two-phone demo steps are in `docs/demo-checklist.md` (it must pass twice in a row;
  local only, not in the public repo).
  Test cases with results: `docs/test-cases.md`; user guide: `docs/user-guide.md`.

- `seed/klows-seed.json`: 62 vendors, 286 products, 10 customers, categories, default location.
  All made up; every seeded store gets `is_demo` (the "Demo store" label), and the landing
  page says "Stores shown are made-up examples for demonstration."
  One vendor is closed (Oven ni Carmi) and one product is unavailable.
- **Photos (Step 19; all products since 2026-12-05)**: every one of the 286 products has
  `"photo": "<file>.jpg"`, one of 113 photos in `seed/photos/` (640 px JPEG). Rule: no two
  products of the same store share a photo; stores may share one. 87 are from Wikimedia
  Commons under public domain, CC0, CC BY or CC BY-SA only (no NC/ND), each picked by hand:
  the same dish, no faces, logos, store names, text or watermarks, approved by the user on a
  contact sheet. 26 (added 2026-12-05 for the products that had none or repeated a photo in
  their store) are from Pexels (Pexels License, 640 × 640 crop): the dish or something
  similar-looking, same no faces/logos/text rule. Credits: `seed/photos/credits.json` (file, title, author,
  licence, link, source; also read by `src/lib/photo-credits.ts`) and `seed/photos/CREDITS.md`
  (resized CC BY-SA photos stay CC BY-SA; how to swap in our own photo: `"license": "Own
  photo"`); the seed refuses a photo with no file, no credits entry or no CREDITS.md row.
  The seed uploads ONE file per product (`<vendor user id>/seed-<n>-<photo>`, the vendor's own
  folder, which cleanup already removes), so replacing one product's photo in the app never
  deletes another's. `/credits` ("Photo credits", linked next to "Privacy Notice" on the
  landing page and both Account pages) lists every photo with the dishes it shows, author,
  licence and the original; it says the photos show the dish, not food from the demo stores.
  27 products have `options` (Step 10b): Ate Lorna's rice meals and JM's silogs (Rice, Add-ons:
  Extra rice, Extra egg), Ate Joy's drinks, the Pares and night Tapsilog, the night Iced Barako
  Latte, and a daytime **Iced Coffee** (Ate Joy's Snack Corner, v11: Size, Sugar level, Add-ons
  with Extra shot) for the options demo; and 15 at the nearby-city stores (milk tea, shawarma,
  sizzling silog, lechon manok sauce, bibingka, pancit, ube halaya); and 23 at the defense
  stores (`k`/`m`/`t`, below: sizes, sugar levels, Add-ons).
  Vendors `v1`–`v12` are daytime stores; `n1`–`n12` are night stores (evening until morning,
  every day) so the demo also works at night. Hours can't cross midnight (opens < closes), so a
  night store has two ranges per day: evening–23:59 and 00:00–morning.
- **CvSU Imus demo layout** (the demo is at the CvSU Imus campus, Palico IV, 14.4286,
  120.9472): `v1`–`v12` and `n1`–`n12` are spread around the campus in Imus barangays, the
  same pattern by day and by night: 4 within 1 km (snack, merienda, drink and street-food
  stalls), Ate Lorna about 1.4 km away (Bayan Luma I, delivers within 3 km, so delivery
  works with the customer's real GPS on campus), the rest at 1.5–4.2 km and 2–3 at 4–7 km.
  `c1`–`c8` are nearby-city stores (day and evening hours): Kawit and Bacoor (6.5 and 7.3 km;
  no part of those cities is 8 km or more from campus), General Trias (9–16 km) and
  Dasmariñas (11–15 km), so each distance filter (1/3/5/10/20 km) shows a different set.
  **Defense stores (added 2026-12-07)**: 30 more stores, ALL open 9:00 AM – 5:00 PM every day
  (the thesis defense's hours), 4 products each, every photo reused from `seed/photos/`
  (none new; still no photo twice in one store): `k1`–`k10` within 2 km of campus (the
  campus is on the Bacoor border, so 4 are in Bacoor's Mambog I/II, Salinas II and Panapaan
  V, 6 in Imus), `m1`–`m10` farther in Imus (3.3–6.7 km: Buhay na Tubig, Alapan, Anabu,
  Bucandala, Malagasang, Pasong Buaya), `t1`–`t10` in nearby cities (Bacoor 2, Kawit,
  Noveleta, Rosario, Tanza 2, General Trias, Dasmariñas 2; 2.4–14.4 km). Logins
  `nonoy@`…`nita@klows.test`; phones `0900 123 47xx/48xx/49xx`. With them: 11 / 27 / 40 /
  54 / 62 stores within 1 / 3 / 5 / 10 / 20 km.
  Pins are rounded to 3 decimals (about 100 m) on purpose: the repo is public, so the seed
  never holds a point on one real house; each was checked against OpenStreetMap (residential,
  not on water, a main road, a school or the campus) and its `area` is its barangay. The
  database adds the 100–200 m public point on top. `npm run seed` ends with a table of every
  store's distance from campus (from its public point), its area and delivery area.
  The JSON has no region/country/timezone fields, so the seed script sets `region` Cavite,
  `country_code` PH, `timezone` Asia/Manila for each one, and `city` from the store's
  optional `city` (missing = Imus).
  Each delivering vendor has `delivery_radius_km` (Step 16): home kitchens and bakers 2–3 km,
  stalls and carinderias 3–5 km; Ate Lorna 3 km.
- Step 17: the JSON's `admins` list (`admin@klows.test`, "Klows Admin") is created as a
  customer and promoted to `admin` by the seed (secret key). The seed also adds 2 OPEN demo
  reports on real seeded targets, so `/admin` isn't empty and "View" opens them:
  customer2@ reported a "New" store (Oven ni Carmi, Fake account), and a vendor (not Ate
  Lorna; today JM's Silog House) reported the lowest-rated commented review of their store
  (Other, with a note). Cleanup also deletes the demo admin's `admin_actions` rows.
- Logins: `admin@klows.test`, `customer@klows.test`, `customer2@klows.test`, and one per vendor
  (`lorna@klows.test`, `mika@klows.test`, ...). Password = `SEED_PASSWORD`.
  `customer3@` to `customer10@klows.test` (Step 11) are made-up regular customers who placed
  most of the past orders; they log in with the same password.
- Past orders (Step 11, `createPastOrders()` in `scripts/seed.ts`): about 200 completed orders
  over the last 30 days (never today, so daily limits are untouched), inside each store's
  hours, with real menu items (options at their default), status history and ~120 reviews
  (about half with a vendor reply). Each store has 2 regulars, so customers repeat (Step 12).
  Step 12: Ate Lorna has 28 past orders (others 5–8) so her Insights aren't empty; a store's
  `popular` food is picked about 3 times as often (so best sellers look real); order times
  lean toward lunch, early dinner and late evening (so "Busiest hours" has a shape).
  `customer@`/`customer2@` have 3 past orders each, one of them not rated yet. Ate Lorna has
  2 reviews waiting for a reply. Oven ni Carmi, Mang Ben's, Mang Isko's, Ate Liza's, Kuya
  Arnel's (k9) and Kuya Jojo's (t4) stay "New" (< 3 reviews). The nearby-city stores have
  3–5 past orders each, the defense stores 5–8; each later group's food is picked after the
  older stores' (`ADDED_LATER`: c, then k/m/t), so adding them didn't change older stores'
  past orders (about 390 orders and 280 reviews in all). Fixed random seed, so every run makes the same data (except the public points,
  which the database picks); dates count back from the
  day it runs, so seed the day before a demo. Inserted with the secret key (history, not new
  orders: new orders still only come from `place_order()`).
- `scripts/seed.ts` creates users with the admin API (email already confirmed), deletes old demo
  data first, and prints all logins at the end.
  - Cleanup deletes only the exact login emails listed in the seed JSON (not every `@klows.test`
    address), plus their `product-photos/<user id>/` files; FK cascades remove their profile,
    store, hours, products and orders. It refuses to run if a seed email is not `@klows.test`.
    If a demo account is removed from the JSON, delete that old user by hand.
  - Step 18: every seeded account is created with the current `privacy_version` (agreed).
    A demo account deleted in the app leaves a "Deleted user" profile with no login; the seed
    removes such profiles that own a demo store, then "Deleted user" profiles left with no
    orders, store or reports (`deleteLeftoverDemoProfiles`).

## Out of scope

Payments, GCash, riders, live delivery tracking, SMS, email alerts, full admin panel (only the
small admin area from Step 17), AI features, custom orders, native apps.

## Milestone 2 roadmap

One step per session, in this order. The full prompts are in `docs/prompts.md` (local only).

- **Step 9 — Browse filters, budget, radius** (done): filter sheet (sort, distance, budget, open
  now, delivery), the same filters for list and map, radius circle on the map.
- **Step 10 — Can serve you** (done): the customer picks a time (ASAP or later today); show only
  vendors that can have the order ready by then; "Sold outside Klows" counter for the vendor.
- **Step 10b — Product options** (done): size, sugar level, add-ons on the product page, checked
  and priced by `place_order()`; options in the cart and on orders; vendor editor; seed options.
- **Step 11 — Ratings and reviews** (done): the customer rates a completed order; vendor
  replies; stars on the storefront and Browse; past demo orders with reviews in the seed.
- **Step 12 — Recommendations and vendor analytics** (done): Order again, Best sellers, Most
  loved, Popular near you on Home; "Best seller" badges; "Most popular" sort; vendor Insights.
- **Step 13 — Vendor onboarding and account** (done): "Set up your store" for a vendor with no
  store (map pin picker, also in the Store tab, with country and time zone); new stores start
  with "Taking orders" off and stay off the customer map/lists until they have a product;
  account editing and password change for both roles.
- **Step 14 — Order chat** (done): text chat inside an order between its customer and
  vendor, live, unread badges, vendor quick replies; `orders.ended_at` for the 24-hour limit.
- **Step 15 — Notifications** (done): in-app bell, Notifications screen, toasts, "(N)" tab
  title, new-order sound and vibration for vendors; created by database triggers; chat
  notifications grouped per order.
- **Step 15b — Push notifications** (done, after Step 19): installable app (manifest, icons,
  a service worker for push and taps only), "Turn on notifications" on Account and the Store
  tab, `push_subscriptions`, the notifications trigger -> pg_net -> `/api/push` (shared
  secret in Vault) -> web-push; gone subscriptions removed; log out stops them on that phone.
- **Step 16 — Favorites and delivery area** (done): heart on store cards, the storefront and
  the map preview; "Your favorites" on Home and Account > Favorites; each vendor sets "I deliver
  within X km"; orders save the delivery spot (GPS or a pin, never the default location),
  checked in `place_order()`; "Pickup only for your location".
- **Step 17 — Reports and a small admin area** (done): users report stores, reviews or
  orders; one admin account (`admin@klows.test`) hides reviews and suspends stores or
  accounts through logged database functions; `/admin` with open reports, done and the log;
  suspended accounts see only `/suspended`. Seed adds 2 open demo reports on real targets.
- **Step 18 — Privacy notice, consent, delete account** (done): Data Privacy Act of 2012 (RA
  10173). `/privacy`; required consent checkbox at sign-up (time + version saved); a one-time
  "Review and accept" screen for accounts without it; "Delete my account" for both roles
  (password, blocked by active orders, server only): personal details removed, past orders
  kept as "Deleted user", review stars kept without comments, "Message removed", a vendor's
  store off the map with its photos deleted, then the login deleted.
- **Step 19 — Photos, test cases, user guide** (done): 127 seeded products with free-licence
  photos and `/credits`; `docs/test-cases.md` (47 cases; the Desktop column from a scripted
  Chrome run at 1280 px on throwaway accounts, the Android column filled in by hand on a real
  phone); `docs/user-guide.md` (customers, vendors, admin; screenshots at 360 px in
  `docs/user-guide/`); demo checklist sections for Steps 18–19; overnight hours in the editor.
- **Step 20 — Account safety** (done): Cloudflare Turnstile CAPTCHA on login, sign-up and
  resend (Supabase Auth's built-in support); email confirmation through Gmail SMTP with a
  "Check your email" screen and a "Confirm my email" page; at most 2 pending orders per
  customer (`place_order()`); vendors block/unblock customers (`store_blocks`); Privacy
  Notice 2026-12-06. Both Supabase switches are set by hand (`docs/account-safety-setup.md`).
- **Step 21 — Pre-orders** (done, added after the feature freeze at the user's request,
  2026-12-07): order now for later today while the store is outside its hours (e.g. at 8 AM
  for 12 PM when it opens at 10 AM); see "Pre-orders (Step 21)". Still not allowed: orders
  for another day.

## Milestone 2 rules

- **Reviews**: only the customer of a completed order can review it, one review per order.
- **Chat**: only inside an order, only between that order's customer and that order's vendor,
  text only. Sending closes 24 hours after the order ends (completed, declined, or cancelled);
  after that the chat is read-only.
- **Recommendations and analytics**: plain SQL counts and averages. No AI.
- **Every new table has RLS on**, with policies written in the same migration.
- **Tests use only throwaway data** (their own users and stores, deleted afterwards), never the
  seeded demo vendors or customers.
- **Notifications are created only by database triggers**, never inserted from the browser.
  A user sees only their own notifications.
- **Admin**: the `admin` role is set only by the seed script or SQL, never at sign-up or through
  profile updates. Every admin action goes through a database function and is logged.
- **Delivery area**: each vendor's delivery area is checked in `place_order()`.
- **Counts stay private**: favorite counts and order counts are never shown to customers.
- **Privacy**: follow the Data Privacy Act of 2012 (RA 10173): consent at sign-up, a privacy
  page, account deletion. Collect only what the app needs.
- **Feature freeze**: the feature list is frozen. Anything new goes under future work, not into
  the app (Step 21, pre-orders, was the one exception, asked for by the user).

## How to work in this repo

- Plan first and show the plan before writing code for any step.
- Small steps. One feature per session. Database changes only as migration files.
- "Done" = `npm run build` passes, the feature works at phone width, and the step's check passes.
- When fixing a bug: find the cause first, explain it, then change the code.
- Never weaken RLS or move logic out of `place_order()` / `update_order_status()` to make
  something "work".
- Keep this file up to date when a decision changes.
