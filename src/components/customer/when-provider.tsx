"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/icons";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { chipClass } from "@/components/ui/chip";
import { clock, liveChoice, timeSlots, whenLabel } from "@/lib/serve-time";
import { getSavedWhen, getServerSavedWhen, saveWhen, subscribe } from "@/lib/when-store";

type WhenContext = {
  // The chosen time, or null for ASAP. A time that has passed is ASAP.
  when: Date | null;
  // The clock used for "Ready by" times; ticks every 30 seconds.
  now: Date;
  // False until the saved choice has been read in the browser.
  ready: boolean;
  // A time the customer picked that has since passed (so it is ASAP now), to tell them.
  lapsed: Date | null;
  setWhen: (at: Date | null) => void;
  openPicker: () => void;
};

const Ctx = createContext<WhenContext | null>(null);
const LAPSE_NOTE_MS = 6 * 60 * 60_000;

export function useWhen(): WhenContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useWhen must be used inside WhenProvider");
  return ctx;
}

// Shared by every customer screen: when the customer wants their food (ASAP or a time
// later today), and the "When do you want your food?" sheet.
export function WhenProvider({ children }: { children: React.ReactNode }) {
  const saved = useSyncExternalStore(subscribe, getSavedWhen, getServerSavedWhen);
  const [now, setNow] = useState(() => new Date());
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, 30_000);
    const onVisible = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const savedMs = saved ? Date.parse(saved) : null;
  // A chosen time that has passed is ASAP now; keep it for a note unless it passed long ago
  // (e.g. yesterday's choice). Picking ASAP or another time clears it.
  const lapsedMs =
    savedMs !== null && savedMs <= now.getTime() && now.getTime() - savedMs < LAPSE_NOTE_MS ? savedMs : null;
  const lapsed = useMemo(() => (lapsedMs === null ? null : new Date(lapsedMs)), [lapsedMs]);

  const liveMs = liveChoice(savedMs === null ? null : new Date(savedMs), now)?.getTime() ?? null;
  const when = useMemo(() => (liveMs === null ? null : new Date(liveMs)), [liveMs]);

  const setWhen = useCallback((at: Date | null) => {
    saveWhen(at);
    setNow(new Date());
  }, []);
  const openPicker = useCallback(() => setPicking(true), []);
  const closePicker = useCallback(() => setPicking(false), []);

  const value = useMemo(
    () => ({ when, now, ready: saved !== undefined, lapsed, setWhen, openPicker }),
    [when, now, saved, lapsed, setWhen, openPicker],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      {picking && (
        <WhenSheet
          when={when}
          onClose={closePicker}
          onPick={(at) => {
            setWhen(at);
            setPicking(false);
          }}
        />
      )}
    </Ctx.Provider>
  );
}

// "When do you want your food?": ASAP, or a time later today in 15-minute steps.
function WhenSheet({
  when,
  onPick,
  onClose,
}: {
  when: Date | null;
  onPick: (at: Date | null) => void;
  onClose: () => void;
}) {
  const [slots] = useState(() => timeSlots(new Date()));
  const chosen = when?.getTime() ?? null;

  return (
    <BottomSheet open onClose={onClose} title="When do you want your food?">
      <div className="grid gap-5 pt-1 pb-2">
        <button
          type="button"
          aria-pressed={chosen === null}
          onClick={() => onPick(null)}
          className={`flex min-h-[60px] items-center gap-3 rounded-btn border-[1.5px] px-3.5 py-3 text-left ${
            chosen === null ? "border-primary bg-primary-soft" : "border-line bg-surface"
          }`}
        >
          <Icon name="clock" className="h-5 w-5 flex-none text-primary" />
          <span className="min-w-0 flex-1">
            <span className="block font-bold">ASAP</span>
            <span className="block text-[13.5px] text-muted">As soon as the store can make it.</span>
          </span>
          {chosen === null && <Icon name="check" className="h-5 w-5 flex-none text-primary" />}
        </button>

        <fieldset>
          <legend className="text-[15px] font-bold">Later today</legend>
          <p className="mt-0.5 mb-2.5 text-[13px] text-muted">
            We&apos;ll show the stores that can have your order ready by then.
          </p>
          {slots.length ? (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {slots.map((s) => {
                const on = chosen === s.getTime();
                return (
                  <button
                    key={s.getTime()}
                    type="button"
                    aria-pressed={on}
                    data-at={s.toISOString()}
                    onClick={() => onPick(s)}
                    className={chipClass(on, "justify-center px-2")}
                  >
                    {clock(s)}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="rounded-btn bg-bg px-3.5 py-3 text-sm text-muted">
              No more times today. Choose ASAP.
            </p>
          )}
        </fieldset>
      </div>
    </BottomSheet>
  );
}

// Header chip: "ASAP" or "Today 3:00 PM". Opens the sheet.
export function WhenChip({ className = "" }: { className?: string }) {
  const { when, ready, openPicker } = useWhen();
  const label = ready ? whenLabel(when) : "ASAP";
  return (
    <button
      type="button"
      onClick={openPicker}
      aria-label={`Change when you want your food. Now: ${label}`}
      data-testid="when-chip"
      className={`inline-flex min-h-11 flex-none items-center gap-1.5 rounded-full bg-primary-soft py-1.5 pr-3 pl-2.5 text-[13.5px] font-semibold whitespace-nowrap text-primary-dark ${className}`}
    >
      <Icon name="clock" className="h-4 w-4" />
      {label}
      <Icon name="chev" className="h-3.5 w-3.5 rotate-90" />
    </button>
  );
}
