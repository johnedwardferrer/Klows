import type { InputHTMLAttributes, TextareaHTMLAttributes } from "react";

type Props = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  name: string;
  hint?: string;
  error?: string;
};

// Label + input, styled like the prototype's .field / .input. An error replaces the hint.
export function TextField({ label, name, hint, error, id, ...props }: Props) {
  const inputId = id ?? name;
  const hintId = `${inputId}-hint`;
  return (
    <div className="grid min-w-0 gap-1.5">
      <label htmlFor={inputId} className="text-[13.5px] font-semibold text-ink">
        {label}
      </label>
      <input
        id={inputId}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={hint || error ? hintId : undefined}
        {...props}
        className={`min-h-[50px] w-full min-w-0 rounded-btn border-[1.5px] bg-bg px-3.5 py-3 text-base outline-none placeholder:text-muted focus:border-primary focus:bg-surface focus:ring-4 focus:ring-primary-soft ${error ? "border-error" : "border-line"}`}
      />
      {(error || hint) && (
        <p id={hintId} className={`text-[12.5px] ${error ? "font-semibold text-error-ink" : "text-muted"}`}>
          {error || hint}
        </p>
      )}
    </div>
  );
}

type AreaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: string;
  name: string;
  hint?: string;
  error?: string;
};

// Label + multi-line input, same look as TextField.
export function TextAreaField({ label, name, hint, error, id, ...props }: AreaProps) {
  const inputId = id ?? name;
  const hintId = `${inputId}-hint`;
  return (
    <div className="grid gap-1.5">
      <label htmlFor={inputId} className="text-[13.5px] font-semibold text-ink">
        {label}
      </label>
      <textarea
        id={inputId}
        name={name}
        rows={3}
        aria-invalid={error ? true : undefined}
        aria-describedby={hint || error ? hintId : undefined}
        {...props}
        className={`min-h-[84px] w-full resize-y rounded-btn border-[1.5px] bg-bg px-3.5 py-3 text-base outline-none placeholder:text-muted focus:border-primary focus:bg-surface focus:ring-4 focus:ring-primary-soft ${error ? "border-error" : "border-line"}`}
      />
      {(error || hint) && (
        <p id={hintId} className={`text-[12.5px] ${error ? "font-semibold text-error-ink" : "text-muted"}`}>
          {error || hint}
        </p>
      )}
    </div>
  );
}
