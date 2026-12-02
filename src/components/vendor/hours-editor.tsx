"use client";

import { Icon } from "@/components/icons";
import { formatTime } from "@/lib/format";
import { DAY_NAMES } from "@/lib/vendors";
import {
  MAX_RANGES_PER_DAY,
  hoursMessage,
  hoursProblems,
  isOvernight,
  joinOvernight,
  splitOvernight,
  type HoursRange,
} from "@/lib/vendor-store";

// The weekly hours list (Monday first), up to 4 time ranges per day. Used by the Store
// tab's "Opening hours" card and by "Set up your store". Problems show under each day.
// `ranges` are the stored same-day ranges; a row may be overnight (5:00 PM – 6:00 AM): it is
// shown as one row and handed back as two ranges (splitOvernight / joinOvernight).
export function HoursEditor({ ranges, onChange }: { ranges: HoursRange[]; onChange: (next: HoursRange[]) => void }) {
  const problems = hoursProblems(ranges);
  const rows = joinOvernight(ranges);
  const emit = (next: HoursRange[]) => onChange(splitOvernight(next));
  // Monday first, Sunday last (day_of_week stays 0 = Sunday).
  const days = [1, 2, 3, 4, 5, 6, 0];

  return (
    <ul>
      {days.map((day) => {
        const list = rows.map((r, i) => ({ r, i })).filter(({ r }) => r.day_of_week === day);
        const problem = problems[day];
        const prev = (day + 6) % 7;
        // Last night's overnight row still runs into this morning.
        const carried = rows.find((r) => r.day_of_week === prev && isOvernight(r) && r.closes.slice(0, 5) !== "00:00");
        return (
          <li key={day} className="border-t border-line py-3 first:border-t-0" data-testid={`hours-day-${day}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">{DAY_NAMES[day]}</span>
              {list.length === 0 && (
                <span className="text-[14px] text-muted">
                  {carried ? `Until ${formatTime(carried.closes)} (from ${DAY_NAMES[prev]})` : "Closed"}
                </span>
              )}
            </div>
            {list.map(({ r, i }) => (
              <div key={i}>
                <div className="mt-2 flex items-center gap-1.5">
                  <TimeInput
                    label={`${DAY_NAMES[day]} opens`}
                    value={r.opens}
                    onChange={(v) => emit(rows.map((x, j) => (j === i ? { ...x, opens: v } : x)))}
                  />
                  <span className="text-muted" aria-hidden="true">
                    –
                  </span>
                  <TimeInput
                    label={`${DAY_NAMES[day]} closes`}
                    value={r.closes}
                    onChange={(v) => emit(rows.map((x, j) => (j === i ? { ...x, closes: v } : x)))}
                  />
                  <button
                    type="button"
                    aria-label={`Remove ${DAY_NAMES[day]} ${r.opens} to ${r.closes}`}
                    onClick={() => emit(rows.filter((_, j) => j !== i))}
                    className="-mr-1.5 grid h-11 w-11 flex-none place-items-center rounded-full text-muted active:bg-line"
                  >
                    <Icon name="x" />
                  </button>
                </div>
                {isOvernight(r) && r.closes.slice(0, 5) !== "00:00" && (
                  <p className="mt-1 text-[12.5px] text-muted">
                    Closes {formatTime(r.closes)} on {DAY_NAMES[(day + 1) % 7]}
                  </p>
                )}
              </div>
            ))}
            {problem && <p className="mt-1.5 text-[12.5px] font-semibold text-error-ink">{hoursMessage(problem)}</p>}
            {list.length < MAX_RANGES_PER_DAY && (
              <button
                type="button"
                onClick={() => {
                  const last = list.at(-1)?.r;
                  let opens = "08:00";
                  let closes = "17:00";
                  if (last && !isOvernight(last)) {
                    opens = last.closes;
                    closes = last.closes < "21:00" ? "21:00" : "23:59";
                  }
                  emit([...rows, { day_of_week: day, opens, closes }]);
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
      className="time-field min-h-11 w-full min-w-0 flex-1 rounded-btn border-[1.5px] border-line bg-bg px-2 text-[15px] tabular-nums outline-none focus:border-primary focus:ring-4 focus:ring-primary-soft"
    />
  );
}
