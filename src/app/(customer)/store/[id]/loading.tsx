import { Bone, SkeletonCard, SkeletonLines, SkeletonPage, SkeletonTopBar } from "@/components/ui/skeleton";

// The storefront while it loads: banner, name, info cards, then menu rows.
export default function StoreLoading() {
  return (
    <SkeletonPage>
      <SkeletonTopBar back />
      <Bone className="h-[136px] rounded-none" />
      <div className="px-4 pt-4">
        <div className="flex gap-1.5">
          <Bone className="h-7 w-16 rounded-full" />
          <Bone className="h-7 w-24 rounded-full" />
        </div>
        <Bone className="mt-4 h-7 w-3/4" />
        <SkeletonLines lines={3} className="mt-3" />
        <div className="mt-4 grid grid-cols-2 gap-3">
          <SkeletonCard className="h-[88px]">
            <Bone className="h-3 w-1/2" />
            <Bone className="mt-2.5 h-4 w-4/5" />
          </SkeletonCard>
          <SkeletonCard className="h-[88px]">
            <Bone className="h-3 w-1/2" />
            <Bone className="mt-2.5 h-4 w-3/5" />
          </SkeletonCard>
        </div>
      </div>
      <section className="mt-8 px-4">
        <Bone className="h-5 w-32" />
        <div className="mt-3 overflow-hidden rounded-card bg-surface shadow-card">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="flex items-center gap-3 border-b border-line p-3.5 last:border-b-0">
              <Bone className="h-[74px] w-[74px] flex-none rounded-btn" />
              <div className="grid min-w-0 flex-1 gap-2">
                <Bone className="h-4 w-3/4" />
                <Bone className="h-3.5 w-full" />
                <Bone className="h-4 w-12" />
              </div>
              <Bone className="h-11 w-11 flex-none rounded-full" />
            </div>
          ))}
        </div>
      </section>
    </SkeletonPage>
  );
}
