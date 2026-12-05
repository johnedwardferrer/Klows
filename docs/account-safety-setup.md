# Account safety: setup by hand (Step 20)

The code for Step 20 works with these settings on or off. Nothing changes for users until you
turn them on in Supabase (part 5). Do the parts in this order. Each switch is easy to turn
off again (part 7).

In these steps, `<your domain>` means your production Vercel domain, without `https://`
and without a `/` at the end, e.g. `klows.vercel.app`.

## 1. Gmail app password (klows.thesis@gmail.com)

Supabase sends the "Confirm your email" messages through this Gmail account.

1. On a computer, log in to Google as **klows.thesis@gmail.com** and open
   <https://myaccount.google.com/security>.
2. Under **How you sign in to Google**, open **2-Step Verification** and turn it on (Google
   asks for a phone number). App passwords exist only when this is on.
3. Open <https://myaccount.google.com/apppasswords>. For **App name** type `Klows Supabase`,
   then tap **Create**.
4. Google shows a 16-letter password once (4 groups of 4). Copy it right away (without the
   spaces). Don't save it in the repo or in `.env.local`: it only goes into Supabase (part 2).
   If you lose it, delete it on the same page and create a new one.

## 2. Supabase: send email through Gmail

In the Supabase dashboard, open the **Klows** project.

1. **Authentication → Emails**, tab **SMTP Settings**. Turn on **Enable custom SMTP**.
2. Fill in:
   - **Sender email address:** `klows.thesis@gmail.com`
   - **Sender name:** `Klows`
   - **Host:** `smtp.gmail.com`
   - **Port number:** `465`
   - **Minimum interval per user:** leave the default (60 seconds)
   - **Username:** `klows.thesis@gmail.com`
   - **Password:** the app password from part 1
3. **Save changes**.
4. **Authentication → Rate Limits**: check **Rate limit for sending emails** (30 per hour is
   fine for the thesis; Gmail allows about 500 a day).

## 3. Supabase: the confirmation email and the site address

1. **Authentication → URL Configuration**: **Site URL** = `https://<your domain>` (no `/` at
   the end). Save. The link in the email uses it.
2. **Authentication → Emails**, tab **Templates**, open **Confirm signup**.
   - **Subject:** `Confirm your Klows account`
   - **Body** (replace everything; keep `{{ .SiteURL }}` and `{{ .TokenHash }}` exactly as
     written):

     ```html
     <h2>Confirm your Klows account</h2>
     <p>Tap the button to confirm your email address and log in to Klows.</p>
     <p><a href="{{ .SiteURL }}/confirm-email?token_hash={{ .TokenHash }}&type=email">Confirm my email</a></p>
     <p>The link works once, for 1 hour. If you didn't sign up for Klows, ignore this email.</p>
     ```
3. **Save changes**.
4. **Authentication → Sign In / Providers → Email**: **Email OTP Expiration** should be
   `3600` (1 hour, the default), as the email says.

The link opens the Klows page **Confirm your email**, where the person taps **Confirm my
email**. Klows uses the link only when the button is tapped, not when the page opens,
because some mail apps open links by themselves to scan them.

## 4. Cloudflare Turnstile (the security check)

1. Open <https://dash.cloudflare.com> and log in, or make a free account
   (klows.thesis@gmail.com is fine). You don't need to add a website or domain to Cloudflare.
2. In the left menu open **Turnstile** (it may be under **Application security**), then
   **Add widget**.
3. Fill in:
   - **Widget name:** `Klows`
   - **Hostnames:** add `<your domain>`, then add `localhost`. Add only these two.
   - **Widget mode:** **Managed**
   - **Pre-clearance:** **No**
4. **Create**. Cloudflare shows a **Site key** (public) and a **Secret key**. Keep that page
   open.
5. **Vercel**: Project → **Settings → Environment Variables** → add
   `NEXT_PUBLIC_TURNSTILE_SITE_KEY` = the **Site key**. Use the normal (non-sensitive) type,
   like the other `NEXT_PUBLIC_` variables, and choose **Production** only. Preview links use
   other domains, which Cloudflare refuses, so they get no security check.
6. **Redeploy** production (Deployments → the latest → ⋯ → **Redeploy**). `NEXT_PUBLIC_`
   values are read when the app is built, so the redeploy is needed.
7. Add the same line to `.env.local` on your PC (`NEXT_PUBLIC_TURNSTILE_SITE_KEY=<site key>`),
   by hand. Don't run `vercel env pull` or `vercel link`: they overwrite `.env.local`.
8. Check: open `https://<your domain>/login` on your phone. A small Cloudflare box appears
   above **Log in** and turns into a tick by itself (sometimes after one tap). **Log in**
   stays off until it does. Logging in still works (Supabase doesn't check the token yet).

The **Secret key** goes ONLY into Supabase (part 5), never into Vercel, `.env.local` or the
repo.

## 5. Turn both on in Supabase (after part 4 is live)

Do this only after the redeploy in part 4 shows the security check on the live site.
Otherwise nobody can log in.

1. **Authentication → Attack Protection**: turn on **Enable Captcha protection**. Choose
   **Cloudflare Turnstile** as the provider, paste the **Secret key**, **Save changes**.
2. **Authentication → Sign In / Providers**: under **Email** (or **User Signups**), turn on
   **Confirm email**. **Save**.

## 6. Check it

1. On your phone, open `https://<your domain>/signup` and sign up with a real email address
   you can open (not a `@klows.test` one). After **Create account** you see **Check your
   email** with your address.
2. The email "Confirm your Klows account" arrives from Klows (check spam). Tap **Confirm my
   email**, then **Confirm my email** on the Klows page. You are logged in (customer → Home,
   vendor → Set up your store).
3. Tap the same link again: "This link has expired or was already used."
4. Log out and log in again: the security check, then Home.
5. Seeded demo accounts (`@klows.test`) log in as before (they are already confirmed); they
   only see the security check.
6. Tell Claude, or run the tests yourself (they say "CAPTCHA ON, Confirm email ON" at the
   top): `npm run test:auth` (with the app running), then the other `npm run test:*`.

## 7. Turning them off again (e.g. for the demo)

Supabase → **Authentication → Sign In / Providers**: **Confirm email** off. Then
**Authentication → Attack Protection**: **Enable Captcha protection** off. Nothing else:
the security check box can stay on the site (Supabase then ignores its token), and new
sign-ups log in right away, as before. Turn them on again the same way (part 5).

If you ever change the Turnstile keys, change both places: the site key in Vercel (then
redeploy) and the secret key in Supabase.
