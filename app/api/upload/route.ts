import { after } from "next/server";
import { put } from "@vercel/blob";
import { db } from "@/lib/db";
import { items } from "@/lib/db/schema";
import { embeddingInput, embedText } from "@/lib/ai/embedding";
import { enrichImage } from "@/lib/ai/enrich";
import { updateWikiForItem } from "@/lib/wiki";

const TEXT_FILE = /\.(md|txt|csv|json|ts|tsx|js|py|html)$/i;
const MAX_SIZE = 20 * 1024 * 1024;

export async function POST(req: Request) {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return Response.json({ error: "missing file" }, { status: 400 });
  }
  if (file.size > MAX_SIZE) {
    return Response.json({ error: "file too large (max 20MB)" }, { status: 400 });
  }

  const blob = await put(`documents/${file.name}`, file, {
    access: "public",
    addRandomSuffix: true,
  });

  const isText = file.type.startsWith("text/") || TEXT_FILE.test(file.name);
  const isImage = file.type.startsWith("image/");

  let content = isText ? (await file.text()).slice(0, 100_000) : null;
  let summary: string | null = null;
  let tags: string[] = [];
  if (isImage) {
    const enriched = await enrichImage(
      await file.arrayBuffer(),
      file.type,
      file.name,
    );
    if (enriched) {
      summary = enriched.description;
      content = enriched.extractedText;
      tags = enriched.tags;
    }
  }

  const embedding = await embedText(
    embeddingInput([file.name, summary, content?.slice(0, 6000)]),
  );

  const [item] = await db
    .insert(items)
    .values({
      type: "document",
      title: file.name,
      content,
      summary,
      tags,
      fileUrl: blob.url,
      embedding,
    })
    .returning({ id: items.id });

  after(() => updateWikiForItem(item.id));
  return Response.json({ id: item.id, url: blob.url });
}
