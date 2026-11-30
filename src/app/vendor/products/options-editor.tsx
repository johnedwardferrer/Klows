"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Stepper } from "@/components/ui/stepper";
import { SettingRow, Switch } from "@/components/ui/switch";
import { TextField } from "@/components/ui/text-field";
import { formatPrice } from "@/lib/format";
import {
  MAX_GROUPS,
  MAX_NAME,
  MAX_OPTIONS,
  checkGroup,
  groupSummary,
  move,
  parseExtra,
  type GroupDraft,
  type GroupErrors,
  type OptionDraft,
} from "@/lib/product-options";

// The "Options" card of the product editor (Step 10b): option groups such as Size, Sugar
// level or Add-ons. Groups are edited in a sheet; nothing is saved until the product's
// "Save" button (saveProduct() -> set_product_options()).

const SMALL_BTN =
  "grid h-11 w-11 flex-none place-items-center rounded-full text-muted active:bg-line disabled:opacity-30";

function MoveButtons({ index, count, label, onMove }: { index: number; count: number; label: string; onMove: (d: -1 | 1) => void }) {
  return (
    <>
      <button type="button" className={SMALL_BTN} disabled={index === 0} aria-label={`Move ${label} up`} onClick={() => onMove(-1)}>
        <Icon name="chev" className="h-5 w-5 -rotate-90" />
      </button>
      <button
        type="button"
        className={SMALL_BTN}
        disabled={index === count - 1}
        aria-label={`Move ${label} down`}
        onClick={() => onMove(1)}
      >
        <Icon name="chev" className="h-5 w-5 rotate-90" />
      </button>
    </>
  );
}

const NEW_GROUP: GroupDraft = {
  name: "",
  kind: "one",
  required: true,
  max_choices: 1,
  options: [{ name: "", extra_price: "", is_available: true }],
};

export function OptionsEditor({ groups, onChange }: { groups: GroupDraft[]; onChange: (groups: GroupDraft[]) => void }) {
  // The group open in the sheet: its index (-1 = a new group) and the draft being edited.
  const [editing, setEditing] = useState<{ index: number; draft: GroupDraft } | null>(null);

  return (
    <section className="grid min-w-0 gap-3 rounded-card bg-surface p-4 shadow-card" data-testid="options-editor">
      <div>
        <h2 className="text-[17px] font-bold">Options</h2>
        <p className="text-[13px] text-muted">
          Sizes, sugar level, add-ons. Customers choose them before adding the food to their cart.
        </p>
      </div>

      {groups.length > 0 && (
        <ul className="min-w-0 divide-y divide-line rounded-btn bg-bg">
          {groups.map((g, i) => {
            const off = g.options.filter((o) => !o.is_available).length;
            return (
              <li key={g.id ?? `new-${i}`} className="flex items-center gap-1 py-1 pr-1 pl-3.5">
                <button
                  type="button"
                  onClick={() => setEditing({ index: i, draft: structuredClone(g) })}
                  className="min-h-11 w-0 min-w-0 flex-1 py-1.5 text-left"
                  aria-label={`Edit ${g.name}`}
                >
                  <div className="truncate font-semibold">{g.name}</div>
                  <div className="text-[12.5px] text-muted">{groupSummary(g)}</div>
                  <div className="truncate text-[12.5px] text-muted">
                    {g.options.map((o) => o.name).join(", ")}
                  </div>
                  {off > 0 && (
                    <div className="text-[12.5px] font-semibold text-busy-ink">
                      {off === g.options.length
                        ? g.required
                          ? "None available: customers can't order this food"
                          : "None available"
                        : `${off} not available`}
                    </div>
                  )}
                </button>
                <MoveButtons index={i} count={groups.length} label={g.name} onMove={(d) => onChange(move(groups, i, d))} />
              </li>
            );
          })}
        </ul>
      )}

      <Button
        type="button"
        variant="secondary"
        block
        disabled={groups.length >= MAX_GROUPS}
        onClick={() => setEditing({ index: -1, draft: structuredClone(NEW_GROUP) })}
      >
        <Icon name="plus" className="h-5 w-5" />
        Add option group
      </Button>
      {groups.length >= MAX_GROUPS && (
        <p className="text-[12.5px] text-muted">A product can have up to {MAX_GROUPS} option groups.</p>
      )}

      {editing && (
        <GroupSheet
          key={editing.index}
          initial={editing.draft}
          isNew={editing.index === -1}
          otherNames={groups.filter((_, i) => i !== editing.index).map((g) => g.name.trim().toLowerCase())}
          onClose={() => setEditing(null)}
          onDone={(draft) => {
            onChange(editing.index === -1 ? [...groups, draft] : groups.map((g, i) => (i === editing.index ? draft : g)));
            setEditing(null);
          }}
          onRemove={() => {
            onChange(groups.filter((_, i) => i !== editing.index));
            setEditing(null);
          }}
        />
      )}
    </section>
  );
}

function GroupSheet({
  initial,
  isNew,
  otherNames,
  onClose,
  onDone,
  onRemove,
}: {
  initial: GroupDraft;
  isNew: boolean;
  otherNames: string[];
  onClose: () => void;
  onDone: (g: GroupDraft) => void;
  onRemove: () => void;
}) {
  const [g, setG] = useState<GroupDraft>(initial);
  const [errors, setErrors] = useState<GroupErrors>({});
  const [confirmRemove, setConfirmRemove] = useState(false);

  const set = (patch: Partial<GroupDraft>) => setG((x) => ({ ...x, ...patch }));
  const setOption = (i: number, patch: Partial<OptionDraft>) => {
    setG((x) => ({ ...x, options: x.options.map((o, n) => (n === i ? { ...o, ...patch } : o)) }));
    setErrors((e) => {
      const rows = { ...(e.rows ?? {}) };
      delete rows[i];
      return { ...e, rows };
    });
  };
  const maxLimit = Math.max(1, Math.min(MAX_OPTIONS, g.options.length));

  function done() {
    const draft = { ...g, max_choices: Math.min(g.max_choices, maxLimit) };
    const r = checkGroup(draft);
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    if (otherNames.includes(r.value.name.toLowerCase())) {
      setErrors({ name: "Another group already has this name." });
      return;
    }
    onDone({ ...draft, name: r.value.name });
  }

  return (
    <BottomSheet
      open
      onClose={onClose}
      title={isNew ? "Add option group" : "Edit option group"}
      footer={
        confirmRemove ? (
          <div className="grid gap-2">
            <p className="text-[14px] text-muted">Remove &quot;{g.name || "this group"}&quot; and its options?</p>
            <div className="grid grid-cols-2 gap-2.5">
              <Button type="button" variant="neutral" onClick={() => setConfirmRemove(false)}>
                Keep it
              </Button>
              <Button type="button" onClick={onRemove}>
                Remove group
              </Button>
            </div>
          </div>
        ) : (
          <div className={`grid gap-2.5 ${isNew ? "" : "grid-cols-[auto_1fr]"}`}>
            {!isNew && (
              <Button type="button" variant="neutral" onClick={() => setConfirmRemove(true)} aria-label="Remove group">
                <Icon name="trash" className="h-5 w-5" />
              </Button>
            )}
            <Button type="button" onClick={done}>
              {isNew ? "Add group" : "Done"}
            </Button>
          </div>
        )
      }
    >
      <div className="grid gap-4 pt-1 pb-4">
        <TextField
          label="Group name"
          name="group-name"
          value={g.name}
          maxLength={MAX_NAME}
          placeholder="For example: Size, Sugar level, Add-ons"
          onChange={(e) => {
            set({ name: e.target.value });
            setErrors((x) => ({ ...x, name: undefined }));
          }}
          error={errors.name}
        />

        <fieldset>
          <legend className="mb-1.5 text-[13.5px] font-semibold">Customers can</legend>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ["one", "Choose one", "Like a size"],
                ["many", "Choose several", "Like add-ons"],
              ] as const
            ).map(([kind, title, text]) => (
              <label
                key={kind}
                className={`flex min-h-[60px] cursor-pointer flex-col justify-center rounded-btn px-3 py-2 ring-[1.5px] ring-inset ${
                  g.kind === kind ? "bg-primary-soft ring-primary" : "ring-line"
                }`}
              >
                <input
                  type="radio"
                  name="group-kind"
                  className="sr-only"
                  checked={g.kind === kind}
                  onChange={() => set({ kind })}
                />
                <span className="font-semibold">{title}</span>
                <span className="text-[12.5px] text-muted">{text}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="rounded-btn bg-bg px-3.5">
          <SettingRow
            title="Required"
            text={g.required ? "Customers must choose before adding to cart." : "Customers may skip it."}
          >
            <Switch checked={g.required} onChange={(v) => set({ required: v })} label="Required" />
          </SettingRow>
          {g.kind === "many" && (
            <SettingRow title="Max choices" text="How many they may pick.">
              <Stepper
                value={Math.min(g.max_choices, maxLimit)}
                min={1}
                max={maxLimit}
                label="max choices"
                onChange={(v) => {
                  set({ max_choices: v });
                  setErrors((x) => ({ ...x, max: undefined }));
                }}
              />
            </SettingRow>
          )}
        </div>
        {errors.max && <p className="text-[12.5px] font-semibold text-error-ink">{errors.max}</p>}

        <div>
          <h3 className="mb-1.5 text-[13.5px] font-semibold">Options</h3>
          <ul className="grid gap-2.5">
            {g.options.map((o, i) => {
              const extra = parseExtra(o.extra_price);
              return (
                <li key={o.id ?? `new-${i}`} className="rounded-btn bg-bg p-3" data-testid="option-row">
                  <div className="grid grid-cols-[1fr_96px] gap-2">
                    <input
                      aria-label={`Option ${i + 1} name`}
                      value={o.name}
                      maxLength={MAX_NAME}
                      placeholder={i === 0 ? "For example: Regular" : "Option name"}
                      onChange={(e) => setOption(i, { name: e.target.value })}
                      className="min-h-11 w-full min-w-0 rounded-btn border-[1.5px] border-line bg-surface px-3 text-base outline-none focus:border-primary focus:ring-4 focus:ring-primary-soft"
                    />
                    <input
                      aria-label={`Option ${i + 1} extra price`}
                      value={o.extra_price}
                      inputMode="decimal"
                      placeholder="+₱0"
                      onChange={(e) => setOption(i, { extra_price: e.target.value })}
                      className="min-h-11 w-full min-w-0 rounded-btn border-[1.5px] border-line bg-surface px-3 text-base outline-none focus:border-primary focus:ring-4 focus:ring-primary-soft"
                    />
                  </div>
                  <div className="mt-1 flex items-center gap-1">
                    <Switch
                      checked={o.is_available}
                      onChange={(v) => setOption(i, { is_available: v })}
                      label={`${o.name || `Option ${i + 1}`} available`}
                    />
                    <span className={`min-w-0 flex-1 text-[13px] ${o.is_available ? "text-muted" : "font-semibold text-busy-ink"}`}>
                      {o.is_available ? "Available" : "Not available"}
                      {extra !== null && extra > 0 && ` · +${formatPrice(extra)}`}
                    </span>
                    <MoveButtons
                      index={i}
                      count={g.options.length}
                      label={o.name || `option ${i + 1}`}
                      onMove={(d) => setG((x) => ({ ...x, options: move(x.options, i, d) }))}
                    />
                    <button
                      type="button"
                      className={SMALL_BTN}
                      disabled={g.options.length <= 1}
                      aria-label={`Remove ${o.name || `option ${i + 1}`}`}
                      onClick={() => {
                        setG((x) => ({ ...x, options: x.options.filter((_, n) => n !== i) }));
                        setErrors((e) => ({ ...e, rows: {} }));
                      }}
                    >
                      <Icon name="trash" className="h-5 w-5" />
                    </button>
                  </div>
                  {errors.rows?.[i] && <p className="mt-1 text-[12.5px] font-semibold text-error-ink">{errors.rows[i]}</p>}
                </li>
              );
            })}
          </ul>
          {errors.options && <p className="mt-1.5 text-[12.5px] font-semibold text-error-ink">{errors.options}</p>}
          <Button
            type="button"
            variant="secondary"
            block
            className="mt-2.5"
            disabled={g.options.length >= MAX_OPTIONS}
            onClick={() => {
              setG((x) => ({ ...x, options: [...x.options, { name: "", extra_price: "", is_available: true }] }));
              setErrors((e) => ({ ...e, options: undefined }));
            }}
          >
            <Icon name="plus" className="h-5 w-5" />
            Add option
          </Button>
          <p className="mt-1.5 text-[12.5px] text-muted">
            Extra price is added to the product&apos;s price. Leave it empty for no extra.
          </p>
        </div>
      </div>
    </BottomSheet>
  );
}
