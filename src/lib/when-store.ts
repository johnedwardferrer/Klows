// When the customer wants their food (Step 10): ASAP (null) or a time later today, saved in
// this browser (localStorage) so Home, Browse, the storefront and checkout share it. A
// per-device convenience: if storage is blocked or empty, it is ASAP. A saved time that has
// passed counts as ASAP (liveChoice() in serve-time.ts).
// Read it with useSyncExternalStore(subscribe, getSavedWhen, getServerSavedWhen).

const KEY = "klows.when.v1";

// undefined = not read yet; null = ASAP. Kept as an ISO string so snapshots compare equal.
let saved: string | null | undefined;
const listeners = new Set<() => void>();

function read(): string | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const at = (JSON.parse(raw) as { at?: unknown })?.at;
    return typeof at === "string" && !Number.isNaN(Date.parse(at)) ? at : null;
  } catch {
    return null;
  }
}

export function getSavedWhen(): string | null {
  if (saved === undefined) saved = read();
  return saved;
}

// On the server (and during hydration) nothing is known yet.
export function getServerSavedWhen(): string | null | undefined {
  return undefined;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    saved = read();
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function saveWhen(at: Date | null) {
  saved = at ? at.toISOString() : null;
  try {
    if (saved) window.localStorage.setItem(KEY, JSON.stringify({ at: saved }));
    else window.localStorage.removeItem(KEY);
  } catch {
    // Storage blocked (private mode etc.): keep it for this page visit only.
  }
  listeners.forEach((l) => l());
}
