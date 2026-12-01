// Time limits for requests that could otherwise wait for minutes (fixes before Step 16).
//
// Why: on 2026-12-01 a request from our Next server to Supabase stalled on the network and
// never arrived. Node's fetch has no overall time limit (it waits up to 300 s for an
// answer), so that Server Action hung, and because Next runs a page's Server Actions one at
// a time, the vendor's Accept waited behind it on "Saving…". Now:
// - every Supabase request from our server gives up after SUPABASE_TIMEOUT_MS (an error
//   instead of a hang, so the next action isn't stuck behind it), and
// - the vendor's order buttons stop waiting after ACTION_TIMEOUT_MS and say so.
// No imports, so the test scripts can load this file directly.

export const SUPABASE_TIMEOUT_MS = 10_000;
export const ACTION_TIMEOUT_MS = 15_000;
export const SAVE_TIMEOUT_MESSAGE = "Couldn't save. Check your connection and try again.";

export class TimeoutError extends Error {
  constructor(ms: number) {
    super(`No answer within ${ms} ms`);
    this.name = "TimeoutError";
  }
}

// Resolves or rejects like `promise`, or rejects with TimeoutError after `ms`. It only stops
// waiting: the work itself may still finish later (a refresh shows the result).
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError(ms)), ms);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

// A fetch that aborts after `ms` (and still honours the caller's own signal). Used as
// `global.fetch` by the server and proxy Supabase clients; supabase-js then returns the
// abort as `{ error }` like any other network failure.
export function fetchWithTimeout(ms: number = SUPABASE_TIMEOUT_MS): typeof fetch {
  return (input, init) => {
    const limit = AbortSignal.timeout(ms);
    const signal = init?.signal ? AbortSignal.any([init.signal, limit]) : limit;
    return fetch(input, { ...init, signal });
  };
}

// supabase-js turns an aborted request into { error } with this text in the message.
export function isTimeoutError(message: string | undefined): boolean {
  return /TimeoutError|aborted due to timeout/i.test(String(message ?? ""));
}
