import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { CHAT_MODEL } from "@/lib/ai/models";
import { searchItems, searchPages } from "@/lib/search";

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

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}
