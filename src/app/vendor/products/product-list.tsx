"use client";

import Link from "next/link";
import { useState } from "react";
import { FoodArt } from "@/components/food-art";
import { Icon } from "@/components/icons";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/notice";
import { Switch } from "@/components/ui/switch";
import { VendorHeader } from "@/components/vendor/vendor-parts";
import { categoryOf } from "@/lib/categories";
import { formatPrice } from "@/lib/format";
import type { Product } from "@/lib/vendors";
import { setProductAvailable } from "../actions";

export function ProductList({ initial }: { initial: Product[] }) {
  const [products, setProducts] = useState(initial);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function toggle(p: Product, available: boolean) {
    setSaving(p.id);
    setError("");
    const set = (v: boolean) => setProducts((list) => list.map((x) => (x.id === p.id ? { ...x, is_available: v } : x)));
    set(available);
    try {
      const res = await setProductAvailable(p.id, available);
      if (!res.ok) {
        set(!available);
        setError(res.message);
      }
    } catch {
      set(!available);
      setError("We couldn't change that. Check your connection and try again.");
    }
    setSaving(null);
  }

  const addButton = (
    <Link href="/vendor/products/new" className={buttonClass("primary", "min-h-11 px-4 text-[15px]")}>
      <Icon name="plus" className="h-[18px] w-[18px]" />
      Add product
    </Link>
  );

  return (
    <main>
      <VendorHeader title="Products" />
      <div className="px-4 pt-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-[19px] font-bold">
            Products <span className="font-semibold text-muted">{products.length}</span>
          </h2>
          {addButton}
        </div>
        {error && (
          <div className="mb-3">
            <Notice tone="error">{error}</Notice>
          </div>
        )}
        {products.length === 0 ? (
          <EmptyState emoji="🍽️" tone="yellow" title="No products yet">
            Add your first product so customers can order from you.
          </EmptyState>
        ) : (
          <ul className="overflow-hidden rounded-card bg-surface shadow-card">
            {products.map((p) => {
              const cat = categoryOf(p.category);
              return (
                <li key={p.id} className="flex items-center gap-3 p-3 [&+&]:border-t [&+&]:border-line" data-testid="vendor-product">
                  <FoodArt
                    emoji={p.emoji}
                    tone={cat?.tone ?? "mint"}
                    photoUrl={p.photo_url}
                    dim={!p.is_available}
                    className="w-16"
                  />
                  <div className="min-w-0 flex-1">
                    <div className={`line-clamp-2 leading-snug font-semibold ${p.is_available ? "" : "text-muted"}`}>{p.name}</div>
                    <div className="text-[13px] text-muted">
                      {cat?.name ?? p.category}
                      {p.popular && " · Popular"}
                      {p.has_options && " · Options"}
                    </div>
                    {p.is_available && p.options_blocked && (
                      <div className="text-[12.5px] font-semibold text-busy-ink">
                        No {p.options_blocked.toLowerCase()} available: customers can&apos;t order it
                      </div>
                    )}
                    <div className="mt-0.5 flex items-center gap-2">
                      <span className="font-bold">{formatPrice(p.price)}</span>
                      <Link
                        href={`/vendor/products/${p.id}`}
                        className="flex min-h-11 items-center gap-1 px-2 text-[14px] font-semibold text-primary"
                        aria-label={`Edit ${p.name}`}
                      >
                        <Icon name="edit" className="h-4 w-4" />
                        Edit
                      </Link>
                    </div>
                  </div>
                  <div className="grid justify-items-center">
                    <Switch
                      checked={p.is_available}
                      onChange={(v) => toggle(p, v)}
                      disabled={saving === p.id}
                      label={`${p.name} available`}
                    />
                    <span className="text-[11.5px] font-semibold text-muted">
                      {p.is_available ? "Available" : "Unavailable"}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
