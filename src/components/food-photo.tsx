"use client";

import { useEffect, useRef, useState } from "react";

// A product photo that shows `fallback` (the emoji tile) instead of a broken image when the
// photo can't be loaded (deleted file, no connection). A grey tile shows while it loads,
// and the size is fixed (square), so nothing jumps when it arrives.
export function FoodPhoto({ src, className, fallback }: { src: string; className: string; fallback: React.ReactNode }) {
  const img = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState(false);

  // A photo that failed before this page's JavaScript started never fires onError here.
  useEffect(() => {
    const el = img.current;
    if (el?.complete && el.naturalWidth === 0) setFailed(true);
  }, [src]);

  if (failed) return fallback;
  return (
    // Product photos come from Supabase Storage at any size; a plain img keeps it simple.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={img}
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={`bg-line ${className}`}
    />
  );
}
