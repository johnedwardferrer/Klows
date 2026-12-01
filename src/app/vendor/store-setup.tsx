"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Stepper } from "@/components/ui/stepper";
import { DeliveryRadiusField } from "@/components/vendor/delivery-radius";
import { SettingRow, Switch } from "@/components/ui/switch";
import { TextAreaField, TextField } from "@/components/ui/text-field";
import { HoursEditor } from "@/components/vendor/hours-editor";
import { PinPickerSheet } from "@/components/vendor/pin-picker";
import { PlaceLine, type Place } from "@/components/vendor/place-picker";
import { DEFAULT_COUNTRY, DEFAULT_TIMEZONE, phoneDefaults } from "@/lib/place";
import {
  MAX_CAPACITY,
  STARTER_HOURS,
  checkNewStore,
  type FieldErrors,
  type HoursRange,
  type NewStoreField,
  type StoreInput,
} from "@/lib/vendor-store";
import { createStore } from "./actions";

const card = "rounded-card bg-surface p-4 shadow-card";

// The phone's time zone and country, read once in the browser (null on the server, so the
// first render matches and Asia/Manila / Philippines show until the phone is read).
let phonePlace: Place | null = null;
function readPhonePlace(): Place {
  if (!phonePlace) {
    let tz: string | undefined;
    try {
      tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch {
      tz = undefined;
    }
    phonePlace = phoneDefaults(tz, navigator.languages?.length ? navigator.languages : [navigator.language]);
  }
  return phonePlace;
}
const noSubscribe = () => () => {};
const SERVER_PLACE: Place = { timezone: DEFAULT_TIMEZONE, country_code: DEFAULT_COUNTRY };

type Point = { lat: number; lng: number };

// "Set up your store" (Step 13): what a vendor account with no store sees instead of the
// tabs. create_my_store() makes the store ("Taking orders" off) and its hours together,
// then the dashboard opens with a "what's next" note.
export function StoreSetup() {
  const router = useRouter();
  const suggested = useSyncExternalStore(noSubscribe, readPhonePlace, () => SERVER_PLACE);
  const [chosenPlace, setChosenPlace] = useState<Place | null>(null);
  const place = chosenPlace ?? suggested;

  const [values, setValues] = useState<StoreInput>({
    name: "",
    vendor_type: "",
    tagline: "",
    description: "",
    area: "",
    city: "",
    region: "",
    pickup_address: "",
    contact_phone: "",
    offers_pickup: true,
    offers_delivery: false,
    delivery_fee: "0",
    min_order: "0",
    prep_minutes: "30",
    delivery_radius_km: 3,
  });
  const [capacity, setCapacity] = useState(10);
  const [hours, setHours] = useState<HoursRange[]>(STARTER_HOURS);
  const [pin, setPin] = useState<Point | null>(null);
  const [picking, setPicking] = useState(false);
  const [errors, setErrors] = useState<FieldErrors<NewStoreField>>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const clear = (key: NewStoreField) => {
    setErrors((e) => ({ ...e, [key]: undefined }));
    setProblem(null);
  };
  const set = <K extends keyof StoreInput>(key: K, value: StoreInput[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    clear(key);
  };
  const field = (key: Exclude<keyof StoreInput, "offers_pickup" | "offers_delivery" | "delivery_radius_km">) => ({
    name: key,
    value: String(values[key]),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(key, e.target.value),
    error: errors[key],
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setProblem(null);
    const input = { ...values, daily_capacity: capacity, lat: pin?.lat ?? null, lng: pin?.lng ?? null, ...place, hours };
    const checked = checkNewStore(input);
    if (!checked.ok) {
      setErrors(checked.errors);
      setProblem("Check the fields marked in red.");
      return;
    }
    setSaving(true);
    try {
      const res = await createStore(input);
      if (res.ok) {
        router.replace("/vendor?welcome=1");
        router.refresh();
        return; // keep "Creating…" until the dashboard shows
      }
      setErrors(res.errors ?? {});
      setProblem(res.message);
    } catch {
      setProblem("We couldn't create your store. Check your connection and try again.");
    }
    setSaving(false);
  }

  return (
    <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-4 px-4 pt-4 pb-6" data-testid="store-setup">
      <div>
        <h1 className="text-[22px] leading-tight font-bold">Set up your store</h1>
        <p className="mt-1 text-[14px] text-muted">
          Tell customers about your store. You can change all of this later in the Store tab.
        </p>
      </div>

      <section className={`${card} grid grid-cols-1 gap-4`}>
        <h2 className="text-[17px] font-bold">Your store</h2>
        <TextField label="Store name" maxLength={60} {...field("name")} />
        <TextField label="Type of seller" maxLength={40} placeholder="For example: Home kitchen" {...field("vendor_type")} />
        <TextAreaField label="About your store" maxLength={300} {...field("description")} />
        <TextField
          label="Contact phone"
          type="tel"
          maxLength={30}
          hint="Customers see it on their order."
          {...field("contact_phone")}
        />
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Area or neighborhood" maxLength={60} {...field("area")} />
          <TextField label="City" maxLength={60} {...field("city")} />
        </div>
      </section>

      <section className={card} data-testid="setup-location">
        <h2 className="text-[17px] font-bold">Location</h2>
        <p className="mt-0.5 mb-3 text-[13px] text-muted">
          Nearby customers find you by this spot. They see it rounded to about 100 m.
        </p>
        {pin ? (
          <p className="mb-3 flex items-center gap-2 text-[15px] font-semibold" data-testid="pin-set">
            <Icon name="check" className="h-5 w-5 text-open" />
            Spot set ({pin.lat.toFixed(5)}, {pin.lng.toFixed(5)})
          </p>
        ) : null}
        <Button
          type="button"
          variant={pin ? "secondary" : "primary"}
          block
          onClick={() => setPicking(true)}
          data-testid="set-location"
        >
          <Icon name="pin" className="h-[18px] w-[18px]" />
          {pin ? "Change spot on map" : "Set your spot on the map"}
        </Button>
        {errors.location && <p className="mt-1.5 text-[12.5px] font-semibold text-error-ink">{errors.location}</p>}
        <div className="mt-3 border-t border-line pt-1">
          <PlaceLine
            value={place}
            error={errors.place}
            onChange={(p) => {
              setChosenPlace(p);
              clear("place");
            }}
          />
        </div>
      </section>

      <section className={`${card} grid grid-cols-1 gap-4`}>
        <h2 className="text-[17px] font-bold">Pickup and delivery</h2>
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
          {values.offers_delivery && <TextField label="Delivery fee (₱)" inputMode="decimal" {...field("delivery_fee")} />}
          <TextField label="Minimum order (₱)" inputMode="decimal" {...field("min_order")} />
        </div>
        {values.offers_delivery && (
          <DeliveryRadiusField
            value={values.delivery_radius_km}
            onChange={(km) => set("delivery_radius_km", km)}
            error={errors.delivery_radius_km}
          />
        )}
      </section>

      <section className={`${card} grid grid-cols-1 gap-2`}>
        <h2 className="text-[17px] font-bold">Orders</h2>
        <TextField
          label="Prep time (minutes)"
          inputMode="numeric"
          hint="How long you usually need to make an order."
          {...field("prep_minutes")}
        />
        <SettingRow title="Orders per day" text="The most orders you can take in one day.">
          <Stepper
            value={capacity}
            min={1}
            max={MAX_CAPACITY}
            onChange={(v) => {
              setCapacity(v);
              clear("daily_capacity");
            }}
            label="orders per day"
          />
        </SettingRow>
        {errors.daily_capacity && <p className="text-[12.5px] font-semibold text-error-ink">{errors.daily_capacity}</p>}
      </section>

      <section className={card}>
        <h2 className="text-[17px] font-bold">Opening hours</h2>
        <p className="mt-0.5 mb-2 text-[13px] text-muted">
          Customers can order only during these hours, and only while &quot;Taking orders&quot; is on.
        </p>
        <HoursEditor
          ranges={hours}
          onChange={(next) => {
            setHours(next);
            clear("hours");
          }}
        />
        {errors.hours && <p className="mt-1 text-[12.5px] font-semibold text-error-ink">{errors.hours}</p>}
      </section>

      {problem && <Notice tone="error">{problem}</Notice>}
      <Button type="submit" block disabled={saving} data-testid="create-store">
        {saving ? "Creating your store…" : "Create my store"}
      </Button>

      <PinPickerSheet
        open={picking}
        initial={pin}
        onClose={() => setPicking(false)}
        onDone={(p) => {
          setPin({ lat: Math.round(p.lat * 1e6) / 1e6, lng: Math.round(p.lng * 1e6) / 1e6 });
          setPicking(false);
          clear("location");
        }}
      />
    </form>
  );
}
