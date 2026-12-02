// Step 18: "Delete my account", shared by the customer and vendor Server Actions. No Next.js
// imports: the actions pass in the user's own client, a secret-key client and a session-less
// client for the password check, and scripts/test-privacy.ts calls these with plain
// supabase-js clients.
//
// Order: (1) check the password, (2) delete_account() removes or replaces every personal
// detail in ONE transaction (refused while there are active orders), (3) delete the
// vendor's product photos and the login. If (3) stops half-way, the account is already a
// "Deleted user" (no page lets it in), and logging in again finishes (3).
import type { SupabaseClient } from "@supabase/supabase-js";
import { DELETE_CONFIRM_MAX_PASSWORD } from "./privacy.ts";

export const PHOTO_BUCKET_NAME = "product-photos";

export type DeleteResult = { ok: true; role: string } | { ok: false; code: string };

const DB_CODES = ["ACTIVE_ORDERS", "USER_NOT_FOUND", "CANNOT_DELETE_ADMIN"];

async function tries<T>(n: number, run: () => Promise<T | null>): Promise<T | null> {
  for (let i = 0; i < n; i++) {
    const result = await run();
    if (result !== null) return result;
  }
  return null;
}

// Deletes every file in product-photos/<user id>/ (a customer has none). True when the
// folder is empty afterwards.
export async function deleteUserPhotos(admin: SupabaseClient, userId: string): Promise<boolean> {
  for (let round = 0; round < 20; round++) {
    const { data, error } = await admin.storage.from(PHOTO_BUCKET_NAME).list(userId, { limit: 100 });
    if (error) {
      console.error("Listing photos failed:", error.message);
      return false;
    }
    if (!data?.length) return true;
    const paths = data.map((f) => `${userId}/${f.name}`);
    const { error: removeError } = await admin.storage.from(PHOTO_BUCKET_NAME).remove(paths);
    if (removeError) {
      console.error("Deleting photos failed:", removeError.message);
      return false;
    }
  }
  return false;
}

// Step (3): the photos, then the login. Each tried up to 3 times. A login that is already
// gone counts as done. The database keeps the "Deleted user" profile (it no longer
// cascades from the login).
export async function finishAccountDeletion(admin: SupabaseClient, userId: string): Promise<boolean> {
  const photos = await tries(3, async () => ((await deleteUserPhotos(admin, userId)) ? true : null));
  if (!photos) return false;
  const login = await tries(3, async () => {
    const { error } = await admin.auth.admin.deleteUser(userId);
    if (!error || error.status === 404 || error.code === "user_not_found") return true;
    console.error("Deleting the login failed:", error.code, error.message);
    return null;
  });
  return login === true;
}

export async function deleteAccountWith(
  session: SupabaseClient,
  admin: SupabaseClient,
  makeCheckClient: () => SupabaseClient,
  userId: string,
  password: unknown,
): Promise<DeleteResult> {
  if (typeof password !== "string" || !password) return { ok: false, code: "PASSWORD_REQUIRED" };
  if (password.length > DELETE_CONFIRM_MAX_PASSWORD) return { ok: false, code: "WRONG_PASSWORD" };

  // (1) The password, on a client that keeps no session.
  const { data: me, error: meError } = await session.auth.getUser();
  if (meError || !me.user?.email || me.user.id !== userId) return { ok: false, code: "NETWORK" };
  const check = makeCheckClient();
  const { data: signIn, error: signInError } = await check.auth.signInWithPassword({
    email: me.user.email,
    password,
  });
  if (signInError || signIn.user?.id !== userId) {
    if (signInError?.code === "invalid_credentials" || (!signInError && signIn.user?.id !== userId)) {
      return { ok: false, code: "WRONG_PASSWORD" };
    }
    console.error("Password check failed:", signInError?.code, signInError?.message);
    return { ok: false, code: "NETWORK" };
  }
  await check.auth.signOut({ scope: "local" });

  // (2) The database, in one transaction.
  const { data: role, error } = await admin.rpc("delete_account", { p_user_id: userId });
  if (error) {
    const code = DB_CODES.find((c) => error.message === c);
    if (!code) console.error("delete_account failed:", error.message);
    return { ok: false, code: code ?? "NETWORK" };
  }

  // (3) Photos and the login.
  if (!(await finishAccountDeletion(admin, userId))) return { ok: false, code: "NOT_FINISHED" };
  return { ok: true, role: String(role) };
}
