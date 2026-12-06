import { Brand } from "@/components/brand";
import { Bone, SkeletonPage } from "@/components/ui/skeleton";

// Home while it loads: the hero header, the 8 category tiles and a row of store cards.
export default function HomeLoading() {
  return (
    <SkeletonPage>
      <header className="hero-wash border-b border-line px-4 pt-3 pb-5">
        <div className="flex min-h-11 items-center justify-between gap-2">
          <Brand />
          <Bone className="h-9 w-36 rounded-full" />
        </div>
        <Bone className="mt-5 h-7 w-4/5" />
        <Bone className="mt-2 h-7 w-1/2" />
        <Bone className="mt-3 h-4 w-11/12" />
        <Bone className="mt-4 h-11 w-36 rounded-full" />
        <Bone className="mt-4 h-[50px] w-full rounded-btn" />
      </header>
      <section className="mt-8 px-4">
        <Bone className="h-5 w-48" />
        <div className="mt-3 grid grid-cols-4 gap-2">
          {Array.from({ length: 8 }, (_, i) => (
            <Bone key={i} className="h-[70px] rounded-card" />
          ))}
        </div>
      </section>
      <section className="mt-8 px-4">
        <Bone className="h-5 w-40" />
        <div className="mt-3 flex gap-3 overflow-hidden">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="w-[260px] flex-none overflow-hidden rounded-card bg-surface shadow-card">
              <Bone className="h-[110px] rounded-none" />
              <div className="grid gap-2 p-4">
                <Bone className="h-4 w-3/4" />
                <Bone className="h-3.5 w-full" />
                <Bone className="h-3.5 w-1/2" />
              </div>
            </div>
          ))}
        </div>
      </section>
    </SkeletonPage>
  );
}
