"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { items } from "@/lib/db/schema";
import { embeddingInput, embedText } from "@/lib/ai/embedding";
import { enrichLink } from "@/lib/ai/enrich";
import { generateWeeklyDigest, lintWiki, updateWikiForItem } from "@/lib/wiki";

const URL_PATTERN = /^https?:\/\/\S+$/i;

export async function capture(formData: FormData) {
  const text = String(formData.get("text") ?? "").trim();
  const kind = String(formData.get("kind") ?? "note");
  if (!text) return;

  let inserted: { id: string } | undefined;
  if (URL_PATTERN.test(text)) {
    const enriched = await enrichLink(text);
    const embedding = await embedText(
      embeddingInput([enriched.title, enriched.summary, enriched.content?.slice(0, 4000)]),
    );
    [inserted] = await db
      .insert(items)
      .values({
        type: "link",
        title: enriched.title,
        summary: enriched.summary,
        content: enriched.content,
        tags: enriched.tags,
        url: text,
        embedding,
      })
      .returning({ id: items.id });
  } else {
    const [firstLine, ...rest] = text.split("\n");
    const title = firstLine.trim().slice(0, 140) || "Untitled";
    const content = rest.join("\n").trim() || null;
    const embedding = await embedText(embeddingInput([title, content]));
    [inserted] = await db
      .insert(items)
      .values({
        type: kind === "task" ? "task" : "note",
        title,
        content,
        embedding,
      })
      .returning({ id: items.id });
  }

  revalidatePath("/");
  if (inserted) {
    const { id } = inserted;
    after(() => updateWikiForItem(id));
  }
}

export async function toggleTask(id: string, done: boolean) {
  await db
    .update(items)
    .set({ done, updatedAt: new Date() })
    .where(eq(items.id, id));
  revalidatePath("/");
}

export async function deleteItem(id: string) {
  await db.delete(items).where(eq(items.id, id));
  revalidatePath("/");
}

export async function runDigest() {
  await generateWeeklyDigest();
  revalidatePath("/wiki");
}

export async function runLint() {
  await lintWiki(5);
  revalidatePath("/wiki");
}
