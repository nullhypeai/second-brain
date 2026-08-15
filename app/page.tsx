import Link from "next/link";
import { CaptureBox } from "@/components/capture-box";
import { ItemCard } from "@/components/item-card";
import type { ItemType } from "@/lib/db/schema";
import { recentItems, searchItems } from "@/lib/search";

export const dynamic = "force-dynamic";

const FILTERS: Array<{ label: string; type?: ItemType }> = [
  { label: "All" },
  { label: "Notes", type: "note" },
  { label: "Links", type: "link" },
  { label: "Documents", type: "document" },
  { label: "Tasks", type: "task" },
];

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; type?: string }>;
}) {
  const { q, type } = await searchParams;
  const activeType = FILTERS.find((f) => f.type === type)?.type;
  const results = q ? await searchItems(q) : await recentItems(activeType);

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8">
      <CaptureBox />

      <form action="/" className="mt-6">
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Search your brain… (semantic)"
          className="w-full rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-sm shadow-sm outline-none placeholder:text-neutral-400 focus:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-900"
        />
      </form>

      <div className="mt-4 flex items-center gap-1">
        {FILTERS.map((f) => (
          <Link
            key={f.label}
            href={f.type ? `/?type=${f.type}` : "/"}
            className={`rounded-full px-3 py-1 text-xs transition-colors ${
              !q && activeType === f.type
                ? "bg-neutral-900 text-white dark:bg-white dark:text-neutral-900"
                : "text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            }`}
          >
            {f.label}
          </Link>
        ))}
        {q && (
          <span className="ml-2 text-xs text-neutral-400">
            results for “{q}”.{" "}
            <Link href="/" className="underline">
              clear
            </Link>
          </span>
        )}
      </div>

      <div className="mt-4 flex flex-col gap-3">
        {results.length === 0 ? (
          <p className="py-12 text-center text-sm text-neutral-400">
            {q
              ? "Nothing found. Search is semantic, so try different words."
              : "Your brain is empty. Capture your first thought above."}
          </p>
        ) : (
          results.map((item) => <ItemCard key={item.id} item={item} />)
        )}
      </div>
    </div>
  );
}
