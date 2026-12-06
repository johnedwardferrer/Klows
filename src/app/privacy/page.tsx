import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Brand } from "@/components/brand";
import { PRIVACY_CONTACT, PRIVACY_VERSION } from "@/lib/privacy";

export const metadata: Metadata = { title: "Privacy Notice · Klows" };

// Step 18: the Privacy Notice (Data Privacy Act of 2012, RA 10173). Open to everyone
// (logged in or not). Every line here matches what the code and database actually store;
// when that changes, update this page and PRIVACY_VERSION (src/lib/privacy.ts), and every
// account is asked to review and accept it again.

function versionLabel(version: string) {
  const [y, m, d] = version.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-PH", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-card bg-surface p-4 shadow-card">
      <h2 className="text-lg font-bold">{title}</h2>
      <div className="mt-2 grid gap-2 text-[14.5px] leading-relaxed">{children}</div>
    </section>
  );
}

function List({ items }: { items: ReactNode[] }) {
  return (
    <ul className="grid list-disc gap-1.5 pl-5">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

export default function PrivacyPage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col">
      <header className="border-b border-line bg-surface px-4 py-2">
        <Link href="/" className="inline-flex min-h-11 items-center" aria-label="Klows home">
          <Brand />
        </Link>
      </header>

      <div className="grid gap-4 px-4 pt-6 pb-10">
        <div>
          <h1 className="text-[26px] leading-tight font-bold tracking-tight">Privacy Notice</h1>
          <p className="mt-1 text-[14px] text-muted">Version of {versionLabel(PRIVACY_VERSION)}</p>
          <p className="mt-3 text-[15px] leading-relaxed">
            Klows is an app for ordering food from local home cooks, home bakers and food sellers.
            It is made by the {PRIVACY_CONTACT.name}. This notice explains what Klows keeps about
            you, why, who sees it, how long it is kept and how to delete your account, as the Data
            Privacy Act of 2012 (Republic Act No. 10173) requires.
          </p>
        </div>

        <Section title="What Klows keeps">
          <p className="font-semibold">Everyone</p>
          <List
            items={[
              "Your email address and password. The password is stored only in a scrambled form (a hash) that nobody can read back.",
              "Your name, mobile number and, if you add one, your address.",
              "Whether you use Klows to order food or to sell food.",
              "When you agreed to this notice, and which version.",
              "Whether you confirmed your email address, and when.",
            ]}
          />
          <p className="font-semibold">Customers</p>
          <List
            items={[
              "Your orders: the store, the food and options, prices, pickup or delivery, the time you want it (and whether it was a pre-order), your note and each status change.",
              "For delivery orders: the delivery address and the delivery spot (from your GPS or a pin you put on the map).",
              "Your reviews: the stars, your comment and your name shown as first name and surname initial (for example \"Juan D.\").",
              "The stores you save as favorites.",
            ]}
          />
          <p className="font-semibold">Vendors</p>
          <List
            items={[
              "Your store: its name, type, description, area, city, country and time zone, the exact map pin, pickup address and contact phone.",
              "Opening hours, food, prices, options and food photos, your daily order limit, your delivery area and your \"Sold outside Klows\" counts.",
              "Your replies to reviews.",
              "The customers you block from your store, and the order you blocked them from.",
            ]}
          />
          <p className="font-semibold">Also</p>
          <List
            items={[
              "Chat messages inside an order.",
              "Your notifications in the app.",
              "If you turn on phone notifications: for each phone, the address your browser's push service gives for it and the keys that lock the message so only that phone can read it. Nothing else about the phone.",
              "Reports you send about a store, review, order or person.",
            ]}
          />
          <p>
            <span className="font-semibold">Your location.</span> Klows uses your GPS location (only
            if you allow it) or a spot you pick on the map to find stores near you. It stays on your
            phone and is not saved by Klows, except as the delivery spot of a delivery order.
          </p>
          <p>
            <span className="font-semibold">Saved only on your phone</span> (in the browser): your
            cart, your chosen location, the time you want your food, your Browse filters, the new
            order sound setting and whether you turned on phone notifications on that phone.
          </p>
          <p>
            <span className="font-semibold">Phone notifications</span> are off until you tap
            &quot;Turn on notifications&quot; (customers in Account, vendors in the Store tab). Klows
            then sends each new notification&apos;s title and text, locked so only your phone can
            read it, through your browser&apos;s push service (Google for Chrome and Android, Apple
            for iPhone, Mozilla for Firefox, Microsoft for Edge). Logging out, or &quot;Turn off
            notifications&quot;, stops them on that phone.
          </p>
          <p>
            <span className="font-semibold">Security check.</span> The log-in, sign-up and &quot;Send
            the link again&quot; forms use Cloudflare Turnstile to tell people from bots. Cloudflare
            sees your internet address and some details about your browser and device for this check
            only; Klows doesn&apos;t keep them. When you sign up, Klows sends you one email with a link
            to confirm your address.
          </p>
          <p>
            Klows has no payments (cash only), no ads and doesn&apos;t sell or share your details for
            advertising.
          </p>
        </Section>

        <Section title="Why">
          <List
            items={[
              "To create your account and log you in.",
              "To show stores and food near you.",
              "To send your order to the store, and the store's updates to you.",
              "So the customer and the store can reach each other about an order (chat, and the phone number after the store accepts).",
              "To show ratings and reviews.",
              "To keep Klows safe: to check reports and stop fake accounts, spam and abuse (the security check, email confirmation, a limit of 2 orders waiting for a store at a time, and stores blocking a customer).",
            ]}
          />
        </Section>

        <Section title="Who sees what">
          <List
            items={[
              "The store you order from sees your name and your order. It sees your phone number and delivery address or spot only after it accepts the order.",
              "Anyone logged in can see a store's public details: its name, type, description, area and city, contact phone, hours, food, prices and rating.",
              "Customers see a store's location only roughly: the map shows a spot 100 to 200 m from the real pin. They see the pickup address only after the store accepts their order.",
              "Anyone logged in can read reviews: the stars, the comment, the short name (\"Juan D.\") and the store's reply.",
              "Only the customer and the store of an order can read its chat.",
              "If a store blocks you, only that store sees it; you can't place new orders there. The store can unblock you at any time.",
              "Only you see your favorites. Stores never see who saved them, and customers never see how many orders or favorites a store has.",
              "The Klows admin (the project team) sees reports and the details needed to check them: the reported store, review, order or account.",
              "Our service providers store and run the app for us: Supabase (database, login and photo storage, in Singapore) and Vercel (website hosting). Map pictures come from OpenStreetMap, which sees your internet address and the part of the map you look at. Cloudflare runs the security check. The confirmation email is sent through Google's Gmail from " + PRIVACY_CONTACT.email + ".",
            ]}
          />
        </Section>

        <Section title="How long it is kept">
          <List
            items={[
              "Your account details: until you delete your account.",
              "Orders, reviews and chat messages: kept for the records of both the customer and the store. A chat closes 24 hours after the order ends, but its messages stay.",
              "A store's block: until the store unblocks you, or either account is deleted.",
              "Notifications and favorites: until you delete your account. A phone's notification address: until you turn notifications off, log out on that phone, the push service says it no longer works, or you delete your account.",
              "Reports and the admin's actions: kept as Klows' safety records.",
              "Our providers keep short technical logs (such as internet address and time of each request) to run and protect the service.",
            ]}
          />
        </Section>

        <Section title="Deleting your account">
          <p>
            Go to <span className="font-semibold">Account</span> and tap{" "}
            <span className="font-semibold">Delete my account</span>, then enter your password. You
            can&apos;t delete it while you have orders that aren&apos;t finished yet: finish or
            cancel them first.
          </p>
          <List
            items={[
              "Removed: your name, phone number, address, email and login, your favorites, notifications and phone notification addresses, blocks involving you, and the delivery address, spot and note on your orders.",
              "Your past orders stay for the other side's records, shown as \"Deleted user\" with no personal details. Your star ratings stay, without your comment. Your chat messages are replaced by \"Message removed\".",
              "For a vendor: the store is removed from the map and lists, with its food, photos, hours, pin, pickup address and phone. Customers' past orders keep only the store's name. Your replies to reviews are removed.",
            ]}
          />
        </Section>

        <Section title="Your rights">
          <p>Under the Data Privacy Act, you have the right to:</p>
          <List
            items={[
              "be told how your data is used (this notice);",
              "see your data and get a copy of it;",
              "correct it (you can change your name, phone and address in Account);",
              "object to its use, and have it deleted or blocked;",
              "be paid for damages if your data is misused;",
              <>
                file a complaint with the National Privacy Commission (
                <a href="https://privacy.gov.ph" className="font-semibold text-primary underline">
                  privacy.gov.ph
                </a>
                ).
              </>,
            ]}
          />
        </Section>

        <Section title="Contact us">
          <p>
            For a copy of your data, a correction you can&apos;t make yourself, or any question about
            privacy, contact the {PRIVACY_CONTACT.name}:{" "}
            <a href={`mailto:${PRIVACY_CONTACT.email}`} className="font-semibold break-all text-primary underline">
              {PRIVACY_CONTACT.email}
            </a>
            .
          </p>
          <p>
            When this notice changes, Klows asks you to review and accept it again the next time you
            use the app.
          </p>
        </Section>

        <p className="text-center">
          <Link href="/" className="inline-flex min-h-11 items-center font-semibold text-primary">
            Back to Klows
          </Link>
        </p>
      </div>
    </main>
  );
}
