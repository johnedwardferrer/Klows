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
    <BottomSheet open onClose={onClose} title="Filters">
      <div className="grid gap-6 pt-2 pb-2">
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
                Within {km} km
              </Chip>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-[15px] font-bold">Spend up to</legend>
          <p className="mt-0.5 mb-2.5 text-[13px] text-muted">
            How much you want to spend. Shows food at or under this price, and stores you can
            order from with it.
          </p>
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

        <div className="-my-3.5">
          <SettingRow title="Open now" text="Only stores taking orders right now.">
            <Switch label="Open now" checked={draft.open} onChange={(open) => set({ open })} />
          </SettingRow>
          <SettingRow title="Offers delivery" text="Only stores that can deliver to you.">
            <Switch label="Offers delivery" checked={draft.delivery} onChange={(delivery) => set({ delivery })} />
          </SettingRow>
        </div>
      </div>

      <div className="sticky bottom-0 -mx-[18px] -mb-[calc(20px+env(safe-area-inset-bottom))] grid grid-cols-[1fr_2fr] gap-2.5 border-t border-line bg-surface px-[18px] pt-3 pb-[calc(20px+env(safe-area-inset-bottom))]">
        <Button variant="neutral" onClick={reset}>
          Reset
        </Button>
        <Button onClick={apply}>Apply</Button>
      </div>
    </BottomSheet>
  );
}
