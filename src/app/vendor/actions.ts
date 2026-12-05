"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireRole } from "@/lib/auth/require-role";
import type { OrderStatus } from "@/lib/orders";
import { checkGroups } from "@/lib/product-options";
import { isUuid } from "@/lib/vendors";
import { REASONS, loadMyStore, statusUpdateMessage } from "@/lib/vendor-orders";
import { checkReviewText, reviewMessage } from "@/lib/reviews";
import { changePasswordWith, saveProfile } from "@/lib/account-server";
import { createPasswordCheckClient } from "@/lib/supabase/admin";
import { runDeleteAccount, type DeleteAccountState } from "@/lib/account-delete-action";
import { markChatReadWith, sendMessageWith, type SendResult } from "@/lib/chat-server";
import { SAVE_TIMEOUT_MESSAGE, isTimeoutError } from "@/lib/timeout";
import { submitReportWith, type ReportResult } from "@/lib/reports-server";
import { blockCustomerWith, unblockCustomerWith, type BlockResult } from "@/lib/blocks-server";
import {
  PHOTO_BUCKET,
  capacityProblem,
  checkLocation,
  checkNewStore,
  checkPlace,
  checkProduct,
  checkStore,
  hoursMessage,
  hoursProblems,
  ownPhotoPath,
  parseWhole,
  type FieldErrors,
  storeSetupMessage,
  type HoursRange,
  type NewStoreField,
  type ProductField,
  type StoreField,
} from "@/lib/vendor-store";

// Vendor writes. Every action checks the role first, then runs with the vendor's own
// session, so RLS (and update_order_status() / set_my_hours()) decide what is allowed.

export type Result = { ok: true } | { ok: false; message: string };
export type FormResult<K extends string> = { ok: true; id?: string } | { ok: false; message: string; errors?: FieldErrors<K> };

const NETWORK = "We couldn't save that. Check your connection and try again.";
const NO_STORE = "We couldn't find your store.";

const ORDER_STATUSES: OrderStatus[] = [
  "pending",
  "accepted",
  "preparing",
  "ready_for_pickup",
  "out_for_delivery",
  "completed",
  "declined",
  "cancelled",
];

// --- Orders ---

export async function updateOrderStatus(orderId: number, status: OrderStatus, reason?: string): Promise<Result> {
  const { supabase } = await requireRole("vendor");
  if (!Number.isSafeInteger(orderId) || orderId <= 0) return { ok: false, message: statusUpdateMessage("ORDER_NOT_FOUND") };
  if (!ORDER_STATUSES.includes(status)) return { ok: false, message: statusUpdateMessage("INVALID_TRANSITION") };
  if (reason !== undefined && !(REASONS as readonly string[]).includes(reason)) {
    return { ok: false, message: statusUpdateMessage("INVALID_REASON") };
  }
  const { error } = await supabase.rpc("update_order_status", {
    p_order_id: orderId,
    p_new_status: status,
    p_reason: reason ?? null,
  });
  if (error) {
    if (!["INVALID_TRANSITION", "ORDER_NOT_FOUND", "REASON_REQUIRED", "INVALID_REASON"].includes(error.message)) {
      console.error("Updating the order status failed:", error.message);
    }
    // No answer from Supabase within the time limit (src/lib/timeout.ts).
    if (isTimeoutError(error.message)) return { ok: false, message: SAVE_TIMEOUT_MESSAGE };
    return { ok: false, message: statusUpdateMessage(error.message) };
  }
  return { ok: true };
}

// --- Store ---

async function updateMyStore(values: Record<string, unknown>): Promise<Result> {
  const { supabase, userId } = await requireRole("vendor");
  const { data, error } = await supabase.from("vendors").update(values).eq("owner_id", userId).select("id");
  if (error) {
    console.error("Updating the store failed:", error.message);
    return { ok: false, message: NETWORK };
  }
  if (!data?.length) return { ok: false, message: NO_STORE };
  return { ok: true };
}

export async function setStoreOpen(open: boolean): Promise<Result> {
  if (typeof open !== "boolean") return { ok: false, message: NETWORK };
  return updateMyStore({ is_open: open });
}

export async function setDailyCapacity(capacity: number): Promise<Result> {
  const problem = capacityProblem(capacity);
  if (problem) return { ok: false, message: problem };
  return updateMyStore({ daily_capacity: parseWhole(capacity) });
}

// "Sold outside Klows" (Step 10): +1 or -1 to today's walk-in / Messenger sales. They count
// toward today's order limit. change_outside_sales() uses the store's own "today" and never
// goes below 0. Returns the new count.
export async function changeOutsideSales(
  delta: number,
): Promise<{ ok: true; count: number } | { ok: false; message: string }> {
  const { supabase } = await requireRole("vendor");
  if (delta !== 1 && delta !== -1) return { ok: false, message: NETWORK };
  const { data, error } = await supabase.rpc("change_outside_sales", { p_delta: delta });
  if (error) {
    if (error.message === "STORE_NOT_FOUND") return { ok: false, message: NO_STORE };
    console.error("Changing outside sales failed:", error.message);
    return { ok: false, message: NETWORK };
  }
  return { ok: true, count: Number(data) };
}

export async function saveStoreDetails(input: Partial<Record<StoreField, unknown>>): Promise<FormResult<StoreField>> {
  const checked = checkStore(input ?? {});
  if (!checked.ok) return { ok: false, message: "Check the fields marked in red.", errors: checked.errors };
  return updateMyStore(checked.value);
}

export async function saveHours(ranges: HoursRange[]): Promise<Result> {
  const { supabase } = await requireRole("vendor");
  if (!Array.isArray(ranges)) return { ok: false, message: hoursMessage("INVALID_HOURS") };
  const clean = ranges.map((r) => ({
    day_of_week: Number(r?.day_of_week),
    opens: String(r?.opens ?? ""),
    closes: String(r?.closes ?? ""),
  }));
  const problem = Object.values(hoursProblems(clean))[0];
  if (problem) return { ok: false, message: hoursMessage(problem) };
  const { error } = await supabase.rpc("set_my_hours", { p_hours: clean });
  if (error) {
    if (!["INVALID_HOURS", "OVERLAPPING_HOURS", "STORE_NOT_FOUND"].includes(error.message)) {
      console.error("Saving hours failed:", error.message);
    }
    return { ok: false, message: hoursMessage(error.message) };
  }
  return { ok: true };
}

// --- Store setup and location (Step 13) ---

const SETUP_CODES = [
  "NOT_VENDOR",
  "STORE_EXISTS",
  "INVALID_STORE",
  "INVALID_LOCATION",
  "INVALID_TIMEZONE",
  "INVALID_COUNTRY",
  "HOURS_REQUIRED",
  "INVALID_HOURS",
  "OVERLAPPING_HOURS",
];

// "Set up your store": create_my_store() makes the store (owner = this account, "Taking
// orders" off) and its hours in one transaction.
export async function createStore(input: unknown): Promise<FormResult<NewStoreField>> {
  const { supabase } = await requireRole("vendor");
  const checked = checkNewStore((input ?? {}) as Record<string, unknown>);
  if (!checked.ok) return { ok: false, message: "Check the fields marked in red.", errors: checked.errors };
  const { hours, ...store } = checked.value;
  const { data, error } = await supabase.rpc("create_my_store", { p_store: store, p_hours: hours });
  if (error) {
    if (!SETUP_CODES.includes(error.message)) console.error("Creating the store failed:", error.message);
    const errors: Partial<Record<NewStoreField, string>> = {};
    if (error.message === "INVALID_LOCATION") errors.location = storeSetupMessage(error.message);
    if (error.message === "INVALID_TIMEZONE" || error.message === "INVALID_COUNTRY") errors.place = storeSetupMessage(error.message);
    if (["HOURS_REQUIRED", "INVALID_HOURS", "OVERLAPPING_HOURS"].includes(error.message)) {
      errors.hours = storeSetupMessage(error.message);
    }
    return { ok: false, message: storeSetupMessage(error.message), errors };
  }
  revalidatePath("/vendor", "layout"); // the layout now has a store: tabs instead of the setup form
  return { ok: true, id: String(data) };
}

// Store tab: move the map pin, and change the time zone and country.
export async function saveLocation(input: {
  lat: number;
  lng: number;
  timezone: string;
  country_code: string;
}): Promise<Result> {
  const pin = checkLocation(input?.lat, input?.lng);
  if (!pin) return { ok: false, message: storeSetupMessage("INVALID_LOCATION") };
  const place = checkPlace(input?.timezone, input?.country_code);
  if (place) return { ok: false, message: place };
  const { supabase, userId } = await requireRole("vendor");
  const { data, error } = await supabase
    .from("vendors")
    .update({
      location: `SRID=4326;POINT(${pin.lng} ${pin.lat})`, // WKT order is longitude, latitude
      timezone: input.timezone,
      country_code: input.country_code,
    })
    .eq("owner_id", userId)
    .select("id");
  if (error) {
    // 23514 = a CHECK failed: the time zone isn't one the database knows.
    if (error.code === "23514") return { ok: false, message: storeSetupMessage("INVALID_TIMEZONE") };
    console.error("Saving the store location failed:", error.message);
    return { ok: false, message: NETWORK };
  }
  if (!data?.length) return { ok: false, message: NO_STORE };
  return { ok: true };
}

// --- Products ---

// The vendor's store id, or null.
async function myStoreId(supabase: SupabaseClient): Promise<string | null> {
  const store = await loadMyStore(supabase);
  return store?.id ?? null;
}

// Best effort: a leftover photo file is harmless, so failures are only logged.
async function removePhoto(supabase: SupabaseClient, url: string | null, userId: string) {
  if (!url) return;
  const path = ownPhotoPath(url, process.env.NEXT_PUBLIC_SUPABASE_URL!, userId);
  if (!path) return;
  const { error } = await supabase.storage.from(PHOTO_BUCKET).remove([path]);
  if (error) console.error("Removing an old product photo failed:", error.message);
}

// Saves the product, then its option groups (Step 10b) with set_product_options(), which
// keeps option ids that stay (so carts holding them keep working). A new product whose
// options fail to save is removed again, so a half-saved product never reaches the menu.
export async function saveProduct(
  productId: string | null,
  input: Partial<Record<ProductField, unknown>>,
  photoUrl: string | null,
  groups: unknown = [],
): Promise<FormResult<ProductField>> {
  const { supabase, userId } = await requireRole("vendor");
  const checked = checkProduct(input ?? {});
  if (!checked.ok) return { ok: false, message: "Check the fields marked in red.", errors: checked.errors };
  const options = checkGroups(groups);
  if (!options.ok) return { ok: false, message: options.message };
  if (photoUrl !== null && !ownPhotoPath(String(photoUrl), process.env.NEXT_PUBLIC_SUPABASE_URL!, userId)) {
    return { ok: false, message: "That photo didn't upload properly. Pick it again." };
  }
  if (productId !== null && !isUuid(String(productId))) return { ok: false, message: "We couldn't find this product." };

  try {
    const storeId = await myStoreId(supabase);
    if (!storeId) return { ok: false, message: NO_STORE };
    const values = { ...checked.value, photo_url: photoUrl };

    if (productId === null) {
      const { data, error } = await supabase
        .from("products")
        .insert({ ...values, vendor_id: storeId })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      const saved = await saveOptions(supabase, data.id as string, options.value);
      if (!saved.ok) {
        await supabase.from("products").delete().eq("id", data.id).eq("vendor_id", storeId);
        return saved;
      }
      return { ok: true, id: data.id as string };
    }

    const { data: old, error: oldError } = await supabase
      .from("products")
      .select("id, photo_url")
      .eq("id", productId)
      .eq("vendor_id", storeId)
      .maybeSingle();
    if (oldError) throw new Error(oldError.message);
    if (!old) return { ok: false, message: "We couldn't find this product. It may have been removed." };

    const { error } = await supabase.from("products").update(values).eq("id", productId).eq("vendor_id", storeId);
    if (error) throw new Error(error.message);
    const saved = await saveOptions(supabase, productId, options.value);
    if (!saved.ok) return saved;
    if (old.photo_url && old.photo_url !== photoUrl) await removePhoto(supabase, old.photo_url, userId);
    return { ok: true, id: productId };
  } catch (err) {
    console.error("Saving the product failed:", err);
    return { ok: false, message: NETWORK };
  }
}

async function saveOptions(supabase: SupabaseClient, productId: string, groups: unknown): Promise<Result> {
  const { error } = await supabase.rpc("set_product_options", { p_product_id: productId, p_groups: groups });
  if (!error) return { ok: true };
  if (error.message === "PRODUCT_NOT_FOUND") {
    return { ok: false, message: "We couldn't find this product. It may have been removed." };
  }
  if (error.message === "INVALID_OPTIONS") {
    return { ok: false, message: "Some options don't look right. Check each option group and try again." };
  }
  console.error("Saving product options failed:", error.message);
  return { ok: false, message: NETWORK };
}

export async function setProductAvailable(productId: string, available: boolean): Promise<Result> {
  const { supabase } = await requireRole("vendor");
  if (!isUuid(String(productId)) || typeof available !== "boolean") return { ok: false, message: NETWORK };
  try {
    const storeId = await myStoreId(supabase);
    if (!storeId) return { ok: false, message: NO_STORE };
    const { data, error } = await supabase
      .from("products")
      .update({ is_available: available })
      .eq("id", productId)
      .eq("vendor_id", storeId)
      .select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) return { ok: false, message: "We couldn't find this product. It may have been removed." };
    return { ok: true };
  } catch (err) {
    console.error("Changing availability failed:", err);
    return { ok: false, message: NETWORK };
  }
}

export async function deleteProduct(productId: string): Promise<Result> {
  const { supabase, userId } = await requireRole("vendor");
  if (!isUuid(String(productId))) return { ok: false, message: "We couldn't find this product." };
  try {
    const storeId = await myStoreId(supabase);
    if (!storeId) return { ok: false, message: NO_STORE };
    // Past orders keep the product's name and price (order_items copies them).
    const { data, error } = await supabase
      .from("products")
      .delete()
      .eq("id", productId)
      .eq("vendor_id", storeId)
      .select("id, photo_url");
    if (error) throw new Error(error.message);
    if (!data?.length) return { ok: false, message: "We couldn't find this product. It may have been removed already." };
    await removePhoto(supabase, data[0].photo_url as string | null, userId);
    return { ok: true };
  } catch (err) {
    console.error("Removing the product failed:", err);
    return { ok: false, message: NETWORK };
  }
}

// The browser uploaded a photo but saving the product failed: remove the unused file.
export async function discardUploadedPhoto(photoUrl: string): Promise<void> {
  const { supabase, userId } = await requireRole("vendor");
  const path = ownPhotoPath(String(photoUrl), process.env.NEXT_PUBLIC_SUPABASE_URL!, userId);
  if (!path) return;
  // Only if no product uses it.
  const { data } = await supabase.from("products").select("id").eq("photo_url", photoUrl).limit(1);
  if (data?.length) return;
  await removePhoto(supabase, photoUrl, userId);
}

// --- Reviews (Step 11) ---

// The vendor replies once to a review of their store. reply_to_review() (RLS + the update
// trigger) decides; a second reply or another store's review is refused.
export async function replyToReview(reviewId: number, reply: string): Promise<Result> {
  const { supabase } = await requireRole("vendor");
  if (!Number.isSafeInteger(reviewId) || reviewId <= 0) return { ok: false, message: reviewMessage("REVIEW_NOT_FOUND") };
  const problem = checkReviewText(String(reply ?? ""), "reply");
  if (problem) return { ok: false, message: problem };
  const { error } = await supabase.rpc("reply_to_review", { p_review_id: reviewId, p_reply: String(reply).trim() });
  if (error) {
    if (!["ALREADY_REPLIED", "REVIEW_NOT_FOUND"].includes(error.message)) {
      console.error("Sending the reply failed:", error.message);
    }
    return { ok: false, message: reviewMessage(error.message) };
  }
  return { ok: true };
}

// --- Reports (Step 17): a review of the vendor's store, or one of its orders ---

export async function submitReport(input: unknown): Promise<ReportResult> {
  const { supabase } = await requireRole("vendor");
  return submitReportWith(supabase, input);
}

// --- Blocking a customer (Step 20): block_customer() takes the customer from the order ---

export async function blockCustomer(orderId: number): Promise<BlockResult> {
  const { supabase } = await requireRole("vendor");
  const res = await blockCustomerWith(supabase, orderId);
  if (res.ok) revalidatePath("/vendor/account");
  return res;
}

export async function unblockCustomer(blockId: number): Promise<BlockResult> {
  const { supabase } = await requireRole("vendor");
  const res = await unblockCustomerWith(supabase, blockId);
  if (res.ok) revalidatePath("/vendor/account");
  return res;
}

// --- Account (Step 13; the customer side is in src/app/(customer)/account/actions.ts) ---

export async function saveAccount(input: unknown) {
  const { supabase, userId } = await requireRole("vendor");
  return saveProfile(supabase, userId, input);
}

export async function changePassword(input: unknown) {
  const { supabase } = await requireRole("vendor");
  return changePasswordWith(
    supabase,
    createPasswordCheckClient,
    input,
  );
}

// Step 18: "Delete my account" (password checked on the server; src/lib/account-delete-action.ts).
export async function deleteMyAccount(
  _prev: DeleteAccountState,
  formData: FormData,
): Promise<DeleteAccountState> {
  const { supabase, userId } = await requireRole("vendor");
  return runDeleteAccount(supabase, userId, formData.get("password"));
}

// --- Order chat (Step 14; the customer side is in src/app/(customer)/orders/actions.ts) ---

export async function sendMessage(orderId: number, body: string): Promise<SendResult> {
  const { supabase } = await requireRole("vendor");
  return sendMessageWith(supabase, orderId, body);
}

export async function markChatRead(orderId: number): Promise<{ ok: boolean }> {
  const { supabase } = await requireRole("vendor");
  return markChatReadWith(supabase, orderId);
}
