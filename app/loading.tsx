function CardSkeleton() {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
      <div className="h-3 w-16 animate-pulse rounded-full bg-neutral-100 dark:bg-neutral-800" />
      <div className="mt-2.5 h-4 w-2/3 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
      <div className="mt-2 h-3 w-full animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
      <div className="mt-1.5 h-3 w-5/6 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
    </div>
  );
}

export default function HomeLoading() {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8">
      <div className="h-28 animate-pulse rounded-xl border border-neutral-200 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-900" />
      <div className="mt-6 h-10 animate-pulse rounded-xl border border-neutral-200 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-900" />
      <div className="mt-4 flex items-center gap-1">
        {["All", "Notes", "Links", "Documents", "Tasks"].map((label) => (
          <span
            key={label}
            className="rounded-full px-3 py-1 text-xs text-neutral-300 dark:text-neutral-700"
          >
            {label}
          </span>
        ))}
      </div>
      <div className="mt-4 flex flex-col gap-3">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
    </div>
  );
}
