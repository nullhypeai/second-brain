import { after } from "next/server";
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  generateObject,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { z } from "zod";
import { db } from "@/lib/db";
import { items } from "@/lib/db/schema";
import { embeddingInput, embedText } from "@/lib/ai/embedding";
import { CHAT_MODEL, ENRICH_MODEL } from "@/lib/ai/models";
import { searchItems, searchPages } from "@/lib/search";
import { updateWikiForItem } from "@/lib/wiki";

const fileBackDecision = z.object({
  save: z
    .boolean()
    .describe(
      "true only if the answer synthesized something new across sources — a connection, conclusion, or overview not already written down",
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
async function fileAnswerBack(question: string, answer: string) {
  try {
    if (answer.length < 400) return;
    const { object } = await generateObject({
      model: ENRICH_MODEL,
      schema: fileBackDecision,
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

export const maxDuration = 60;

export async function POST(req: Request) {
  const { messages }: { messages: UIMessage[] } = await req.json();

  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  const query =
    lastUser?.parts
      .filter((part) => part.type === "text")
      .map((part) => part.text)
      .join("\n") ?? "";

  const [results, wikiPages] = query
    ? await Promise.all([searchItems(query, 8), searchPages(query, 3)])
    : [[], []];
  const wikiContext = wikiPages
    .map(
      (page) =>
        `### [wiki: ${page.kind}] ${page.title}\nUpdated: ${page.updatedAt.toISOString().slice(0, 10)}\n${page.content.slice(0, 2500)}`,
    )
    .join("\n\n");
  const context = results
    .map((item) => {
      const body = item.summary ?? item.content?.slice(0, 600) ?? "";
      const source = item.url ?? item.fileUrl ?? "";
      return `### [${item.type}] ${item.title}\nSaved: ${item.createdAt.toISOString().slice(0, 10)}${source ? `\nSource: ${source}` : ""}\n${body}`;
    })
    .join("\n\n");

  const result = streamText({
    model: CHAT_MODEL,
    instructions: `You are the user's second brain — a personal knowledge assistant. Answer questions using the wiki pages and saved items below as your primary source. Wiki pages are synthesized overviews maintained across many items — prefer them for broad questions; use raw items for specifics. Cite items and pages by their title when you draw on them. If the saved knowledge doesn't cover the question, say so plainly before answering from general knowledge.

Today's date: ${new Date().toISOString().slice(0, 10)}

<wiki-pages>
${wikiContext || "No relevant wiki pages."}
</wiki-pages>

<saved-items>
${context || "No relevant saved items were found for this question."}
</saved-items>`,
    messages: await convertToModelMessages(messages),
  });

  after(async () => {
    const answer = await result.text;
    await fileAnswerBack(query, answer);
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}
