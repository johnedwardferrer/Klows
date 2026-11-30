"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { LogoutButton } from "@/components/logout-button";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Stepper } from "@/components/ui/stepper";
import { SettingRow, Switch } from "@/components/ui/switch";
import { TextAreaField, TextField } from "@/components/ui/text-field";
import { VendorHeader } from "@/components/vendor/vendor-parts";
import { useVendor } from "@/components/vendor/vendor-provider";
import { DAY_NAMES } from "@/lib/vendors";
import {
  MAX_CAPACITY,
  MAX_RANGES_PER_DAY,
  checkStore,
  hoursMessage,
  hoursProblems,
  type FieldErrors,
  type HoursRange,
  type StoreField,
  type StoreInput,
} from "@/lib/vendor-store";
import { OpenSwitchCard } from "../dashboard";
import { saveHours, saveStoreDetails, setDailyCapacity } from "../actions";

const card = "rounded-card bg-surface p-4 shadow-card";

export function StoreSettings({ initialHours }: { initialHours: HoursRange[] }) {
  return (
    <main>
      <VendorHeader title="Store" />
      <div className="grid grid-cols-1 gap-4 px-4 pt-4 pb-6">
        <OpenSwitchCard />
        <CapacityCard />
        <HoursCard initial={initialHours} />
        <DetailsCard />
        <LocationCard />
        <LogoutButton />
      </div>
    </main>
  );
}

// --- Daily order limit ---

function CapacityCard() {
  const { store, patchStore, refresh } = useVendor();
  const [value, setValue] = useState(store.daily_capacity);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const changed = value !== store.daily_capacity;

  async function save() {
    setSaving(true);
    setNote(null);
    try {
      const res = await setDailyCapacity(value);
      if (res.ok) {
        patchStore({ daily_capacity: value });
        setNote({ ok: true, text: "Saved." });
      } else setNote({ ok: false, text: res.message });
    } catch {
      setNote({ ok: false, text: "We couldn't save that. Check your connection and try again." });
    }
    await refresh();
    setSaving(false);
  }

  return (
    <section className={card}>
      <SettingRow
        title="Orders per day"
        text={`The most orders you can take in one day. ${store.orders_today} used today.`}
      >
        <Stepper value={value} min={1} max={MAX_CAPACITY} onChange={setValue} label="orders per day" />
      </SettingRow>
      {changed && (
        <Button block onClick={save} disabled={saving} className="mt-1">
          {saving ? "Saving…" : "Save limit"}
        </Button>
      )}
      {note && (
        <p className={`mt-2 text-[13px] font-semibold ${note.ok ? "text-open-ink" : "text-error-ink"}`} role="status">
          {note.text}
        </p>
      )}
    </section>
  );
}

// --- Opening hours ---

function HoursCard({ initial }: { initial: HoursRange[] }) {
  const { store, refresh } = useVendor();
  const [ranges, setRanges] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const problems = hoursProblems(ranges);
  const changed = JSON.stringify(ranges) !== JSON.stringify(saved);

  const update = (next: HoursRange[]) => {
    setRanges(next);
    setNote(null);
  };

  async function save() {
    if (Object.keys(problems).length) return;
    setSaving(true);
    setNote(null);
    try {
      const res = await saveHours(ranges);
      if (res.ok) {
        setSaved(ranges);
        setNote({ ok: true, text: "Hours saved." });
      } else setNote({ ok: false, text: res.message });
    } catch {
      setNote({ ok: false, text: hoursMessage(undefined) });
    }
    await refresh(); // open_now may have changed
    setSaving(false);
  }

  // Monday first, Sunday last (day_of_week stays 0 = Sunday).
  const days = [1, 2, 3, 4, 5, 6, 0];

  return (
    <section className={card}>
      <h2 className="text-[17px] font-bold">Opening hours</h2>
      <p className="mt-0.5 mb-2 text-[13px] text-muted">
        Customers can order only during these hours, and only while &quot;Taking orders&quot; is on. Times are in
        your store&apos;s time zone ({store.timezone}).
      </p>
      <ul>
        {days.map((day) => {
          const list = ranges.map((r, i) => ({ r, i })).filter(({ r }) => r.day_of_week === day);
          const problem = problems[day];
          return (
            <li key={day} className="border-t border-line py-3 first:border-t-0" data-testid={`hours-day-${day}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">{DAY_NAMES[day]}</span>
                {list.length === 0 && <span className="text-[14px] text-muted">Closed</span>}
              </div>
              {list.map(({ r, i }) => (
                <div key={i} className="mt-2 flex items-center gap-2">
                  <TimeInput
                    label={`${DAY_NAMES[day]} opens`}
                    value={r.opens}
                    onChange={(v) => update(ranges.map((x, j) => (j === i ? { ...x, opens: v } : x)))}
                  />
                  <span className="text-muted" aria-hidden="true">
                    –
                  </span>
                  <TimeInput
                    label={`${DAY_NAMES[day]} closes`}
                    value={r.closes}
                    onChange={(v) => update(ranges.map((x, j) => (j === i ? { ...x, closes: v } : x)))}
                  />
                  <button
                    type="button"
                    aria-label={`Remove ${DAY_NAMES[day]} ${r.opens} to ${r.closes}`}
                    onClick={() => update(ranges.filter((_, j) => j !== i))}
                    className="grid h-11 w-11 flex-none place-items-center rounded-full text-muted active:bg-line"
                  >
                    <Icon name="x" />
                  </button>
                </div>
              ))}
              {problem && <p className="mt-1.5 text-[12.5px] font-semibold text-error-ink">{hoursMessage(problem)}</p>}
              {list.length < MAX_RANGES_PER_DAY && (
                <button
                  type="button"
                  onClick={() => {
                    const last = list.at(-1)?.r;
                    const opens = last ? last.closes : "08:00";
                    const closes = last ? (last.closes < "21:00" ? "21:00" : "23:59") : "17:00";
                    update([...ranges, { day_of_week: day, opens, closes }]);
                  }}
                  className="mt-1 flex min-h-11 items-center gap-1.5 text-[14px] font-semibold text-primary"
                >
                  <Icon name="plus" className="h-4 w-4" />
                  {list.length ? "Add more hours" : "Add hours"}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {changed && (
        <Button block onClick={save} disabled={saving || Object.keys(problems).length > 0} className="mt-2">
          {saving ? "Saving…" : "Save hours"}
        </Button>
      )}
      {note && (
        <p className={`mt-2 text-[13px] font-semibold ${note.ok ? "text-open-ink" : "text-error-ink"}`} role="status">
          {note.text}
        </p>
      )}
    </section>
  );
}

function TimeInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <input
      type="time"
      aria-label={label}
      value={value}
      required
      onChange={(e) => onChange(e.target.value)}
      className="min-h-11 w-full min-w-0 flex-1 rounded-btn border-[1.5px] border-line bg-bg px-2 text-[15px] outline-none focus:border-primary focus:ring-4 focus:ring-primary-soft"
    />
  );
}

// --- Store details ---

function DetailsCard() {
  const { store, refresh } = useVendor();
  const [values, setValues] = useState<StoreInput>({
    name: store.name,
    vendor_type: store.vendor_type ?? "",
    tagline: store.tagline ?? "",
    description: store.description ?? "",
    area: store.area ?? "",
    city: store.city ?? "",
    region: store.region ?? "",
    pickup_address: store.pickup_address ?? "",
    contact_phone: store.contact_phone ?? "",
    offers_pickup: store.offers_pickup,
    offers_delivery: store.offers_delivery,
    delivery_fee: String(store.delivery_fee),
    min_order: String(store.min_order),
    prep_minutes: String(store.prep_minutes),
  });
  const [errors, setErrors] = useState<FieldErrors<StoreField>>({});
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const set = <K extends keyof StoreInput>(key: K, value: StoreInput[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
    setNote(null);
  };
  const field = (key: Exclude<StoreField, "offers_pickup" | "offers_delivery">) => ({
    name: key,
    value: String(values[key]),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(key, e.target.value),
    error: errors[key],
  });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setNote(null);
    const checked = checkStore(values);
    if (!checked.ok) {
      setErrors(checked.errors);
      setNote({ ok: false, text: "Check the fields marked in red." });
      return;
    }
    setSaving(true);
    try {
      const res = await saveStoreDetails(values);
      if (res.ok) setNote({ ok: true, text: "Store details saved." });
      else {
        setErrors(res.errors ?? {});
        setNote({ ok: false, text: res.message });
      }
    } catch {
      setNote({ ok: false, text: "We couldn't save that. Check your connection and try again." });
    }
    await refresh();
    setSaving(false);
  }

  return (
    <form onSubmit={save} noValidate className={`${card} grid grid-cols-1 gap-4`}>
      <h2 className="text-[17px] font-bold">Store details</h2>
      <TextField label="Store name" maxLength={60} {...field("name")} />
      <TextField label="Type of seller" maxLength={40} placeholder="For example: Home kitchen" {...field("vendor_type")} />
      <TextField label="Short line under your name" maxLength={90} {...field("tagline")} />
      <TextAreaField label="About your store" maxLength={300} {...field("description")} />
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Area or neighborhood" maxLength={60} {...field("area")} />
        <TextField label="City" maxLength={60} {...field("city")} />
      </div>
      <TextField label="Region or province" maxLength={60} {...field("region")} />
      <TextField
        label="Contact phone"
        type="tel"
        maxLength={30}
        hint="Customers see it on their order."
        {...field("contact_phone")}
      />

      <div className="-my-1">
        <SettingRow title="Pickup" text="Customers collect the order from you.">
          <Switch checked={values.offers_pickup} onChange={(v) => set("offers_pickup", v)} label="Offer pickup" />
        </SettingRow>
        <SettingRow title="I deliver orders myself" text="You bring the order to the customer.">
          <Switch checked={values.offers_delivery} onChange={(v) => set("offers_delivery", v)} label="Offer delivery" />
        </SettingRow>
        {errors.offers_delivery && (
          <p className="pb-2 text-[12.5px] font-semibold text-error-ink">{errors.offers_delivery}</p>
        )}
      </div>

      {values.offers_pickup && (
        <TextAreaField
          label="Pickup address"
          maxLength={200}
          hint="Customers see the exact address only after you accept their order."
          {...field("pickup_address")}
        />
      )}
      <div className="grid grid-cols-2 gap-3">
        {values.offers_delivery && (
          <TextField label="Delivery fee (₱)" inputMode="decimal" {...field("delivery_fee")} />
        )}
        <TextField label="Minimum order (₱)" inputMode="decimal" {...field("min_order")} />
        <TextField label="Prep time (minutes)" inputMode="numeric" {...field("prep_minutes")} />
      </div>

      {note && (note.ok ? <Notice tone="info">{note.text}</Notice> : <Notice tone="error">{note.text}</Notice>)}
      <Button type="submit" block disabled={saving}>
        {saving ? "Saving…" : "Save store details"}
      </Button>
    </form>
  );
}

// --- Location (read-only in Milestone 1) ---

function LocationCard() {
  const { store } = useVendor();
  const place = [store.area, store.city, store.region].filter(Boolean).join(", ");
  return (
    <section className={card}>
      <h2 className="mb-3 text-[17px] font-bold">Location</h2>
      <dl className="grid gap-2.5 text-[15px]">
        <Row label="Area">{place || "Not set"}</Row>
        <Row label="Map pin">
          {store.lat.toFixed(5)}, {store.lng.toFixed(5)}
        </Row>
        <Row label="Time zone">{store.timezone}</Row>
        <Row label="Country">{store.country_code}</Row>
      </dl>
      <p className="mt-3 text-[13px] text-muted">
        Customers see your spot on the map rounded to about 100 m. Moving your map pin from the app is coming in a
        later version.
      </p>
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[100px_1fr] gap-2.5">
      <dt className="text-[13.5px] font-medium text-muted">{label}</dt>
      <dd className="min-w-0 font-semibold [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}
