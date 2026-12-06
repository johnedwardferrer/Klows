"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";

const FADE = "36px";

// A row that scrolls sideways (chips, cards). Its edges fade out where there is more to
// scroll, so a half-faded item at the edge shows the row can be swiped. The right fade
// goes away at the end of the row, and a left fade appears once it's scrolled. The fade
// is a mask (transparency), so it works on any background with no colors.
// With a mouse (pointer: fine) there is no swipe, so round ‹ › buttons appear at an edge
// with more to scroll and move the row by most of its width. Touch phones never show them.
export function ScrollRow({
  children,
  className = "",
  label,
}: {
  children: React.ReactNode;
  className?: string;
  label: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const measure = () => {
      const start = el.scrollLeft > 2;
      const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      setEdges((e) => (e.start === start && e.end === end ? e : { start, end }));
    };
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", measure);
      ro.disconnect();
    };
  }, []);

  const mask = `linear-gradient(to right, ${edges.start ? "transparent" : "black"}, black ${
    edges.start ? FADE : "0px"
  }, black calc(100% - ${edges.end ? FADE : "0px"}), ${edges.end ? "transparent" : "black"})`;

  const scrollBy = (dir: 1 | -1) => {
    const el = row.current;
    if (!el) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * Math.max(120, el.clientWidth * 0.8), behavior: still ? "auto" : "smooth" });
  };

  return (
    <div className="relative min-w-0">
      <div
        ref={row}
        role="group"
        aria-label={label}
        style={{ maskImage: mask, WebkitMaskImage: mask }}
        className={`no-scrollbar flex overflow-x-auto overscroll-x-contain ${className}`}
      >
        {children}
      </div>
      {edges.start && <ArrowButton dir={-1} label={label} onClick={() => scrollBy(-1)} />}
      {edges.end && <ArrowButton dir={1} label={label} onClick={() => scrollBy(1)} />}
    </div>
  );
}

function ArrowButton({ dir, label, onClick }: { dir: 1 | -1; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={`${label}: scroll ${dir < 0 ? "left" : "right"}`}
      onClick={onClick}
      className={`absolute top-1/2 z-10 hidden h-9 w-9 -translate-y-1/2 place-items-center rounded-full border border-line bg-surface text-ink shadow-raised hover:text-primary pointer-fine:grid ${
        dir < 0 ? "left-1" : "right-1"
      }`}
    >
      <Icon name={dir < 0 ? "back" : "chev"} className="h-[18px] w-[18px]" />
    </button>
  );
}
