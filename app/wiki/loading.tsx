function PageSkeleton() {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
      <div className="flex items-center gap-2">
        <div className="h-4 w-12 animate-pulse rounded-full bg-neutral-100 dark:bg-neutral-800" />
        <div className="h-3 w-20 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
      </div>
      <div className="mt-2.5 h-4 w-1/2 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
      <div className="mt-2 h-3 w-full animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
      <div className="mt-1.5 h-3 w-4/5 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
    </div>
  );
}

export default function WikiLoading() {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Wiki</h1>
          <p className="mt-1 text-sm text-neutral-500">
            Pages your brain maintains for itself — synthesized from what you
            save.
          </p>
        </div>
      </div>
      <div className="mt-6 flex flex-col gap-3">
        <PageSkeleton />
        <PageSkeleton />
        <PageSkeleton />
        <PageSkeleton />
      </div>
    </div>
  );
}
