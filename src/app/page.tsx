import Link from "next/link";
import { Brand } from "@/components/brand";

const features = [
  {
    emoji: "📍",
    title: "Find vendors near you",
    text: "Home cooks, bakers and snack sellers within 10 km, nearest first.",
  },
  {
    emoji: "🛍️",
    title: "Order for pickup or delivery",
    text: "Pick it up yourself or let the seller deliver. Pay in cash.",
  },
  {
    emoji: "⏱️",
    title: "Track your order",
    text: "See when your order is accepted, being prepared and ready.",
  },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col">
      <header className="bg-primary px-5 pt-10 pb-12 text-white sm:rounded-b-3xl">
        <Brand />
        <h1 className="mt-8 text-3xl leading-tight font-extrabold tracking-tight">
          Home-cooked food from your neighbors in Imus
        </h1>
        <p className="mt-3 text-base text-white/80">
          Order from local home cooks, home bakers and street-food sellers in
          Imus, Cavite.
        </p>
      </header>

      <section aria-label="How Klows works" className="-mt-6 px-4">
        <ul className="flex flex-col gap-3">
          {features.map((f) => (
            <li
              key={f.title}
              className="flex items-start gap-3 rounded-2xl border border-line bg-white p-4 shadow-sm"
            >
              <span
                aria-hidden="true"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-green-soft text-xl"
              >
                {f.emoji}
              </span>
              <div>
                <h2 className="text-base font-bold">{f.title}</h2>
                <p className="mt-0.5 text-sm text-muted">{f.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Get started" className="mt-6 grid gap-3 px-4">
        <Link
          href="/signup"
          className="flex min-h-[50px] items-center justify-center rounded-[14px] bg-accent px-5 text-base font-bold text-ink"
        >
          Create account
        </Link>
        <Link
          href="/login"
          className="flex min-h-[50px] items-center justify-center rounded-[14px] bg-white px-5 text-base font-bold text-primary shadow-[inset_0_0_0_1.5px_var(--color-primary)]"
        >
          Log in
        </Link>
      </section>

      <footer className="mt-auto px-5 pt-10 pb-8 text-center text-sm text-muted">
        Cash only · Imus, Cavite
      </footer>
    </main>
  );
}
