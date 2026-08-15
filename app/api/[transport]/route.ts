import { createHash, timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { generateText } from "ai";
import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { CHAT_MODEL } from "@/lib/ai/models";
import { brainInstructions, buildBrainContext, fileAnswerBack } from "@/lib/brain";
import { captureText } from "@/lib/capture";
import { brand } from "@/lib/brand";
import { searchItems, searchPages } from "@/lib/search";

export const maxDuration = 60;

// Bearer-token auth (MCP_TOKEN). The proxy exempts /api/mcp because this
// route authenticates itself; without MCP_TOKEN it is only open when the
// whole app is unauthenticated (local dev, no APP_PASSWORD).
function authorized(request: Request): boolean {
  const secret = process.env.MCP_TOKEN;
  if (!secret) return !process.env.APP_PASSWORD;

  const header = request.headers.get("authorization");
  const bearer = header?.startsWith("Bearer ") ? header.slice(7) : null;
  // Query-param fallback for clients that cannot send custom headers.
  const provided = bearer ?? new URL(request.url).searchParams.get("token");
  if (!provided) return false;

  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}

function text(value: string) {
  return { content: [{ type: "text" as const, text: value }] };
}

function formatDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

// When two brains are registered as connectors in the same client, identically named
// tools leave the model to guess which one to call — and a wrong guess on save_to_brain
// writes into the wrong brain, which the wiki fold makes irreversible. So non-personal
// instances namespace their tools and state the boundary in every description.
// "personal" keeps the original names so existing connectors don't break.
//
// Naming comes from the brand slug rather than BRAIN_SCOPE, for the same reason the
// brand strings are treated as public-facing (see lib/brand.ts): tool names render in
// the client's UI. The model only needs the instances to be *distinct* and to know not
// to mix them; it does not need to know what either one is for.
const BRAND = brand();
const SCOPED = BRAND.scope !== "personal";

function toolName(base: string) {
  return SCOPED ? base.replace("_brain", `_${BRAND.slug}_brain`) : base;
}

function describe(description: string) {
  return SCOPED
    ? `[${BRAND.name}] This is a separate knowledge base from the user's other brains. ${description}`
    : description;
}

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      toolName("search_brain"),
      {
        description: describe(
          "Search the user's second brain (semantic search over saved notes, links, documents, and tasks, plus synthesized wiki pages). Returns the most relevant entries with titles, dates, sources, and summaries. Use this to look up what the user has saved about a topic.",
        ),
        inputSchema: {
          query: z.string().describe("what to search for, in natural language"),
          limit: z
            .number()
            .int()
            .min(1)
            .max(25)
            .optional()
            .describe("max items to return (default 8)"),
        },
      },
      async ({ query, limit }) => {
        const [results, wikiPages] = await Promise.all([
          searchItems(query, limit ?? 8),
          searchPages(query, 3),
        ]);
        if (results.length === 0 && wikiPages.length === 0) {
          return text("No saved items or wiki pages matched this query.");
        }
        const pagesBlock = wikiPages
          .map(
            (page) =>
              `### [wiki: ${page.kind}] ${page.title}\nUpdated: ${formatDate(page.updatedAt)}\n${page.content.slice(0, 1500)}`,
          )
          .join("\n\n");
        const itemsBlock = results
          .map((item) => {
            const body =
              item.excerpt ?? item.summary ?? item.content?.slice(0, 600) ?? "";
            const source = item.url ?? item.fileUrl ?? "";
            const score =
              item.score === null ? "" : `, relevance ${item.score.toFixed(2)}`;
            return `### [${item.type}] ${item.title}\nSaved: ${formatDate(item.createdAt)}${score}${source ? `\nSource: ${source}` : ""}\n${body}`;
          })
          .join("\n\n");
        return text(
          [
            pagesBlock && `## Wiki pages\n\n${pagesBlock}`,
            itemsBlock && `## Saved items\n\n${itemsBlock}`,
          ]
            .filter(Boolean)
            .join("\n\n"),
        );
      },
    );

    server.registerTool(
      toolName("ask_brain"),
      {
        description: describe(
          "Ask the user's second brain a question and get a synthesized answer grounded in their saved notes, links, documents, and wiki pages, with sources cited by title. Use this for questions that need an answer, not a list of raw matches.",
        ),
        inputSchema: {
          question: z.string().describe("the question to answer from the user's saved knowledge"),
        },
      },
      async ({ question }) => {
        const context = await buildBrainContext(question);
        const { text: answer } = await generateText({
          model: CHAT_MODEL,
          instructions: brainInstructions(context),
          prompt: question,
        });
        after(() => fileAnswerBack(question, answer));

        const sources = [
          ...context.wikiPages.map((page) => `- [wiki] ${page.title}`),
          ...context.results.map((item) => `- [${item.type}] ${item.title}`),
        ].join("\n");
        return text(sources ? `${answer}\n\n---\nConsulted:\n${sources}` : answer);
      },
    );

    server.registerTool(
      toolName("save_to_brain"),
      {
        description: describe(
          "Save something to the user's second brain. Plain text becomes a note (first line is the title) or a task; a URL is fetched and enriched with a title, summary, and tags (YouTube links get their transcript). The item is embedded for search and folded into the wiki automatically.",
        ),
        inputSchema: {
          text: z
            .string()
            .describe("the note text, task, or a single http(s) URL to save"),
          kind: z
            .enum(["note", "task"])
            .optional()
            .describe("how to file plain text (default note; ignored for URLs)"),
        },
      },
      async ({ text: input, kind }) => {
        const captured = await captureText(input, kind ?? "note");
        if (!captured) return text("Nothing to save — the text was empty.");
        revalidatePath("/");
        return text(
          `Saved as ${captured.type}: "${captured.title}" (id ${captured.id}). It will be folded into the wiki shortly.`,
        );
      },
    );
  },
  {
    serverInfo: {
      name: SCOPED ? `${BRAND.slug}-brain` : "second-brain",
      version: "1.0.0",
    },
    instructions: SCOPED
      ? `"${BRAND.name}" is one of several separate knowledge bases the user keeps. Content must NEVER be copied between it and any other brain connected in this session — treat them as isolated. ${toolName("search_brain")} finds saved items, ${toolName("ask_brain")} answers questions from them, ${toolName("save_to_brain")} captures new notes, tasks, and links.`
      : "The user's personal knowledge base. search_brain finds saved items, ask_brain answers questions from them, save_to_brain captures new notes, tasks, and links.",
  },
  { basePath: "/api", maxDuration: 60, disableSse: true },
);

async function authedHandler(request: Request) {
  if (!authorized(request)) {
    return new Response("Unauthorized", {
      status: 401,
      headers: { "WWW-Authenticate": 'Bearer realm="second-brain"' },
    });
  }
  return handler(request);
}

export { authedHandler as GET, authedHandler as POST, authedHandler as DELETE };
