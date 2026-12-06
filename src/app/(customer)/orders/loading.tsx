import { Bone, SkeletonCard, SkeletonPage, SkeletonTopBar } from "@/components/ui/skeleton";

// The Orders list while it loads: order cards (store, status, items, total).
export default function OrdersLoading() {
  return (
    <SkeletonPage>
      <SkeletonTopBar title="Orders" />
      <div className="px-4 pt-5">
        <Bone className="h-5 w-32" />
        <div className="mt-3 grid gap-3">
          {Array.from({ length: 3 }, (_, i) => (
            <SkeletonCard key={i}>
              <div className="flex items-start justify-between gap-3">
                <Bone className="h-5 w-1/2" />
                <Bone className="h-7 w-24 rounded-full" />
              </div>
              <Bone className="mt-2.5 h-3.5 w-2/3" />
              <Bone className="mt-3 h-3.5 w-full" />
              <div className="mt-4 flex justify-between">
                <Bone className="h-5 w-14" />
                <Bone className="h-5 w-24" />
              </div>
            </SkeletonCard>
          ))}
        </div>
      </div>
    </SkeletonPage>
  );
}
