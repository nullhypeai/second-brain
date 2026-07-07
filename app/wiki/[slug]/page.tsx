import Link from "next/link";
import { notFound } from "next/navigation";
import { eq, inArray } from "drizzle-orm";
import ReactMarkdown from "react-markdown";
import { db } from "@/lib/db";
import { items, pages } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

export default async function WikiDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [page] = await db.select().from(pages).where(eq(pages.slug, slug));
  if (!page) notFound();

  const sources = page.sourceIds.length
    ? await db
        .select({ id: items.id, title: items.title, type: items.type, url: items.url })
        .from(items)
        .where(inArray(items.id, page.sourceIds))
    : [];

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8">
      <Link href="/wiki" className="text-xs text-neutral-400 hover:underline">
        ← Wiki
      </Link>
      <h1 className="mt-2 text-xl font-semibold">{page.title}</h1>
      <p className="mt-1 text-xs text-neutral-400">
        {page.kind} · updated{" "}
        {new Date(page.updatedAt).toLocaleDateString(undefined, {
          month: "long",
          day: "numeric",
          year: "numeric",
        })}
      </p>

      <article className="prose-sm mt-6 max-w-none text-sm leading-relaxed [&_a]:underline [&_h2]:mt-6 [&_h2]:text-base [&_h2]:font-semibold [&_h3]:mt-4 [&_h3]:font-semibold [&_li]:my-1 [&_p]:my-3 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-5">
        <ReactMarkdown>{page.content}</ReactMarkdown>
      </article>

      {sources.length > 0 && (
        <div className="mt-8 border-t border-neutral-200 pt-4 dark:border-neutral-800">
          <h2 className="text-xs font-medium uppercase tracking-wide text-neutral-400">
            Sources
          </h2>
          <ul className="mt-2 space-y-1">
            {sources.map((source) => (
              <li key={source.id} className="text-sm text-neutral-500">
                <span className="mr-1.5 text-[10px] uppercase text-neutral-400">
                  {source.type}
                </span>
                {source.url ? (
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:underline"
                  >
                    {source.title} ↗
                  </a>
                ) : (
                  source.title
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
