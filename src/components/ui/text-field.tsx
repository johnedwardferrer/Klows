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
      <label htmlFor={inputId} className="text-[13.5px] font-semibold text-ink">
        {label}
      </label>
      <input
        id={inputId}
        name={name}
        {...props}
        className="min-h-[50px] w-full rounded-btn border-[1.5px] border-line bg-bg px-3.5 py-3 text-base outline-none placeholder:text-muted focus:border-primary focus:bg-surface focus:ring-4 focus:ring-primary-soft"
      />
      {hint && <p className="text-[12.5px] text-muted">{hint}</p>}
    </div>
  );
}
