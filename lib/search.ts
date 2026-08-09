import { asc, cosineDistance, desc, eq, ilike, inArray, isNotNull, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { chunks, items, pages, type Item, type ItemType, type Page } from "@/lib/db/schema";
import { embedText } from "@/lib/ai/embedding";

// `excerpt` is the best-matching chunk for long items — the passage that actually
// matched, rather than the first 600 characters of a 60k transcript. Null for short
// items, which have no chunks.
export type SearchResult = Item & { score: number | null; excerpt: string | null };

// Recency boost: ranking = similarity + WEIGHT * exp(-age / TIME_CONSTANT).
// Gentle by design — at most +0.05 for a brand-new item (enough to win
// near-ties over stale near-duplicates), ~+0.02 at 90 days, negligible
// after a year. Evergreen items still win on genuine relevance.
const RECENCY_WEIGHT = 0.05;
const RECENCY_TIME_CONSTANT_SECONDS = 90 * 86400;

// Semantic search when embeddings are available, keyword fallback otherwise.
// `precomputed` lets a caller that already embedded this query reuse the vector
// (buildBrainContext hits items and pages with the same query). Pass undefined to
// embed here; pass null to force the keyword fallback.
export async function searchItems(
  query: string,
  limit = 12,
  precomputed?: number[] | null,
): Promise<SearchResult[]> {
  const embedding =
    precomputed === undefined ? await embedText(query) : precomputed;

  if (embedding) {
    // Two index-backed top-k probes, then merge in memory.
    //
    // Both ORDER BY the raw distance operator with a LIMIT and no arithmetic around it,
    // which is what lets pgvector use the HNSW indexes. An earlier version scored chunks
    // with correlated subqueries and ranked with the recency term inline; both defeated
    // the indexes and made the query O(items x chunks). Recency is applied below instead,
    // over the candidate set — it only ever breaks near-ties, so re-ranking a wide
    // candidate window is equivalent in practice and vastly cheaper.
    const candidates = Math.max(limit * 3, 30);
    const itemSimilarity = sql<number>`1 - (${cosineDistance(items.embedding, embedding)})`;
    const chunkSimilarity = sql<number>`1 - (${cosineDistance(chunks.embedding, embedding)})`;

    const [itemHits, chunkHits] = await Promise.all([
      db
        .select({ id: items.id, score: itemSimilarity })
        .from(items)
        .where(isNotNull(items.embedding))
        .orderBy(asc(cosineDistance(items.embedding, embedding)))
        .limit(candidates),
      db
        .select({
          itemId: chunks.itemId,
          content: chunks.content,
          score: chunkSimilarity,
        })
        .from(chunks)
        .where(isNotNull(chunks.embedding))
        .orderBy(asc(cosineDistance(chunks.embedding, embedding)))
        .limit(candidates),
    ]);

    // An item is as relevant as its best evidence, whole-item or passage-level.
    const best = new Map<string, { score: number; excerpt: string | null }>();
    for (const hit of itemHits) {
      best.set(hit.id, { score: hit.score, excerpt: null });
    }
    for (const hit of chunkHits) {
      const current = best.get(hit.itemId);
      if (!current) {
        best.set(hit.itemId, { score: hit.score, excerpt: hit.content });
        continue;
      }
      // Chunks arrive best-first, so the first one seen for an item is its best passage.
      if (current.excerpt === null) current.excerpt = hit.content;
      if (hit.score > current.score) current.score = hit.score;
    }
    if (best.size === 0) return [];

    const rows = await db
      .select()
      .from(items)
      .where(inArray(items.id, [...best.keys()]));

    const now = Date.now();
    const ranked = rows.map((row) => {
      const hit = best.get(row.id)!;
      const ageSeconds = (now - row.createdAt.getTime()) / 1000;
      return {
        row: { ...row, score: hit.score, excerpt: hit.excerpt },
        // score stays the raw similarity so displayed relevance keeps its meaning;
        // the recency boost only affects ordering.
        ranking:
          hit.score +
          RECENCY_WEIGHT *
            Math.exp(-ageSeconds / RECENCY_TIME_CONSTANT_SECONDS),
      };
    });
    ranked.sort((a, b) => b.ranking - a.ranking);
    return ranked.slice(0, limit).map((entry) => entry.row);
  }

  const pattern = `%${query}%`;
  const rows = await db
    .select()
    .from(items)
    .where(or(ilike(items.title, pattern), ilike(items.content, pattern)))
    .orderBy(desc(items.createdAt))
    .limit(limit);
  return rows.map((row) => ({ ...row, score: null, excerpt: null }));
}

export async function searchPages(
  query: string,
  limit = 3,
  minSimilarity = 0.2,
  precomputed?: number[] | null,
): Promise<Page[]> {
  const embedding =
    precomputed === undefined ? await embedText(query) : precomputed;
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
