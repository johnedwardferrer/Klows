import type { ReactNode } from "react";

const tones = {
  error: "bg-error-soft text-[#7F1F18]",
  info: "bg-green-50 text-green-900",
} as const;

// Message box, like the prototype's .note--bad / .note--info.
export function Notice({
  tone,
  children,
}: {
  tone: keyof typeof tones;
  children: ReactNode;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-[14px] px-3.5 py-3 text-[13.5px] leading-snug font-semibold ${tones[tone]}`}
    >
      {children}
    </div>
  );
}
