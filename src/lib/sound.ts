// The vendor's new-order sound (Step 15): a short two-tone beep made with Web Audio (no
// sound file) and a vibration where the phone allows it (Android; iPhones ignore it).
// Browsers keep sound off until the person taps the page once; soundReady() tells whether
// that has happened, unlockSound() must run inside a tap.
// Browser only: call these from effects and event handlers.

type Ctx = AudioContext;

let ctx: Ctx | null = null;

function audio(): Ctx | null {
  if (typeof window === "undefined") return null;
  if (ctx) return ctx;
  const AC: typeof AudioContext | undefined =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  try {
    ctx = new AC();
    ctx.addEventListener("statechange", changed);
  } catch {
    ctx = null;
  }
  return ctx;
}

// True when a beep would be heard (the browser has allowed sound on this page).
export function soundReady(): boolean {
  const c = audio();
  return !!c && c.state === "running";
}

// For useSyncExternalStore: calls back when the browser allows or blocks sound (e.g. after
// the first tap) or the switch changes.
const listeners = new Set<() => void>();

function changed() {
  listeners.forEach((cb) => cb());
}

export function subscribeSound(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

// Run inside a tap: asks the browser to allow sound. Plays a silent sound too, which older
// iPhones need before they allow any.
export async function unlockSound(): Promise<boolean> {
  const c = audio();
  if (!c) return false;
  try {
    const buffer = c.createBuffer(1, 1, 22050);
    const src = c.createBufferSource();
    src.buffer = buffer;
    src.connect(c.destination);
    src.start(0);
    if (c.state !== "running") await c.resume();
  } catch {
    // Still blocked; the "Tap to turn on sound" bar stays.
  }
  changed();
  return c.state === "running";
}

// Two short rising beeps, about half a second, plus a vibration.
export function playNewOrderSound(): void {
  try {
    navigator.vibrate?.([200, 100, 200]);
  } catch {
    // Not supported.
  }
  const c = audio();
  if (!c) return;
  if (c.state !== "running") {
    // Blocked until a tap (the "Tap to turn on sound" bar says so); try anyway.
    c.resume().catch(() => {});
    return;
  }
  const start = c.currentTime + 0.02;
  [880, 1320].forEach((freq, i) => {
    const t = start + i * 0.22;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    osc.connect(gain).connect(c.destination);
    osc.start(t);
    osc.stop(t + 0.2);
  });
}

// "New order sound" switch: saved per phone (it is about this device), on by default.
function soundKey(userId: string): string {
  return `klows.sound.v1.${userId}`;
}

const memory = new Map<string, boolean>();

export function loadSoundOn(userId: string): boolean {
  try {
    return window.localStorage.getItem(soundKey(userId)) !== "off";
  } catch {
    return memory.get(userId) ?? true;
  }
}

export function saveSoundOn(userId: string, on: boolean): void {
  try {
    window.localStorage.setItem(soundKey(userId), on ? "on" : "off");
  } catch {
    // Private mode etc.: it still works for this visit.
    memory.set(userId, on);
  }
  changed();
}
