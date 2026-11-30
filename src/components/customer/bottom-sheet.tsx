"use client";

import { useEffect, useRef } from "react";
import { Icon } from "@/components/icons";

// Panel that slides up from the bottom over a dark backdrop (prototype .sheet).
// Closes on the backdrop, the X button, or Escape.
export function BottomSheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    panel.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[2000] flex items-end justify-center bg-[rgba(11,25,18,.52)]"
      onClick={onClose}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="animate-rise max-h-[88vh] w-full max-w-xl overflow-auto rounded-t-[28px] bg-white px-[18px] pt-2.5 pb-[calc(20px+env(safe-area-inset-bottom))] outline-none"
      >
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-[#CCD4CD]" aria-hidden="true" />
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <h2 className="text-xl font-extrabold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 grid h-11 w-11 place-items-center rounded-full active:bg-[#E9ECE8]"
          >
            <Icon name="x" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
