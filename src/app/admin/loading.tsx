import { Bone, SkeletonCard, SkeletonLines, SkeletonPage } from "@/components/ui/skeleton";

// The admin pages while they load: the "Klows admin" header, then report cards.
export default function AdminLoading() {
  return (
    <SkeletonPage>
      <div className="flex min-h-[64px] items-center gap-2.5 border-b border-line bg-surface px-4">
        <Bone className="h-10 w-10 rounded-full" />
        <Bone className="h-5 w-32" />
      </div>
      <div className="flex gap-2 px-4 pt-4">
        <Bone className="h-11 w-24 rounded-full" />
        <Bone className="h-11 w-20 rounded-full" />
        <Bone className="h-11 w-16 rounded-full" />
      </div>
      <div className="grid gap-3 px-4 pt-4">
        {Array.from({ length: 2 }, (_, i) => (
          <SkeletonCard key={i}>
            <div className="flex gap-1.5">
              <Bone className="h-7 w-16 rounded-full" />
              <Bone className="h-7 w-24 rounded-full" />
            </div>
            <Bone className="mt-3 h-5 w-2/3" />
            <SkeletonLines className="mt-3" />
          </SkeletonCard>
        ))}
      </div>
    </SkeletonPage>
  );
}
