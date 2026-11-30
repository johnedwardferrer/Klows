"use client";

import { useEffect, useRef, useState } from "react";

const FADE = "36px";

// A row that scrolls sideways (chips, cards). Its edges fade out where there is more to
// scroll, so a half-faded item at the edge shows the row can be swiped. The right fade
// goes away at the end of the row, and a left fade appears once it's scrolled. The fade
// is a mask (transparency), so it works on any background with no colors.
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

  return (
    <div
      ref={row}
      role="group"
      aria-label={label}
      style={{ maskImage: mask, WebkitMaskImage: mask }}
      className={`no-scrollbar flex overflow-x-auto overscroll-x-contain ${className}`}
    >
      {children}
    </div>
  );
}
