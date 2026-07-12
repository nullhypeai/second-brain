import { cosineDistance, desc, eq, getTableColumns, ilike, isNotNull, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { items, pages, type Item, type ItemType, type Page } from "@/lib/db/schema";
import { embedText } from "@/lib/ai/embedding";

export type SearchResult = Item & { score: number | null };

// Recency boost: ranking = similarity + WEIGHT * exp(-age / TIME_CONSTANT).
// Gentle by design — at most +0.05 for a brand-new item (enough to win
// near-ties over stale near-duplicates), ~+0.02 at 90 days, negligible
// after a year. Evergreen items still win on genuine relevance.
const RECENCY_WEIGHT = 0.05;
const RECENCY_TIME_CONSTANT_SECONDS = 90 * 86400;

// Semantic search when embeddings are available, keyword fallback otherwise.
export async function searchItems(
  query: string,
  limit = 12,
): Promise<SearchResult[]> {
  const embedding = await embedText(query);

  if (embedding) {
    const similarity = sql<number>`1 - (${cosineDistance(items.embedding, embedding)})`;
    const ranking = sql<number>`${similarity} + ${RECENCY_WEIGHT} * exp(-extract(epoch from (now() - ${items.createdAt})) / ${RECENCY_TIME_CONSTANT_SECONDS})`;
    // score stays the raw similarity so displayed relevance keeps its meaning.
    return db
      .select({ ...getTableColumns(items), score: similarity })
      .from(items)
      .where(isNotNull(items.embedding))
      .orderBy(desc(ranking))
      .limit(limit);
  }

  const pattern = `%${query}%`;
  const rows = await db
    .select()
    .from(items)
    .where(or(ilike(items.title, pattern), ilike(items.content, pattern)))
    .orderBy(desc(items.createdAt))
    .limit(limit);
  return rows.map((row) => ({ ...row, score: null }));
}

export async function searchPages(
  query: string,
  limit = 3,
  minSimilarity = 0.2,
): Promise<Page[]> {
  const embedding = await embedText(query);
  if (!embedding) return [];
  const similarity = sql<number>`1 - (${cosineDistance(pages.embedding, embedding)})`;
  const rows = await db
    .select({ page: pages, similarity })
    .from(pages)
    .where(isNotNull(pages.embedding))
    .orderBy(desc(similarity))
    .limit(limit);
  return rows.filter((r) => r.similarity > minSimilarity).map((r) => r.page);
}

export async function recentItems(type?: ItemType, limit = 50): Promise<Item[]> {
  return db
    .select()
    .from(items)
    .where(type ? eq(items.type, type) : undefined)
    .orderBy(desc(items.createdAt))
    .limit(limit);
}
