import { Bone, SkeletonCard, SkeletonLines, SkeletonPage, SkeletonTopBar } from "@/components/ui/skeleton";

// An order while it loads: the status card with its timeline, then the store details.
export default function OrderLoading() {
  return (
    <SkeletonPage>
      <SkeletonTopBar back />
      <div className="grid gap-4 px-4 pt-5">
        <SkeletonCard>
          <div className="flex items-start justify-between gap-3">
            <Bone className="h-6 w-1/2" />
            <Bone className="h-7 w-24 rounded-full" />
          </div>
          <Bone className="mt-2.5 h-3.5 w-2/3" />
          <ol className="mt-5 grid gap-4">
            {Array.from({ length: 4 }, (_, i) => (
              <li key={i} className="flex items-center gap-3">
                <Bone className="h-7 w-7 flex-none rounded-full" />
                <div className="grid flex-1 gap-1.5">
                  <Bone className="h-4 w-1/2" />
                  <Bone className="h-3 w-16" />
                </div>
              </li>
            ))}
          </ol>
        </SkeletonCard>
        <SkeletonCard>
          <Bone className="h-5 w-2/5" />
          <SkeletonLines lines={3} className="mt-4" />
        </SkeletonCard>
      </div>
    </SkeletonPage>
  );
}
