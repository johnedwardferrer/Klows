"use client";

import { useState } from "react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { SettingRow, Switch } from "@/components/ui/switch";
import { TextField } from "@/components/ui/text-field";
import {
  BUDGET_PRESETS,
  DEFAULT_FILTERS,
  RADII_KM,
  SORTS,
  checkCustomBudget,
  type BrowseFilters,
} from "@/lib/browse-filters";
import { formatPrice } from "@/lib/format";

const isPreset = (n: number | null) => n !== null && (BUDGET_PRESETS as readonly number[]).includes(n);

// Bottom sheet with every Browse filter. Changes stay in a draft until Apply.
// Render it only while open (so each opening starts from the current filters).
export function FilterSheet({
  filters,
  onApply,
  onClose,
}: {
  filters: BrowseFilters;
  onApply: (next: BrowseFilters) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(filters);
  const [custom, setCustom] = useState(filters.max !== null && !isPreset(filters.max));
  const [customText, setCustomText] = useState(custom && filters.max !== null ? String(filters.max) : "");
  const [customError, setCustomError] = useState("");

  const set = (changes: Partial<BrowseFilters>) => setDraft((d) => ({ ...d, ...changes }));

  function apply() {
    if (custom) {
      const r = checkCustomBudget(customText);
      if ("error" in r) {
        setCustomError(r.error);
        return;
      }
      onApply({ ...draft, max: r.value });
    } else {
      onApply(draft);
    }
  }

  function reset() {
    setCustom(false);
    setCustomText("");
    setCustomError("");
    onApply(DEFAULT_FILTERS);
  }

  return (
    <BottomSheet
      open
      onClose={onClose}
      title="Filters"
      footer={
        <div className="grid grid-cols-[1fr_2fr] gap-2.5">
          <Button variant="neutral" onClick={reset}>
            Reset
          </Button>
          <Button onClick={apply}>Apply</Button>
        </div>
      }
    >
      <div className="grid gap-5 pt-1 pb-4">
        <fieldset>
          <legend className="mb-2.5 text-[15px] font-bold">Sort by</legend>
          <div className="flex flex-wrap gap-2">
            {SORTS.map((s) => (
              <Chip key={s.id} on={draft.sort === s.id} onClick={() => set({ sort: s.id })}>
                {s.label}
              </Chip>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-2.5 text-[15px] font-bold">Distance</legend>
          <div className="flex flex-wrap gap-2">
            {RADII_KM.map((km) => (
              <Chip key={km} on={draft.km === km} onClick={() => set({ km })}>
                {km} km
              </Chip>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-[15px] font-bold">Spend up to</legend>
          <p className="mt-0.5 mb-2.5 text-[13px] text-muted">Shows food and stores that fit your budget.</p>
          <div className="flex flex-wrap gap-2">
            {BUDGET_PRESETS.map((n) => (
              <Chip
                key={n}
                on={!custom && draft.max === n}
                onClick={() => {
                  setCustom(false);
                  setCustomError("");
                  set({ max: n });
                }}
              >
                <span className="sr-only">Spend up to </span>
                {formatPrice(n)}
              </Chip>
            ))}
            <Chip
              on={!custom && draft.max === null}
              onClick={() => {
                setCustom(false);
                setCustomError("");
                set({ max: null });
              }}
            >
              Any
            </Chip>
            <Chip on={custom} onClick={() => setCustom(true)}>
              Custom
            </Chip>
          </div>
          {custom && (
            <div className="mt-3">
              <TextField
                label="Spend up to (₱)"
                name="custom-budget"
                inputMode="numeric"
                autoComplete="off"
                placeholder="150"
                autoFocus
                value={customText}
                error={customError}
                hint="Whole pesos, like 150."
                onChange={(e) => {
                  setCustomText(e.target.value);
                  setCustomError("");
                }}
                onKeyDown={(e) => e.key === "Enter" && apply()}
              />
            </div>
          )}
        </fieldset>

        <div className="-my-2">
          <SettingRow
            title="Can serve my time"
            text="Stores that can't have your order ready by your chosen time go in a separate list."
          >
            <Switch label="Can serve my time" checked={draft.serve} onChange={(serve) => set({ serve })} />
          </SettingRow>
          <SettingRow title="4 stars and up" text="Only stores rated 4.0 or more. New stores aren't rated yet.">
            <Switch label="4 stars and up" checked={draft.stars4} onChange={(stars4) => set({ stars4 })} />
          </SettingRow>
          <SettingRow title="Open now" text="Only stores taking orders right now.">
            <Switch label="Open now" checked={draft.open} onChange={(open) => set({ open })} />
          </SettingRow>
          <SettingRow title="Delivers to you" text="Only stores that deliver to your location.">
            <Switch label="Delivers to you" checked={draft.delivery} onChange={(delivery) => set({ delivery })} />
          </SettingRow>
        </div>
      </div>
    </BottomSheet>
  );
}
