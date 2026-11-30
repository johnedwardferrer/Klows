import type { InputHTMLAttributes } from "react";

type Props = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  name: string;
  hint?: string;
};

// Label + input, styled like the prototype's .field / .input.
export function TextField({ label, name, hint, id, ...props }: Props) {
  const inputId = id ?? name;
  return (
    <div className="grid gap-1.5">
      <label htmlFor={inputId} className="text-[13.5px] font-bold text-ink-2">
        {label}
      </label>
      <input
        id={inputId}
        name={name}
        {...props}
        className="min-h-[50px] w-full rounded-[10px] border-[1.5px] border-line bg-white px-3.5 py-3 text-base outline-none focus:border-green focus:shadow-[0_0_0_3px_var(--color-green-soft)]"
      />
      {hint && <p className="text-[12.5px] text-muted">{hint}</p>}
    </div>
  );
}
