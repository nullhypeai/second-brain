import Link from "next/link";
import { desc } from "drizzle-orm";
import { runDigest, runLint } from "@/app/actions";
import { db } from "@/lib/db";
import { pages } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

export default async function WikiPage() {
  const allPages = await db
    .select()
    .from(pages)
    .orderBy(desc(pages.updatedAt))
    .limit(100);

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
        <div className="flex gap-2">
          <form action={runLint}>
            <button
              type="submit"
              className="rounded-full border border-neutral-200 px-4 py-1.5 text-xs text-neutral-600 hover:bg-neutral-100 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-800"
            >
              Lint pages
            </button>
          </form>
          <form action={runDigest}>
            <button
              type="submit"
              className="rounded-full border border-neutral-200 px-4 py-1.5 text-xs text-neutral-600 hover:bg-neutral-100 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-800"
            >
              Generate digest now
            </button>
          </form>
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-3">
        {allPages.length === 0 ? (
          <p className="py-12 text-center text-sm text-neutral-400">
            No wiki pages yet. They appear as you capture items — or generate a
            digest to start.
          </p>
        ) : (
          allPages.map((page) => (
            <Link
              key={page.id}
              href={`/wiki/${page.slug}`}
              className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm transition-colors hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-700"
            >
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide ${
                    page.kind === "digest"
                      ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300"
                      : "bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"
                  }`}
                >
                  {page.kind}
                </span>
                <time className="text-xs text-neutral-400">
                  updated{" "}
                  {new Date(page.updatedAt).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                  })}
                </time>
                <span className="ml-auto text-xs text-neutral-400">
                  {page.sourceIds.length} source
                  {page.sourceIds.length === 1 ? "" : "s"}
                </span>
              </div>
              <h2 className="mt-1.5 text-sm font-medium">{page.title}</h2>
              <p className="mt-1 line-clamp-2 text-sm text-neutral-500 dark:text-neutral-400">
                {page.content.replace(/[#*[\]]/g, "").slice(0, 200)}
              </p>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
