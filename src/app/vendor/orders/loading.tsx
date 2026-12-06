import { GenericSkeleton } from "@/components/ui/skeleton";

// Without this, the Dashboard's loading screen (src/app/vendor/loading.tsx) would show here.
export default function Loading() {
  return <GenericSkeleton />;
}
