import { and, cosineDistance, desc, eq, gte, isNotNull, lt, sql } from "drizzle-orm";
import { generateObject, generateText } from "ai";
import { z } from "zod";
import { db } from "@/lib/db";
import { items, pages, type Item, type Page } from "@/lib/db/schema";
import { embeddingInput, embedText } from "@/lib/ai/embedding";
import { aiAvailable, CHAT_MODEL, ENRICH_MODEL } from "@/lib/ai/models";

function slugify(title: string) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function itemDigestText(item: Item, max = 700) {
  return `[${item.type}] ${item.title}${item.url ? ` (${item.url})` : ""}\n${(item.summary ?? item.content ?? "").slice(0, max)}`;
}

export async function similarPages(embedding: number[], limit = 3) {
  const similarity = sql<number>`1 - (${cosineDistance(pages.embedding, embedding)})`;
  return db
    .select({ page: pages, similarity })
    .from(pages)
    .where(and(isNotNull(pages.embedding), eq(pages.kind, "topic")))
    .orderBy(desc(similarity))
    .limit(limit);
}

const wikiDecision = z.object({
  action: z
    .enum(["update", "create", "skip"])
    .describe(
      "update an existing candidate page, create a new topic page, or skip if the item is trivial/ephemeral",
    ),
  slug: z
    .string()
    .nullable()
    .describe("slug of the candidate page to update (only for action=update)"),
  title: z
    .string()
    .nullable()
    .describe("title for the new page (only for action=create)"),
  content: z
    .string()
    .nullable()
    .describe("the full revised markdown content of the page (for update/create)"),
});

// Karpathy-style wiki maintenance: on ingest, fold the new item into the wiki.
export async function updateWikiForItem(itemId: string) {
  if (!aiAvailable()) return;
  try {
    const [item] = await db.select().from(items).where(eq(items.id, itemId));
    if (!item?.embedding) return;

    const candidates = (await similarPages(item.embedding, 3)).filter(
      (c) => c.similarity > 0.25,
    );

    const candidateBlock = candidates.length
      ? candidates
          .map(
            (c) =>
              `<page slug="${c.page.slug}" title="${c.page.title}">\n${c.page.content.slice(0, 3000)}\n</page>`,
          )
          .join("\n\n")
      : "(no related pages exist yet)";

    const { object } = await generateObject({
      model: ENRICH_MODEL,
      schema: wikiDecision,
      prompt: `You maintain a personal knowledge wiki. The wiki holds concise topic pages synthesized from items the user saves (notes, links, documents, tasks). A new item just arrived.

New item:
${itemDigestText(item, 1500)}

Candidate related pages:
${candidateBlock}

Decide ONE action:
- "update": the item clearly belongs to a candidate page. Return that page's slug and the FULL revised markdown — integrate the new information, keep what's still valid, stay under ~600 words.
- "create": the item introduces a durable topic worth tracking and no candidate fits. Return a title and initial markdown for the new page.
- "skip": the item is trivial, ephemeral, or a one-off task not worth a wiki page.

Wiki page style: start with a one-paragraph overview, then short sections or bullets. Reference source items inline by their titles in **bold**. Cross-reference other wiki pages as [[Page Title]] where genuinely related. Be selective — a sparse, high-signal wiki beats an exhaustive one.`,
    });

    if (object.action === "skip") return;

    if (object.action === "update" && object.slug && object.content) {
      const target = candidates.find((c) => c.page.slug === object.slug);
      if (!target) return;
      const embedding = await embedText(
        embeddingInput([target.page.title, object.content]),
      );
      await db
        .update(pages)
        .set({
          content: object.content,
          sourceIds: sql`array_append(${pages.sourceIds}, ${item.id})`,
          embedding,
          updatedAt: new Date(),
        })
        .where(eq(pages.id, target.page.id));
    } else if (object.action === "create" && object.title && object.content) {
      const embedding = await embedText(
        embeddingInput([object.title, object.content]),
      );
      await db
        .insert(pages)
        .values({
          slug: slugify(object.title) || `topic-${item.id.slice(0, 8)}`,
          kind: "topic",
          title: object.title,
          content: object.content,
          sourceIds: [item.id],
          embedding,
        })
        .onConflictDoNothing({ target: pages.slug });
    }
  } catch (error) {
    console.error("wiki update failed", error);
  }
}

// Weekly synthesis: review recent items, surface themes and connections, file a digest page.
export async function generateWeeklyDigest(): Promise<Page | null> {
  if (!aiAvailable()) return null;

  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const recent = await db
    .select()
    .from(items)
    .where(gte(items.createdAt, since))
    .orderBy(desc(items.createdAt))
    .limit(40);
  if (recent.length === 0) return null;

  // For each recent item, find echoes in the older archive.
  const connections: string[] = [];
  for (const item of recent.slice(0, 15)) {
    if (!item.embedding) continue;
    const similarity = sql<number>`1 - (${cosineDistance(items.embedding, item.embedding)})`;
    const echoes = await db
      .select({ title: items.title, type: items.type, similarity })
      .from(items)
      .where(and(isNotNull(items.embedding), lt(items.createdAt, since)))
      .orderBy(desc(similarity))
      .limit(2);
    for (const echo of echoes) {
      if (echo.similarity > 0.35) {
        connections.push(
          `New "${item.title}" relates to older [${echo.type}] "${echo.title}"`,
        );
      }
    }
  }

  const openTasks = await db
    .select({ title: items.title })
    .from(items)
    .where(and(eq(items.type, "task"), eq(items.done, false)))
    .limit(15);

  const { text } = await generateText({
    model: CHAT_MODEL,
    prompt: `Write this week's digest for the user's second brain, in markdown. Be specific and concise — synthesize, don't list. Surface themes across what they saved, call out the most interesting connections (especially to older items they may have forgotten), and end with anything that looks unfinished.

Items saved this week (${recent.length}):
${recent.map((i) => itemDigestText(i, 300)).join("\n---\n")}

Connections to the older archive:
${connections.length ? connections.join("\n") : "(none found)"}

Open tasks:
${openTasks.length ? openTasks.map((t) => `- ${t.title}`).join("\n") : "(none)"}

Structure: ## Themes, ## Connections worth revisiting, ## Loose ends. Under 400 words. Reference items by their titles in **bold**.`,
  });

  const dateSlug = new Date().toISOString().slice(0, 10);
  const title = `Weekly digest — ${dateSlug}`;
  const embedding = await embedText(embeddingInput([title, text]));
  const [page] = await db
    .insert(pages)
    .values({
      slug: `digest-${dateSlug}`,
      kind: "digest",
      title,
      content: text,
      sourceIds: recent.map((i) => i.id),
      embedding,
    })
    .onConflictDoUpdate({
      target: pages.slug,
      set: { content: text, embedding, updatedAt: new Date() },
    })
    .returning();
  return page ?? null;
}
