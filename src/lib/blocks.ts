// Step 20: a vendor blocks a customer from one of their orders. Pure (no imports), so
// scripts/test-safety.ts can test it with Node. The database decides (block_customer(),
// unblock_customer(), place_order()'s BLOCKED_BY_STORE).

export type BlockedCustomer = {
  id: number;
  customer_name: string;
  order_id: number | null;
  created_at: string;
};

export const BLOCK_DONE = "Customer blocked. They can't place new orders at your store.";
export const UNBLOCK_DONE = "Customer unblocked. They can order from your store again.";

// Error codes of block_customer() / unblock_customer() (+ NETWORK) as short messages.
export function blockMessage(code: string | null | undefined): string {
  switch (code) {
    case "ALREADY_BLOCKED":
      return "You already blocked this customer.";
    case "BLOCK_NOT_FOUND":
      return "This customer isn't blocked anymore.";
    case "CUSTOMER_DELETED":
      return "This customer deleted their account, so there's no one to block.";
    case "ORDER_NOT_FOUND":
      return "We couldn't find this order in your store.";
    case "ACCOUNT_SUSPENDED":
      return "Your account is suspended, so you can't block customers.";
    default:
      return "We couldn't save that. Check your connection and try again.";
  }
}

export function parseBlockedCustomers(rows: unknown): BlockedCustomer[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((r) => {
    const row = r as Record<string, unknown>;
    return {
      id: Number(row.id),
      customer_name: typeof row.customer_name === "string" && row.customer_name ? row.customer_name : "Customer",
      order_id: row.order_id == null ? null : Number(row.order_id),
      created_at: String(row.created_at ?? ""),
    };
  });
}
