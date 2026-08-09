import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { assertBrainScope } from "@/lib/db/scope";
import { chunks } from "@/lib/db/schema";
import { embedTexts } from "@/lib/ai/embedding";

// Long content gets chunk-level embeddings alongside the item-level one. Below this
// threshold a single vector represents the item fine and chunking is just noise and
// cost — a Copilot meeting recap or an ordinary note stays unchunked.
export const CHUNK_THRESHOLD = 4000;

const CHUNK_SIZE = 1200;
const CHUNK_OVERLAP = 150;
// Backstop against a pathological paste; ~360k chars at CHUNK_SIZE.
const MAX_CHUNKS = 300;

// Split on paragraph boundaries where possible, falling back to sentence then word
// boundaries inside oversized paragraphs, so chunks stay semantically coherent.
export function splitIntoChunks(
  text: string,
  { size = CHUNK_SIZE, overlap = CHUNK_OVERLAP } = {},
): string[] {
  const clean = text.replace(/\r\n/g, "\n").trim();
  if (!clean) return [];

  const units: string[] = [];
  for (const paragraph of clean.split(/\n{2,}/)) {
    let rest = paragraph.trim();
    if (!rest) continue;
    while (rest.length > size) {
      // Prefer a sentence end; then any whitespace; then a hard cut.
      let cut = rest.lastIndexOf(". ", size);
      if (cut < size / 2) cut = rest.lastIndexOf(" ", size);
      cut = cut < size / 2 ? size : cut + 1;
      units.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    if (rest) units.push(rest);
  }

  const packed: string[] = [];
  let current = "";
  for (const unit of units) {
    if (current && current.length + unit.length + 2 > size) {
      packed.push(current);
      current = "";
    }
    current = current ? `${current}\n\n${unit}` : unit;
  }
  if (current) packed.push(current);

  const capped = packed.slice(0, MAX_CHUNKS);
  if (overlap <= 0 || capped.length < 2) return capped;

  // Carry a tail of the previous chunk so meaning that straddles a boundary is
  // retrievable from both sides.
  return capped.map((chunk, i) =>
    i === 0 ? chunk : `${capped[i - 1].slice(-overlap)}\n\n${chunk}`.trim(),
  );
}

// Re-indexes an item's chunks. Idempotent: existing chunks are replaced, so this is
// safe to re-run for a backfill. Returns how many chunks were written.
export async function indexItemChunks(
  itemId: string,
  content: string | null | undefined,
): Promise<number> {
  if (!content || content.length <= CHUNK_THRESHOLD) return 0;

  await assertBrainScope();

  const pieces = splitIntoChunks(content);
  if (pieces.length < 2) return 0;

  const embeddings = await embedTexts(pieces);

  await db.delete(chunks).where(eq(chunks.itemId, itemId));
  await db.insert(chunks).values(
    pieces.map((text, idx) => ({
      itemId,
      idx,
      content: text,
      embedding: embeddings?.[idx] ?? null,
    })),
  );
  return pieces.length;
}
