"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { items } from "@/lib/db/schema";
import { captureText } from "@/lib/capture";
import { generateWeeklyDigest, lintWiki } from "@/lib/wiki";

export async function capture(formData: FormData) {
  const text = String(formData.get("text") ?? "").trim();
  const kind = String(formData.get("kind") ?? "note");
  if (!text) return;

  await captureText(text, kind === "task" ? "task" : "note");
  revalidatePath("/");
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
