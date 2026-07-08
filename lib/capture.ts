import { after } from "next/server";
import { db } from "@/lib/db";
import { items } from "@/lib/db/schema";
import { embeddingInput, embedText } from "@/lib/ai/embedding";
import { enrichLink } from "@/lib/ai/enrich";
import { updateWikiForItem } from "@/lib/wiki";

const URL_PATTERN = /^https?:\/\/\S+$/i;

export type Captured = {
  id: string;
  type: "note" | "task" | "link";
  title: string;
};

// Core save pipeline shared by the capture server action and the MCP server:
// URLs get enriched, plain text becomes a note/task, everything is embedded,
// and the wiki fold is scheduled after the response.
export async function captureText(
  text: string,
  kind: "note" | "task" = "note",
): Promise<Captured | null> {
  const trimmed = text.trim();
  if (!trimmed) return null;

  let captured: Captured;
  if (URL_PATTERN.test(trimmed)) {
    const enriched = await enrichLink(trimmed);
    const embedding = await embedText(
      embeddingInput([enriched.title, enriched.summary, enriched.content?.slice(0, 4000)]),
    );
    const [row] = await db
      .insert(items)
      .values({
        type: "link",
        title: enriched.title,
        summary: enriched.summary,
        content: enriched.content,
        tags: enriched.tags,
        url: trimmed,
        embedding,
      })
      .returning({ id: items.id });
    captured = { id: row.id, type: "link", title: enriched.title };
  } else {
    const [firstLine, ...rest] = trimmed.split("\n");
    const title = firstLine.trim().slice(0, 140) || "Untitled";
    const content = rest.join("\n").trim() || null;
    const embedding = await embedText(embeddingInput([title, content]));
    const [row] = await db
      .insert(items)
      .values({ type: kind, title, content, embedding })
      .returning({ id: items.id });
    captured = { id: row.id, type: kind, title };
  }

  const { id } = captured;
  after(() => updateWikiForItem(id));
  return captured;
}
