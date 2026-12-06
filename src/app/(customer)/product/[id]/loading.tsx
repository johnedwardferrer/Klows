import { Bone, SkeletonCard, SkeletonLines, SkeletonPage, SkeletonTopBar } from "@/components/ui/skeleton";

// A food page while it loads: the square photo, name, price, description, options.
export default function ProductLoading() {
  return (
    <SkeletonPage>
      <SkeletonTopBar back />
      <div className="px-4 pt-4">
        <Bone className="aspect-square w-full rounded-card sm:mx-auto sm:max-w-sm" />
        <div className="mt-4 flex gap-1.5">
          <Bone className="h-7 w-28 rounded-full" />
          <Bone className="h-7 w-20 rounded-full" />
        </div>
        <Bone className="mt-4 h-7 w-2/3" />
        <Bone className="mt-3 h-6 w-16" />
        <SkeletonLines className="mt-4" />
        <SkeletonCard className="mt-6">
          <Bone className="h-5 w-1/3" />
          <SkeletonLines lines={3} className="mt-4" />
        </SkeletonCard>
      </div>
    </SkeletonPage>
  );
}
