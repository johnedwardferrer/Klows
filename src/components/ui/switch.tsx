"use client";

// On/off switch (prototype .switch), ube when on. The button itself is a 44 px touch target.
export function Switch({
  checked,
  onChange,
  label,
  disabled,
  id,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
  id?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      id={id}
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="grid h-11 w-[60px] flex-none place-items-center disabled:opacity-50"
    >
      <span
        aria-hidden="true"
        className={`relative h-8 w-[52px] rounded-full transition-colors ${checked ? "bg-primary" : "bg-muted/40"}`}
      >
        <span
          className={`absolute top-[3px] left-[3px] h-[26px] w-[26px] rounded-full bg-surface shadow-card transition-transform ${
            checked ? "translate-x-5" : ""
          }`}
        />
      </span>
    </button>
  );
}

// A row with a title, a line of help text, and a control on the right (prototype .setrow).
export function SettingRow({
  title,
  text,
  children,
}: {
  title: string;
  text?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 py-3.5 [&+&]:border-t [&+&]:border-line">
      <div className="min-w-0 flex-1">
        <div className="text-[15.5px] font-semibold">{title}</div>
        {text && <div className="text-[13px] text-muted">{text}</div>}
      </div>
      {children}
    </div>
  );
}
