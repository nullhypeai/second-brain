import { generateObject } from "ai";
import { PROSE_STYLE } from "@/lib/ai/style";
import { z } from "zod";
import { db } from "@/lib/db";
import { assertBrainScope } from "@/lib/db/scope";
import { items, type Page } from "@/lib/db/schema";
import { embeddingInput, embedText } from "@/lib/ai/embedding";
import { ENRICH_MODEL } from "@/lib/ai/models";
import { searchItems, searchPages, type SearchResult } from "@/lib/search";
import { updateWikiForItem } from "@/lib/wiki";

export type BrainContext = {
  results: SearchResult[];
  wikiPages: Page[];
  wikiContext: string;
  itemsContext: string;
};

// Relevance gate: matches below this cosine similarity are noise for RAG:
// force-fitting an answer from them is worse than an honest "nothing saved".
// Keyword-fallback results (score === null, embeddings unavailable) pass
// through: a literal text match is relevant by construction.
const MIN_SIMILARITY = 0.3;

// Retrieval shared by the chat route and the MCP ask_brain tool.
export async function buildBrainContext(query: string): Promise<BrainContext> {
  // Embed the query once and share it: items and pages both need the same vector,
  // and embedding it twice doubled the API calls on every chat turn.
  const embedding = query ? await embedText(query) : null;
  const [rawResults, wikiPages] = query
    ? await Promise.all([
        searchItems(query, 8, embedding),
        searchPages(query, 3, MIN_SIMILARITY, embedding),
      ])
    : [[], []];
  const results = rawResults.filter(
    (item) => item.score === null || item.score >= MIN_SIMILARITY,
  );
  const wikiContext = wikiPages
    .map(
      (page) =>
        `### [wiki: ${page.kind}] ${page.title}\nUpdated: ${page.updatedAt.toISOString().slice(0, 10)}\n${page.content.slice(0, 2500)}`,
    )
    .join("\n\n");
  const itemsContext = results
    .map((item) => {
      // Prefer the passage that actually matched over a summary or the opening
      // characters. For a long transcript those are rarely the relevant part.
      const body =
        item.excerpt ?? item.summary ?? item.content?.slice(0, 600) ?? "";
      const source = item.url ?? item.fileUrl ?? "";
      return `### [${item.type}] ${item.title}\nSaved: ${item.createdAt.toISOString().slice(0, 10)}${source ? `\nSource: ${source}` : ""}\n${body}`;
    })
    .join("\n\n");
  return { results, wikiPages, wikiContext, itemsContext };
}

export function brainInstructions({ wikiContext, itemsContext }: BrainContext) {
  if (!wikiContext && !itemsContext) {
    return `You are the user's second brain, a personal knowledge assistant. Retrieval found nothing relevant to this question among the user's saved notes, links, documents, or wiki pages: everything scored below the relevance threshold. Start your answer by stating plainly that the second brain has nothing relevant saved on this topic. Do not pretend saved knowledge covers it and do not cite any saved item or page. After saying so, you may still help from general knowledge if the question allows, clearly framed as general knowledge rather than the user's saved material.

Today's date: ${new Date().toISOString().slice(0, 10)}`;
  }
  return `You are the user's second brain, a personal knowledge assistant. Answer questions using the wiki pages and saved items below as your primary source. Wiki pages are synthesized overviews maintained across many items, so prefer them for broad questions; use raw items for specifics. Cite items and pages by their title when you draw on them. If the saved knowledge doesn't cover the question, say so plainly before answering from general knowledge. An honest "nothing saved on this" beats an answer force-fitted from barely-related items.

Today's date: ${new Date().toISOString().slice(0, 10)}

<wiki-pages>
${wikiContext || "No relevant wiki pages."}
</wiki-pages>

<saved-items>
${itemsContext || "No relevant saved items were found for this question."}
</saved-items>`;
}

const fileBackDecision = z.object({
  save: z
    .boolean()
    .describe(
      "true only if the answer synthesized something new across sources: a connection, conclusion, or overview not already written down",
    ),
  title: z.string().nullable().describe("short note title (only when save=true)"),
  content: z
    .string()
    .nullable()
    .describe(
      "the insight distilled as a standalone markdown note, not a Q&A transcript (only when save=true)",
    ),
});

// The other half of the Karpathy loop: good answers get filed back into the brain.
export async function fileAnswerBack(question: string, answer: string) {
  if (answer.length < 400) return;
  // Deliberately outside the try below: this is the code path that would turn a
  // cross-brain read into permanent corruption, so a scope mismatch must surface
  // rather than be swallowed by graceful degradation. See AGENTS.md.
  await assertBrainScope();
  try {
    const { object } = await generateObject({
      model: ENRICH_MODEL,
      schema: fileBackDecision,
      system: PROSE_STYLE,
      prompt: `A personal knowledge assistant just answered a question using the user's saved items. Decide whether the answer is worth filing back into the knowledge base as a note.

Save ONLY if the answer produced durable synthesis: a connection between items, a conclusion drawn across sources, or a distilled overview. Do NOT save simple lookups, restatements of a single item, or answers that mostly came from general knowledge.

Question: ${question.slice(0, 500)}

Answer:
${answer.slice(0, 4000)}`,
    });
    if (!object.save || !object.title || !object.content) return;
    const embedding = await embedText(
      embeddingInput([object.title, object.content]),
    );
    const [row] = await db
      .insert(items)
      .values({
        type: "note",
        title: object.title,
        content: object.content,
        tags: ["from-chat"],
        embedding,
      })
      .returning({ id: items.id });
    await updateWikiForItem(row.id);
  } catch (error) {
    console.error("file-back failed", error);
  }
}
