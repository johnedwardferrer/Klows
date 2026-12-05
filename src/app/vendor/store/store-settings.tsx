"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { LogoutButton } from "@/components/logout-button";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Stepper } from "@/components/ui/stepper";
import { DeliveryRadiusField } from "@/components/vendor/delivery-radius";
import { SettingRow, Switch } from "@/components/ui/switch";
import { TextAreaField, TextField } from "@/components/ui/text-field";
import { HoursEditor } from "@/components/vendor/hours-editor";
import { PinPickerSheet } from "@/components/vendor/pin-picker";
import { PlaceLine, type Place } from "@/components/vendor/place-picker";
import { VendorHeader } from "@/components/vendor/vendor-parts";
import { useNotifications } from "@/components/notifications/notification-provider";
import { PushCard } from "@/components/notifications/push-card";
import { useVendor } from "@/components/vendor/vendor-provider";
import {
  MAX_CAPACITY,
  checkStore,
  hoursMessage,
  hoursProblems,
  type FieldErrors,
  type HoursRange,
  type StoreField,
  type StoreInput,
} from "@/lib/vendor-store";
import { OpenSwitchCard } from "../dashboard";
import { saveHours, saveLocation, saveStoreDetails, setDailyCapacity } from "../actions";

const card = "rounded-card bg-surface p-4 shadow-card";

export function StoreSettings({ initialHours }: { initialHours: HoursRange[] }) {
  return (
    <main>
      <VendorHeader title="Store" />
      <div className="grid grid-cols-1 gap-4 px-4 pt-4 pb-6">
        <OpenSwitchCard />
        <SoundCard />
        <PushCard text="Get new orders and messages on this phone even when Klows is closed." />
        <CapacityCard />
        <HoursCard initial={initialHours} />
        <DetailsCard />
        <LocationCard />
        <AccountLink />
        <LogoutButton />
      </div>
    </main>
  );
}

// --- New order sound (Step 15): saved on this phone ---

function SoundCard() {
  const { soundOn, setSoundOn } = useNotifications();
  return (
    <section className={`${card} py-1`}>
      <SettingRow
        title="New order sound"
        text="A beep on this phone when a new order comes in. Android phones also vibrate."
      >
        <Switch checked={soundOn} onChange={setSoundOn} label="New order sound" />
      </SettingRow>
    </section>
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

  return (
    <section className={card}>
      <h2 className="text-[17px] font-bold">Opening hours</h2>
      <p className="mt-0.5 mb-2 text-[13px] text-muted">
        Customers can order only during these hours, and only while &quot;Taking orders&quot; is on. Times are in
        your store&apos;s time zone ({store.timezone}).
      </p>
      <HoursEditor ranges={ranges} onChange={update} />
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
    delivery_radius_km: store.delivery_radius_km,
  });
  const [errors, setErrors] = useState<FieldErrors<StoreField>>({});
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const set = <K extends keyof StoreInput>(key: K, value: StoreInput[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
    setNote(null);
  };
  const field = (key: Exclude<StoreField, "offers_pickup" | "offers_delivery" | "delivery_radius_km">) => ({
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
      {values.offers_delivery && (
        <DeliveryRadiusField
          value={values.delivery_radius_km}
          onChange={(km) => set("delivery_radius_km", km)}
          error={errors.delivery_radius_km}
        />
      )}

      {note && (note.ok ? <Notice tone="info">{note.text}</Notice> : <Notice tone="error">{note.text}</Notice>)}
      <Button type="submit" block disabled={saving}>
        {saving ? "Saving…" : "Save store details"}
      </Button>
    </form>
  );
}

// --- Location (Step 13: map pin, country and time zone) ---

function LocationCard() {
  const { store, patchStore, refresh } = useVendor();
  const [pin, setPin] = useState({ lat: store.lat, lng: store.lng });
  const [place, setPlace] = useState<Place>({ timezone: store.timezone, country_code: store.country_code });
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const area = [store.area, store.city, store.region].filter(Boolean).join(", ");
  const changed =
    pin.lat !== store.lat ||
    pin.lng !== store.lng ||
    place.timezone !== store.timezone ||
    place.country_code !== store.country_code;

  async function save() {
    setSaving(true);
    setNote(null);
    try {
      const res = await saveLocation({ ...pin, ...place });
      if (res.ok) {
        patchStore({ ...pin, ...place });
        setNote({ ok: true, text: "Location saved." });
      } else setNote({ ok: false, text: res.message });
    } catch {
      setNote({ ok: false, text: "We couldn't save that. Check your connection and try again." });
    }
    await refresh(); // a new time zone can change open_now and "today"
    setSaving(false);
  }

  return (
    <section className={card} data-testid="location-card">
      <h2 className="mb-1 text-[17px] font-bold">Location</h2>
      <dl className="grid gap-2.5 text-[15px]">
        <Row label="Area">{area || "Not set"}</Row>
        <Row label="Map pin">
          <span data-testid="pin-coords">
            {pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}
          </span>
        </Row>
      </dl>
      <Button type="button" variant="secondary" block className="mt-3" onClick={() => setPicking(true)}>
        <Icon name="pin" className="h-[18px] w-[18px]" />
        Change location
      </Button>
      <div className="mt-3 border-t border-line pt-1">
        <PlaceLine
          value={place}
          onChange={(p) => {
            setPlace(p);
            setNote(null);
          }}
        />
      </div>
      <p className="mt-1 text-[13px] text-muted">
        Customers see your spot on the map rounded to about 100 m. Your opening hours follow this time zone.
      </p>
      {changed && (
        <Button block onClick={save} disabled={saving} className="mt-3">
          {saving ? "Saving…" : "Save location"}
        </Button>
      )}
      {note && (
        <p className={`mt-2 text-[13px] font-semibold ${note.ok ? "text-open-ink" : "text-error-ink"}`} role="status">
          {note.text}
        </p>
      )}
      <PinPickerSheet
        open={picking}
        initial={pin}
        onClose={() => setPicking(false)}
        onDone={(p) => {
          setPin({ lat: Math.round(p.lat * 1e6) / 1e6, lng: Math.round(p.lng * 1e6) / 1e6 });
          setPicking(false);
          setNote(null);
        }}
      />
    </section>
  );
}

// --- Your account (Step 13) ---

function AccountLink() {
  return (
    <Link
      href="/vendor/account"
      className={`${card} flex min-h-[60px] items-center gap-3 py-3 font-semibold`}
      data-testid="account-link"
    >
      <Icon name="user" />
      <span className="min-w-0 flex-1">
        Your account
        <span className="block text-[13px] font-normal text-muted">Name, phone, password, privacy, delete account</span>
      </span>
      <Icon name="chev" className="h-5 w-5 text-muted" />
    </Link>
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
