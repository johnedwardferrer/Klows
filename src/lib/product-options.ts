// Product options (Step 10b): size, sugar level, add-ons. Pure functions with no imports,
// so scripts/test-options.ts can test them directly.
// - The customer's choice rules here match place_order(), which checks them again and
//   works out every price itself.
// - The vendor editor's checks match set_product_options(), which checks them again.

export type OptionKind = "one" | "many";

export type ProductOption = {
  id: string;
  name: string;
  extra_price: number;
  is_available: boolean;
};

export type OptionGroup = {
  id: string;
  name: string;
  kind: OptionKind;
  required: boolean;
  max_choices: number | null; // only for 'many'
  options: ProductOption[];
};

// For supabase.from("option_groups").select(OPTION_GROUP_COLUMNS).
export const OPTION_GROUP_COLUMNS =
  "id, product_id, name, kind, required, max_choices, sort_order, options(id, name, extra_price, is_available, sort_order)";

export const MAX_GROUPS = 6;
export const MAX_OPTIONS = 12;
export const MAX_NAME = 40;
const MAX_EXTRA = 100_000;

type GroupRow = {
  id: string;
  product_id?: string;
  name: string;
  kind: string;
  required: boolean;
  max_choices: number | null;
  sort_order: number;
  options: { id: string; name: string; extra_price: number | string; is_available: boolean; sort_order: number }[] | null;
};

// Rows from the database, sorted the way the vendor ordered them; numbers made numbers.
export function toGroups(rows: GroupRow[]): (OptionGroup & { product_id: string })[] {
  return [...rows]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((g) => ({
      id: g.id,
      product_id: g.product_id ?? "",
      name: g.name,
      kind: g.kind === "many" ? "many" : "one",
      required: g.required,
      max_choices: g.kind === "many" ? Number(g.max_choices ?? 1) : null,
      options: [...(g.options ?? [])]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((o) => ({ id: o.id, name: o.name, extra_price: Number(o.extra_price), is_available: o.is_available })),
    }));
}

// Money is added up in centavos so 0.1 + 0.2 style errors never show.
const cents = (amount: number) => Math.round(amount * 100);

// --- The customer's choice ---

export type SelectionCode = "OPTION_NOT_FOUND" | "OPTION_UNAVAILABLE" | "OPTION_REQUIRED" | "TOO_MANY_OPTIONS";
export type SelectionProblem = { code: SelectionCode; group: string | null; max?: number };

// A required group with no available option left: the product can't be ordered.
// Returns that group's name, or null.
export function blockedGroup(groups: Pick<OptionGroup, "name" | "required" | "options">[]): string | null {
  const g = groups.find((x) => x.required && !x.options.some((o) => o.is_available));
  return g ? g.name : null;
}

// The first problem with a choice of option ids, checked in the same order as place_order().
export function selectionProblem(groups: OptionGroup[], chosen: string[]): SelectionProblem | null {
  const ids = new Set(chosen);
  const all = groups.flatMap((g) => g.options.map((o) => ({ g, o })));
  for (const id of ids) {
    if (!all.some((x) => x.o.id === id)) return { code: "OPTION_NOT_FOUND", group: null };
  }
  const off = all.find((x) => ids.has(x.o.id) && !x.o.is_available);
  if (off) return { code: "OPTION_UNAVAILABLE", group: off.g.name };
  const blocked = blockedGroup(groups);
  if (blocked) return { code: "OPTION_UNAVAILABLE", group: blocked };
  for (const g of groups) {
    const n = g.options.filter((o) => ids.has(o.id)).length;
    if (g.required && n === 0) return { code: "OPTION_REQUIRED", group: g.name };
    const max = g.kind === "one" ? 1 : (g.max_choices ?? 1);
    if (n > max) return { code: "TOO_MANY_OPTIONS", group: g.name, max };
  }
  return null;
}

// What the product page starts with: in a required 'one' group, the first available option
// with no extra price (for example "Regular"), so most drinks can be added in one tap.
// Everything else starts empty.
export function defaultChoice(groups: OptionGroup[]): string[] {
  const ids: string[] = [];
  for (const g of groups) {
    if (!g.required || g.kind !== "one") continue;
    const free = g.options.find((o) => o.is_available && o.extra_price === 0);
    if (free) ids.push(free.id);
  }
  return ids;
}

// Tapping an option on the product page. 'one': picks it (tapping the picked option of an
// optional group clears it). 'many': adds or removes it, never above max_choices.
export function toggleChoice(groups: OptionGroup[], chosen: string[], groupId: string, optionId: string): string[] {
  const g = groups.find((x) => x.id === groupId);
  const o = g?.options.find((x) => x.id === optionId);
  if (!g || !o || !o.is_available) return chosen;
  const inGroup = new Set(g.options.map((x) => x.id));
  const has = chosen.includes(optionId);
  if (g.kind === "one") {
    const rest = chosen.filter((id) => !inGroup.has(id));
    if (has) return g.required ? chosen : rest;
    return [...rest, optionId];
  }
  if (has) return chosen.filter((id) => id !== optionId);
  const n = chosen.filter((id) => inGroup.has(id)).length;
  if (n >= (g.max_choices ?? 1)) return chosen;
  return [...chosen, optionId];
}

// A chosen option as the cart keeps it (a copy, for showing; place_order() uses the ids).
export type ChosenOption = { id: string; group: string; name: string; extra: number };

// The chosen options in the vendor's order (group by group).
export function chosenOptions(groups: OptionGroup[], chosen: string[]): ChosenOption[] {
  const ids = new Set(chosen);
  return groups.flatMap((g) =>
    g.options.filter((o) => ids.has(o.id)).map((o) => ({ id: o.id, group: g.name, name: o.name, extra: o.extra_price })),
  );
}

// Base price + extras, for one item.
export function unitPrice(basePrice: number, options: { extra: number }[]): number {
  return (cents(basePrice) + options.reduce((s, o) => s + cents(o.extra), 0)) / 100;
}

// One cart line per product + set of options: "id" or "id|optA,optB" (sorted).
export function lineKey(productId: string, optionIds: string[]): string {
  if (!optionIds.length) return productId;
  return `${productId}|${[...new Set(optionIds)].sort().join(",")}`;
}

// "Large · Less sugar · Extra shot"
export function optionsText(options: { name: string }[]): string {
  return options.map((o) => o.name).join(" · ");
}

// Under a group's name on the product page.
export function choiceHint(g: Pick<OptionGroup, "kind" | "max_choices">): string {
  if (g.kind === "one") return "Choose 1";
  return g.max_choices === 1 ? "Choose up to 1" : `Choose up to ${g.max_choices}`;
}

// "Choose a size" / "Choose an extra" / "Choose your add-ons" (plural names): the hint over
// "Add to cart" and the start of the OPTION_REQUIRED message.
export function chooseText(groupName: string): string {
  const name = groupName.trim().toLowerCase();
  if (/[^s]s$/.test(name)) return `Choose your ${name}`;
  return `Choose ${/^[aeiou]/.test(name) ? "an" : "a"} ${name}`;
}

// --- The vendor's editor ---

export type OptionDraft = { id?: string; name: string; extra_price: string; is_available: boolean };
export type GroupDraft = {
  id?: string;
  name: string;
  kind: OptionKind;
  required: boolean;
  max_choices: number;
  options: OptionDraft[];
};

// What set_product_options() takes.
export type GroupPayload = {
  id?: string;
  name: string;
  kind: OptionKind;
  required: boolean;
  max_choices: number | null;
  options: { id?: string; name: string; extra_price: number; is_available: boolean }[];
};

export type GroupErrors = { name?: string; options?: string; max?: string; rows?: Record<number, string> };

// "20", "₱15.50", "" (= free) -> number; anything else -> null.
export function parseExtra(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) && value >= 0 && cents(value) === value * 100 ? value : null;
  if (typeof value !== "string") return null;
  const s = value.replace(/[₱,\s]/g, "");
  if (s === "") return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Number(s);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const optionalId = (id: unknown) => (typeof id === "string" && UUID.test(id) ? id : undefined);

// Checks one group from the editor sheet.
export function checkGroup(
  input: GroupDraft,
): { ok: true; value: GroupPayload } | { ok: false; errors: GroupErrors } {
  const errors: GroupErrors = {};
  const name = typeof input?.name === "string" ? input.name.trim() : "";
  const kind: OptionKind = input?.kind === "many" ? "many" : "one";
  const options = Array.isArray(input?.options) ? input.options : [];

  if (!name) errors.name = "Enter a name, for example Size.";
  else if (name.length > MAX_NAME) errors.name = `Keep the name to ${MAX_NAME} characters or fewer.`;

  if (options.length === 0) errors.options = "Add at least one option.";
  else if (options.length > MAX_OPTIONS) errors.options = `A group can have up to ${MAX_OPTIONS} options.`;

  const rows: Record<number, string> = {};
  const clean: GroupPayload["options"] = [];
  const seen = new Set<string>();
  options.forEach((o, i) => {
    const n = typeof o?.name === "string" ? o.name.trim() : "";
    const extra = parseExtra(o?.extra_price);
    if (!n) rows[i] = "Enter the option's name.";
    else if (n.length > MAX_NAME) rows[i] = `Keep it to ${MAX_NAME} characters or fewer.`;
    else if (seen.has(n.toLowerCase())) rows[i] = "This option is already in the group.";
    else if (extra === null) rows[i] = "Enter the extra price as a number, for example 20 (or leave it empty).";
    else if (extra > MAX_EXTRA) rows[i] = "That extra price looks too high.";
    seen.add(n.toLowerCase());
    clean.push({ id: optionalId(o?.id), name: n, extra_price: extra ?? 0, is_available: o?.is_available !== false });
  });
  if (Object.keys(rows).length) errors.rows = rows;

  let max: number | null = null;
  if (kind === "many") {
    max = Number(input?.max_choices);
    if (!Number.isInteger(max) || max < 1 || max > Math.max(1, Math.min(MAX_OPTIONS, options.length))) {
      errors.max = "Max choices must be from 1 to the number of options.";
    }
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      id: optionalId(input.id),
      name,
      kind,
      required: input.required === true,
      max_choices: max,
      options: clean.map((o) => (o.id ? o : { name: o.name, extra_price: o.extra_price, is_available: o.is_available })),
    },
  };
}

// Checks all of a product's groups (the Server Action runs this before saving).
export function checkGroups(input: unknown): { ok: true; value: GroupPayload[] } | { ok: false; message: string } {
  if (!Array.isArray(input)) return { ok: false, message: "Something is wrong with the options. Check them and try again." };
  if (input.length > MAX_GROUPS) return { ok: false, message: `A product can have up to ${MAX_GROUPS} option groups.` };
  const value: GroupPayload[] = [];
  const names = new Set<string>();
  for (const g of input as GroupDraft[]) {
    const r = checkGroup(g);
    if (!r.ok) {
      const label = typeof g?.name === "string" && g.name.trim() ? `"${g.name.trim()}"` : "an option group";
      return { ok: false, message: `Check ${label}: ${Object.values(r.errors).filter((x) => typeof x === "string")[0] ?? Object.values(r.errors.rows ?? {})[0]}` };
    }
    if (names.has(r.value.name.toLowerCase())) {
      return { ok: false, message: `There are two groups called "${r.value.name}". Give each group its own name.` };
    }
    names.add(r.value.name.toLowerCase());
    value.push(r.value);
  }
  return { ok: true, value };
}

// A saved group, ready for the editor.
export function toDraft(g: OptionGroup): GroupDraft {
  return {
    id: g.id,
    name: g.name,
    kind: g.kind,
    required: g.required,
    max_choices: g.max_choices ?? 1,
    options: g.options.map((o) => ({
      id: o.id,
      name: o.name,
      extra_price: o.extra_price ? String(o.extra_price) : "",
      is_available: o.is_available,
    })),
  };
}

// Moves item i one place up (-1) or down (+1).
export function move<T>(list: T[], i: number, d: -1 | 1): T[] {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

// One short line about a group, for the editor's list: "Choose 1 · Required · 3 options".
export function groupSummary(g: Pick<GroupDraft, "kind" | "max_choices" | "required" | "options">): string {
  const n = g.options.length;
  return [
    g.kind === "one" ? "Choose 1" : `Choose up to ${g.max_choices}`,
    g.required ? "Required" : "Optional",
    `${n} ${n === 1 ? "option" : "options"}`,
  ].join(" · ");
}
