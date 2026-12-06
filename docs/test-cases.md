# Klows — test cases

One test case per feature (TC-48 to TC-50, phone notifications, added 2026-12-06 with Step 15b; TC-51 to TC-55, account safety, added 2026-12-06 with Step 20; TC-56 and TC-57, pre-orders, added 2026-12-07 with Step 21). Each has steps, the expected result, and a Pass/Fail result with
the date for each browser:

- **Android**: Chrome on a real Android phone, on the Vercel link. Fill in by hand (Pass or
  Fail and the date) while doing the run; write what went wrong under "Notes".
- **Desktop**: Chrome on a computer (1280 × 800). Run 2026-12-03 by a scripted Chrome
  (headless, DevTools protocol) against a production build (`next start`), which taps through
  each case and checks the result on screen and in the database. It used its own
  throwaway accounts and a throwaway store (`@klows-guidetest.test`, deleted afterwards);
  the seeded demo accounts were only browsed (`customer@`, `lorna@`), never changed.
  The same run at phone size (360 px) made the screenshots in `docs/user-guide.md`.

The database rules behind these screens also have their own automated tests
(`npm run test:*`, see CLAUDE.md).

## Account and access

| ID | Test | Steps | Expected result | Android | Desktop |
|---|---|---|---|---|---|
| TC-01 | Landing page | Open Klows logged out. | Sign up and Log in buttons; "Stores shown are made-up examples"; Privacy Notice and Photo credits links. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-02 | Sign up needs consent | Sign up as a customer; try without ticking "I agree to the Privacy Notice", then tick it and Create account. | Without the tick the form isn't sent. With it, Home opens; the consent time and version are saved. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-03 | Log in by role | Log in as a customer, a vendor and the admin. | Customer → Home, vendor → Dashboard, admin → Klows admin. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-04 | Pages for other roles are blocked | As a customer, open /vendor and /admin. | Sent back to Home. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-05 | Edit account details | Account → change the mobile number → Save details. | The new number is saved. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-06 | Change password | Account → Change password with a wrong current password, then the right one. | Wrong one: "Your current password is wrong." Right one: the new password works and this phone stays logged in. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-46 | Unknown page | Open /no-such-page-here logged out, then logged in. | Logged out: the login page. Logged in: "We couldn't find that page" with a way back. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |

## Finding food (customer)

| ID | Test | Steps | Expected result | Android | Desktop |
|---|---|---|---|---|---|
| TC-07 | Home | Log in as a customer, open Home. | Location label ("CvSU Imus" by default), store lists incl. "Nearest to you"; no sideways scrolling. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-08 | Use my location (GPS) | Tap "Use my location", allow location. | The label says "Your current location" with a GPS tag; lists use that spot. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-09 | Search | Browse → search "adobo" (Food). | Matching food is listed. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-10 | Distance filter | Browse → Filters → Distance 1 km, then 20 km. | 1 km shows fewer stores than 20 km. The filter sheet opens and closes. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-11 | Budget ("Spend up to") | Browse → Food → Spend up to ₱100. | Only food at ₱100 or less; a "₱100" chip shows. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-12 | Map | Browse → Map, distance 5 km. | Store markers and the distance circle around you. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-13 | Storefront | Open Ate Lorna's store. | Status, rating, menu with "Best seller" tags, Reviews section. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-14 | Order for a later time | Checkout → When do you want it? → Change → pick a time later today → Place order. | The order is saved with that time; customer and vendor both see "For …". | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |

## Ordering (customer)

| ID | Test | Steps | Expected result | Android | Desktop |
|---|---|---|---|---|---|
| TC-15 | Product options | Open Iced Coffee → Size Large (+₱20), Add-ons Extra shot (+₱25) → Add to cart. | Size starts on Regular; the price goes ₱60 → ₱105; the item is added with its options. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-16 | Food from two stores | With food from one store in the cart, tap + at another store → Cart → Check out the first store. | No question; the bar says "2 stores"; the cart shows each store as its own card ("Order 1 of 2") with its own subtotal and "Check out this order"; checkout shows only that store; after placing it, the other store's food stays. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-05 (scripted, up to checkout) |
| TC-17 | Cart and checkout | Add 2 × Chicken Adobo (₱95) + the Iced Coffee → Cart → Checkout → Pickup → Place order. | Cart shows the options and ₱295; Place order gives an order number and opens the order. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-18 | Delivery area | Pin a spot 11 km from a store that delivers within 3 km → Checkout. | Seller delivery is greyed out: "Doesn't deliver to your location…". Back inside the area it can be chosen. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-19 | Live order status | Keep the order open while the vendor taps Accept. | "Accepted" appears without reloading; the pickup address shows. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-20 | Cancel while waiting | On a waiting (pending) order tap Cancel order and confirm. | The order is cancelled. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-21 | Rate an order | On a completed order: 5 stars, a comment, Send review. | "Your review" shows; the review is on the storefront. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-22 | Favorites | Tap the heart on a store → Account → Favorites. | The heart fills; the store is in Favorites. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-23 | Order chat | Customer sends a message; vendor answers. | Each side gets the other's message live; "Seen" under the read message. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-24 | Notifications | After the vendor accepts, open the bell → Mark all as read. | "… accepted your order." is listed; no unread count afterwards. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |

## Vendor

| ID | Test | Steps | Expected result | Android | Desktop |
|---|---|---|---|---|---|
| TC-25 | Set up your store | Log in as a vendor with no store. | "Set up your store" opens (no tabs). | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-26 | New order arrives | Customer places an order while the vendor's Dashboard is open. | The order shows on the Dashboard and in Orders. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-27 | Accept and finish an order | Accept order → Start preparing → Ready for pickup → Mark as completed. | Customer phone hidden before Accept and shown after; the order ends completed. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-28 | Decline with a reason | Decline order → No capacity left → Decline order. | The order is declined; the customer sees the reason. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-29 | Products and options editor | Products → open Iced Coffee. | The product list and the Options card (Size, Large) show. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-30 | Taking orders switch | Store tab → turn Taking orders off, then on. | Off: the storefront says closed. On again: it can take orders. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-31 | Overnight opening hours | Store tab → remove Tuesday's hours, set Monday 5:00 PM – 6:00 AM → Save hours → reload. | No red error; "Closes 6 AM on Tuesday"; Tuesday says "Until 6 AM (from Monday)"; saved as Mon 17:00–23:59 + Tue 00:00–06:00; after a reload still one row. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-32 | Sold outside Klows | Dashboard → + on Sold outside Klows. | The count becomes 1. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-33 | Reply to a review | Dashboard → Reviews → Reply → Send reply. | The reply shows under the review; "Needs reply" is 0. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-34 | Insights | Ate Lorna → Dashboard → Insights. | Sales (today / 7 / 30 days), orders per day, top items, busiest hours. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-35 | New order sound switch | Store tab → New order sound off → reload → on. | On by default; stays off after a reload (saved on this phone). | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |

## Reports and admin

| ID | Test | Steps | Expected result | Android | Desktop |
|---|---|---|---|---|---|
| TC-36 | Report a store | Storefront → Report this store → Spam → Send report; then again. | "Thanks, we'll look into it."; the second time: already reported. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-37 | Admin sees reports | Log in as the admin. | Klows admin opens; the new report is listed. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-38 | Suspend a store | Open the report → Suspend store → confirm; then Unsuspend store. | Suspended: "This store isn't available". Unsuspended: the store is back. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-39 | Hide a review | Vendor reports a review (Abusive); admin → Hide review → confirm. | The review is gone from the storefront; its writer sees "Hidden by Klows". | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-40 | Suspend an account | Vendor reports an order (No-show); admin → Suspend the customer's account. | The customer sees only "Your account is suspended" on every page. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |

## Privacy and photos

| ID | Test | Steps | Expected result | Android | Desktop |
|---|---|---|---|---|---|
| TC-41 | Privacy Notice | Open /privacy logged out. | The notice and the contact (klowsapp@gmail.com) show. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-42 | Consent screen | Log in with an account that never accepted the notice. | "Review and accept the Privacy Notice"; after Accept and continue, Home opens. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-43 | Delete blocked by an active order | With an unfinished order, Account → Delete my account. | "You have 1 order that isn't finished yet…" and no form. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-44 | Delete my account | A new account with no orders → Delete my account → password → Delete my account; then log in again. | "Your account was deleted"; the old login no longer works. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-45 | Photos and credits | Open a storefront and /credits. | Product photos show; /credits lists each photo with its author and licence. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |
| TC-47 | No page errors | Every screen above. | No crash or script error on any page; no sideways scrolling at 360 px (phone). | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-03 |

## Phone notifications (Step 15b)

| ID | Test | Steps | Expected result | Android | Desktop |
|---|---|---|---|---|---|
| TC-48 | New order alert with Klows closed | Vendor phone: Store → Turn on notifications → Allow, then close Klows. Customer phone: place an order at that store. Tap the alert. | Within a few seconds the vendor phone shows "New order #…" as a phone notification; tapping it opens that order. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-06 (scripted Chrome, 360 px: a real push through Google's push service was received and shown, with the order's link; sent by `/api/push` directly because the Vault secrets aren't set locally) |
| TC-49 | Log out stops alerts | On a phone with notifications on, Log out; place an order for that account from another phone. | No phone notification on the logged-out phone. Logging in again with the same account turns them back on. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-06 (scripted: the subscription is removed on Log out and saved again after logging in) |
| TC-50 | iPhone | On an iPhone in Safari, open Account (or the Store tab). Then Share → Add to Home Screen, open Klows from the icon, Turn on notifications. | In Safari: "On iPhone: tap Share, then Add to Home Screen…" and no button. From the Home Screen (iOS 16.4+): the button works and alerts arrive. | ☐ Pass ☐ Fail<br>Date: | Safari message checked 2026-12-06 (scripted, iPhone user agent); the Home Screen part needs a real iPhone |

## Account safety (Step 20)

Needs the settings in `docs/account-safety-setup.md` (TC-51 to TC-53 with both Supabase
switches on). TC-54 and TC-55 work either way.

| ID | Test | Steps | Expected result | Android | Desktop |
|---|---|---|---|---|---|
| TC-51 | Security check | Open Log in and Sign up. | A Cloudflare security box above the button; the button stays off until it shows a tick, then logging in works. Without a token Supabase refuses: "The security check didn't work. Try it again." | ☐ Pass ☐ Fail<br>Date: | Widget part Pass 2026-12-06 (scripted Chrome, 360 px, Cloudflare's always-pass test key: the box loads, compact at 360 px, the button turns on after it, login works). The refusal needs CAPTCHA on in Supabase (`test:auth` checks it then) |
| TC-52 | Confirm your email | Sign up with a real email address. Open the email, tap the link, then **Confirm my email**. Tap the link again. | "Check your email" with the address; the email "Confirm your Klows account" arrives; the button logs you in (customer → Home, vendor → Set up your store). The second time: "This link has expired or was already used." | ☐ Pass ☐ Fail<br>Date: | Klows part Pass 2026-12-06 (scripted, with a link made by the admin API: the page only shows the button, the button confirms and opens Home; a used link is refused in `test:auth`). The real email needs the Gmail setup |
| TC-53 | Log in before confirming | Sign up, don't open the email, Log in. Tap **Send the link again**, then **Send the link again** on the next screen. | "Please confirm your email first…" with "Send the link again"; a new email arrives. | ☐ Pass ☐ Fail<br>Date: | Not run (needs Confirm email on) |
| TC-54 | 2 pending orders at most | As a customer, place orders at 2 stores (both still waiting), then try a third (any store). Cancel one and try again. | The third: "You already have 2 orders waiting for a store to accept…", nothing saved. After cancelling one, it goes through. The cart note with several stores mentions the limit. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-06 (scripted, 360 px: the cart note, checkout shows the message, no third order saved; more in `test:safety`) |
| TC-55 | Block and unblock a customer | Vendor: open an order → **Block this customer** → **Block customer**. Customer: order from that store again, and from another store. Vendor: Store → Your account → **Blocked customers** → **Unblock**. | Vendor sees "You blocked this customer". The customer gets "… isn't taking orders from you" at that store only; other stores work; the open order can still be accepted. After Unblock the customer can order there again. | ☐ Pass ☐ Fail<br>Date: | Pass 2026-12-06 (scripted, 360 px: block sheet, still blocked after a reload, BLOCKED_BY_STORE, Blocked customers list, Unblock) |

## Pre-orders (Step 21)

Needs a store that is switched on but outside its hours and opens again later today (e.g.
in the morning before a daytime store opens, or in the afternoon before a night store opens).

| ID | Test | Steps | Expected result | Android | Desktop |
|---|---|---|---|---|---|
| TC-56 | Pre-order while the store is closed | Customer: open the store (pill "Opens 10:00 AM" + "Pre-order") → + on a food → Cart → Checkout. With ASAP, then Change → a time later today → Place order. | ASAP: "… opens at 10:00 AM. Pick a time later today to pre-order" and Place order stays off. With a time: "This is a pre-order…"; after Place order: "Pre-order for 12:00 PM. The store will confirm when they open at 10:00 AM." A time before opening + prep time is refused as too soon. | ☐ Pass ☐ Fail<br>Date: | ☐ Pass ☐ Fail<br>Date: |
| TC-57 | Vendor sees a pre-order | Vendor of that store: open the bell, the Orders tab and the order. | The notification ends "Pre-order · For 12:00 PM"; the order card and the order page show a "Pre-order" tag next to "For 12:00 PM"; Accept works while the store is outside its hours. | ☐ Pass ☐ Fail<br>Date: | ☐ Pass ☐ Fail<br>Date: |

## Notes

- Desktop: every case passed on 2026-12-03 (the run above). Earlier runs that night, and what
  they showed:
  - TC-14 at 11:58 PM: "No more times today. Choose ASAP." The picker only offers times later
    the same day (every 15 minutes), so after 11:45 PM there are none. Expected; run TC-14
    before 11:45 PM.
  - One run: TC-27 (and the cases after it that needed that order) failed because requests from
    the test PC to Supabase timed out (the app server's 10-second limit). The order page showed
    "We couldn't load this order" with "Try again", as designed. The next run passed.
- Android:
