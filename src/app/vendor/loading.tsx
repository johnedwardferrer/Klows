import { Icon } from "@/components/icons";
import { Bone, SkeletonCard, SkeletonPage } from "@/components/ui/skeleton";

// The Dashboard while it loads: store header, the "Taking orders" card and the four
// numbers. (A loading.tsx here also covers every page under /vendor, so each of those has
// its own small loading.tsx with the generic placeholder.)
export default function DashboardLoading() {
  return (
    <SkeletonPage>
      <div className="border-b border-line bg-surface px-4 pt-4 pb-4">
        <div className="flex items-center gap-2.5">
          <span className="grid h-12 w-12 flex-none place-items-center rounded-full bg-primary-soft text-primary">
            <Icon name="store" className="h-6 w-6" />
          </span>
          <div className="grid flex-1 gap-2">
            <Bone className="h-3.5 w-24" />
            <Bone className="h-5 w-3/4" />
          </div>
        </div>
      </div>
      <div className="grid gap-4 px-4 pt-5">
        <SkeletonCard>
          <div className="flex items-center justify-between gap-3">
            <div className="grid flex-1 gap-2">
              <Bone className="h-4 w-1/3" />
              <Bone className="h-3.5 w-2/3" />
            </div>
            <Bone className="h-8 w-14 rounded-full" />
          </div>
        </SkeletonCard>
        <div className="grid grid-cols-2 gap-3">
          {Array.from({ length: 4 }, (_, i) => (
            <SkeletonCard key={i} className="min-h-[80px] p-3.5">
              <Bone className="h-7 w-10" />
              <Bone className="mt-2 h-3.5 w-24" />
            </SkeletonCard>
          ))}
        </div>
        <SkeletonCard>
          <div className="flex justify-between">
            <Bone className="h-5 w-1/3" />
            <Bone className="h-5 w-20" />
          </div>
          <Bone className="mt-4 h-2.5 w-full rounded-full" />
        </SkeletonCard>
      </div>
    </SkeletonPage>
  );
}
