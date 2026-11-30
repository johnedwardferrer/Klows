// Demo data loader. Run with: npm run seed
// Resets and reloads the demo accounts from seed/klows-seed.json. Safe to run again.
//
// Cleanup is limited to the exact login emails listed in the seed file (all @klows.test).
// Deleting those auth users removes their profile, store, hours, products and orders through
// the existing foreign-key cascades; their product-photos/<user id>/ files are removed first.
// No other user or row is touched.
//
// Uses SUPABASE_SECRET_KEY (admin API, bypasses RLS) — scripts only, never app code.

import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY;
const password = process.env.SEED_PASSWORD;

if (!url || !secretKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local");
  process.exit(1);
}
if (!password || password.length < 8) {
  console.error("Set SEED_PASSWORD in .env.local (at least 8 characters). All demo accounts use it.");
  process.exit(1);
}

const DEMO_DOMAIN = "@klows.test";
const BUCKET = "product-photos";
// The seed file has no city/region/country/time zone; every seed vendor is in Imus.
const SEED_PLACE = { city: "Imus", region: "Cavite", country_code: "PH", timezone: "Asia/Manila" };

const admin = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });

// ---------------------------------------------------------------------------
// Seed file
// ---------------------------------------------------------------------------

type SeedCustomer = { login_email: string; full_name: string; phone: string; address: string };
type SeedHours = { day_of_week: number; opens: string; closes: string };
type SeedVendor = {
  key: string;
  login_email: string;
  name: string;
  vendor_type: string;
  tagline: string;
  description: string;
  area: string;
  lat: number;
  lng: number;
  pickup_address: string;
  contact_phone: string;
  offers_pickup: boolean;
  offers_delivery: boolean;
  delivery_fee: number;
  min_order: number;
  prep_minutes: number;
  is_open: boolean;
  daily_capacity: number;
  operating_hours: SeedHours[];
};
// Step 10b: option groups (size, sugar level, add-ons) on some products.
type SeedOptionGroup = {
  name: string;
  kind: "one" | "many";
  required: boolean;
  max_choices?: number;
  options: { name: string; extra_price: number; is_available?: boolean }[];
};
type SeedProduct = {
  vendor_key: string;
  name: string;
  description: string;
  price: number;
  category: string;
  emoji: string;
  is_available: boolean;
  popular: boolean;
  options?: SeedOptionGroup[];
};
type SeedFile = { customers: SeedCustomer[]; vendors: SeedVendor[]; products: SeedProduct[] };

const seedPath = new URL("../seed/klows-seed.json", import.meta.url);
const seed = JSON.parse(readFileSync(seedPath, "utf8")) as SeedFile;

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

// Refuse to run on a seed file that could make cleanup reach beyond the demo accounts.
function validateSeed(data: SeedFile): Set<string> {
  const problems: string[] = [];
  const emails = new Set<string>();
  for (const { login_email } of [...data.customers, ...data.vendors]) {
    const email = normalizeEmail(login_email ?? "");
    if (!email.endsWith(DEMO_DOMAIN) || email.length <= DEMO_DOMAIN.length) {
      problems.push(`login email "${login_email}" does not end in ${DEMO_DOMAIN}`);
    }
    if (emails.has(email)) problems.push(`login email "${login_email}" is listed twice`);
    emails.add(email);
  }
  const vendorKeys = new Set<string>();
  for (const vendor of data.vendors) {
    if (vendorKeys.has(vendor.key)) problems.push(`vendor key "${vendor.key}" is listed twice`);
    vendorKeys.add(vendor.key);
  }
  const productKeys = new Set<string>();
  for (const product of data.products) {
    if (!vendorKeys.has(product.vendor_key)) {
      problems.push(`product "${product.name}" has unknown vendor_key "${product.vendor_key}"`);
    }
    const key = `${product.vendor_key}|${product.name}`;
    if (productKeys.has(key)) problems.push(`product "${product.name}" is listed twice for ${product.vendor_key}`);
    productKeys.add(key);
    for (const g of product.options ?? []) {
      if (!g.options?.length) problems.push(`option group "${g.name}" of "${product.name}" has no options`);
      if (g.kind === "many" && !(g.max_choices && g.max_choices >= 1 && g.max_choices <= g.options.length)) {
        problems.push(`option group "${g.name}" of "${product.name}" needs max_choices from 1 to ${g.options.length}`);
      }
      if (g.kind === "one" && g.max_choices !== undefined) {
        problems.push(`option group "${g.name}" of "${product.name}" is 'one' and can't have max_choices`);
      }
    }
  }
  if (problems.length > 0) {
    console.error("Seed file problems:\n  " + problems.join("\n  "));
    process.exit(1);
  }
  return emails;
}

function must<T>(result: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data as NonNullable<T>;
}

// ---------------------------------------------------------------------------
// Cleanup (only the demo accounts named in the seed file)
// ---------------------------------------------------------------------------

async function findDemoUsers(demoEmails: Set<string>) {
  const found: { id: string; email: string }[] = [];
  const perPage = 1000;
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(`list users: ${error.message}`);
    for (const user of data.users) {
      const email = user.email ? normalizeEmail(user.email) : "";
      if (demoEmails.has(email)) found.push({ id: user.id, email });
    }
    if (data.users.length < perPage) break;
  }
  return found;
}

// All file paths under "<folder>/" in the product-photos bucket (folders are walked too).
async function listPhotoFiles(folder: string): Promise<string[]> {
  const files: string[] = [];
  const limit = 1000;
  for (let offset = 0; ; offset += limit) {
    const entries = must(
      await admin.storage.from(BUCKET).list(folder, { limit, offset }),
      `list photos in ${folder}`,
    );
    for (const entry of entries) {
      const path = `${folder}/${entry.name}`;
      if (entry.id === null) files.push(...(await listPhotoFiles(path))); // a sub-folder
      else files.push(path);
    }
    if (entries.length < limit) break;
  }
  return files;
}

async function deleteDemoUsers(demoEmails: Set<string>) {
  const users = await findDemoUsers(demoEmails);
  let photos = 0;
  for (const user of users) {
    const files = await listPhotoFiles(user.id);
    if (files.length > 0) {
      must(await admin.storage.from(BUCKET).remove(files), `remove photos of ${user.email}`);
      photos += files.length;
    }
    // Cascades: profiles -> vendors -> operating_hours, products, orders -> items, history.
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) throw new Error(`delete ${user.email}: ${error.message}`);
  }
  console.log(`  removed ${users.length} demo users and ${photos} product photos`);
}

// ---------------------------------------------------------------------------
// Load
// ---------------------------------------------------------------------------

async function createUser(
  email: string,
  metadata: { role: "customer" | "vendor"; full_name: string; phone: string; address?: string },
) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: password!,
    email_confirm: true,
    user_metadata: metadata, // the sign-up trigger builds the profile row from this
  });
  if (error) throw new Error(`create ${email}: ${error.message}`);
  return data.user.id;
}

async function main() {
  const demoEmails = validateSeed(seed);

  console.log("Removing old demo data...");
  await deleteDemoUsers(demoEmails);

  console.log("Creating customers...");
  const customerIds: string[] = [];
  for (const c of seed.customers) {
    customerIds.push(
      await createUser(normalizeEmail(c.login_email), {
        role: "customer",
        full_name: c.full_name,
        phone: c.phone,
        address: c.address,
      }),
    );
  }

  console.log("Creating vendors...");
  const vendorIdByKey = new Map<string, string>();
  const ownerIds: string[] = [];
  for (const v of seed.vendors) {
    // The seed file has no owner names; the store name is used for the vendor's profile.
    const ownerId = await createUser(normalizeEmail(v.login_email), {
      role: "vendor",
      full_name: v.name,
      phone: v.contact_phone,
    });
    ownerIds.push(ownerId);

    const vendor = must(
      await admin
        .from("vendors")
        .insert({
          owner_id: ownerId,
          name: v.name,
          vendor_type: v.vendor_type,
          tagline: v.tagline,
          description: v.description,
          area: v.area,
          ...SEED_PLACE,
          location: `SRID=4326;POINT(${v.lng} ${v.lat})`, // WKT order is longitude, latitude
          pickup_address: v.pickup_address,
          contact_phone: v.contact_phone,
          offers_pickup: v.offers_pickup,
          offers_delivery: v.offers_delivery,
          delivery_fee: v.delivery_fee,
          min_order: v.min_order,
          prep_minutes: v.prep_minutes,
          is_open: v.is_open,
          daily_capacity: v.daily_capacity,
        })
        .select("id")
        .single(),
      `insert vendor ${v.name}`,
    );
    vendorIdByKey.set(v.key, vendor.id);

    must(
      await admin.from("operating_hours").insert(
        v.operating_hours.map((h) => ({
          vendor_id: vendor.id,
          day_of_week: h.day_of_week,
          opens: h.opens,
          closes: h.closes,
        })),
      ),
      `insert hours for ${v.name}`,
    );
  }

  console.log("Creating products...");
  const productRows = must(
    await admin
      .from("products")
      .insert(
        seed.products.map((p) => ({
          vendor_id: vendorIdByKey.get(p.vendor_key)!,
          name: p.name,
          description: p.description,
          price: p.price,
          category: p.category,
          emoji: p.emoji,
          is_available: p.is_available,
          popular: p.popular,
        })),
      )
      .select("id, vendor_id, name"),
    "insert products",
  );

  console.log("Creating product options...");
  for (const p of seed.products) {
    if (!p.options?.length) continue;
    const vendorId = vendorIdByKey.get(p.vendor_key)!;
    const productId = productRows.find((r) => r.vendor_id === vendorId && r.name === p.name)!.id;
    for (const [gi, g] of p.options.entries()) {
      const group = must(
        await admin
          .from("option_groups")
          .insert({
            product_id: productId,
            name: g.name,
            kind: g.kind,
            required: g.required,
            max_choices: g.kind === "many" ? g.max_choices : null,
            sort_order: gi + 1,
          })
          .select("id")
          .single(),
        `insert option group ${g.name} for ${p.name}`,
      );
      must(
        await admin.from("options").insert(
          g.options.map((o, oi) => ({
            group_id: group.id,
            name: o.name,
            extra_price: o.extra_price,
            is_available: o.is_available ?? true,
            sort_order: oi + 1,
          })),
        ),
        `insert options of ${g.name} for ${p.name}`,
      );
    }
  }

  // Check what landed, counting only rows that belong to the demo accounts.
  const vendorIds = [...vendorIdByKey.values()];
  const counts = {
    profiles: (await admin.from("profiles").select("id", { count: "exact", head: true }).in("id", [...customerIds, ...ownerIds])).count,
    vendors: (await admin.from("vendors").select("id", { count: "exact", head: true }).in("owner_id", ownerIds)).count,
    closed: (await admin.from("vendors").select("id", { count: "exact", head: true }).in("owner_id", ownerIds).eq("is_open", false)).count,
    hours: (await admin.from("operating_hours").select("id", { count: "exact", head: true }).in("vendor_id", vendorIds)).count,
    products: (await admin.from("products").select("id", { count: "exact", head: true }).in("vendor_id", vendorIds)).count,
    unavailable: (await admin.from("products").select("id", { count: "exact", head: true }).in("vendor_id", vendorIds).eq("is_available", false)).count,
    groups: (await admin.from("option_groups").select("id", { count: "exact", head: true }).in("product_id", productRows.map((r) => r.id))).count,
    options: (await admin.from("options").select("id, option_groups!inner(product_id)", { count: "exact", head: true }).in("option_groups.product_id", productRows.map((r) => r.id))).count,
  };
  const expected = {
    profiles: seed.customers.length + seed.vendors.length,
    vendors: seed.vendors.length,
    closed: seed.vendors.filter((v) => !v.is_open).length,
    hours: seed.vendors.reduce((n, v) => n + v.operating_hours.length, 0),
    products: seed.products.length,
    unavailable: seed.products.filter((p) => !p.is_available).length,
    groups: seed.products.reduce((n, p) => n + (p.options?.length ?? 0), 0),
    options: seed.products.reduce((n, p) => n + (p.options ?? []).reduce((m, g) => m + g.options.length, 0), 0),
  };
  console.log("\nLoaded:");
  let ok = true;
  for (const key of Object.keys(expected) as (keyof typeof expected)[]) {
    const match = counts[key] === expected[key];
    ok &&= match;
    console.log(`  ${match ? "ok " : "BAD"}  ${key.padEnd(12)} ${counts[key]} (expected ${expected[key]})`);
  }
  if (!ok) throw new Error("Counts do not match the seed file");

  console.log("\nDemo logins (password = SEED_PASSWORD from .env.local):");
  for (const c of seed.customers) {
    console.log(`  customer  ${normalizeEmail(c.login_email).padEnd(24)} ${c.full_name}`);
  }
  for (const v of seed.vendors) {
    const status = v.is_open ? "" : "  (closed)";
    console.log(`  vendor    ${normalizeEmail(v.login_email).padEnd(24)} ${v.name}${status}`);
  }
}

main().catch((error) => {
  console.error("\nSeed failed:", error instanceof Error ? error.message : error);
  console.error("Fix the problem and run `npm run seed` again; it starts by removing the demo data.");
  process.exit(1);
});
