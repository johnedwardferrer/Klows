"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { formatPrice } from "@/lib/format";
import { useCart } from "./cart-provider";

// Pages that show the sticky mango "View cart" bar when the cart has food.
const SHOW_ON = ["/home", "/browse", "/store/"];

// Sticky "View cart" bar above the tab bar (prototype .cartbar). Mango, like the "+" buttons.
export function CartBar() {
  const pathname = usePathname();
  const params = useSearchParams();
  const { count, subtotal, carts } = useCart();

  const onPage = SHOW_ON.some((p) => (p.endsWith("/") ? pathname.startsWith(p) : pathname === p));
  // The Browse map fills the screen; the bar would cover it.
  const onMap = pathname === "/browse" && params.get("view") === "map";
  if (!count || !onPage || onMap) return null;

  return (
    <>
      {/* Space so the bar never covers the end of the page. */}
      <div aria-hidden="true" className="h-[72px]" />
      <div className="fixed inset-x-0 bottom-[calc(63px+env(safe-area-inset-bottom))] z-[950] px-3 pb-2.5">
        <Link
          href="/cart"
          className="mx-auto flex min-h-[54px] max-w-(--app-w) items-center gap-3 rounded-card bg-accent px-3.5 font-bold text-on-accent shadow-raised transition hover:brightness-95 active:scale-[.99]"
        >
          <span className="grid h-8 min-w-8 place-items-center rounded-full bg-on-accent px-2 text-[14px] text-accent tabular-nums">
            {count}
          </span>
          <span className="flex-1">View cart</span>
          {/* Several stores are several orders: no single total. */}
          <span className="tabular-nums">{carts.length > 1 ? `${carts.length} stores` : formatPrice(subtotal)}</span>
        </Link>
      </div>
    </>
  );
}
