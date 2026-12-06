import { GenericSkeleton } from "@/components/ui/skeleton";

// The chat is full screen; without this, the order page's loading screen would show.
export default function Loading() {
  return <GenericSkeleton back />;
}
