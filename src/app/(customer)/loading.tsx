import { GenericSkeleton } from "@/components/ui/skeleton";

// Shown while a customer page loads on the server (account, cart, browse...). Home, the
// storefront, food, Orders and the order page have their own, shaped like the page.
export default function CustomerLoading() {
  return <GenericSkeleton />;
}
