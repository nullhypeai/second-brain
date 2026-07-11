export default function WikiDetailLoading() {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8">
      <span className="text-xs text-neutral-400">← Wiki</span>
      <div className="mt-3 h-6 w-2/3 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
      <div className="mt-2 h-3 w-40 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
      <div className="mt-6 space-y-2.5">
        <div className="h-3.5 w-full animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
        <div className="h-3.5 w-full animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
        <div className="h-3.5 w-5/6 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
        <div className="h-3.5 w-full animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
        <div className="h-3.5 w-3/4 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
        <div className="h-3.5 w-2/3 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
      </div>
    </div>
  );
}
