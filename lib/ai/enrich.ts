import { generateObject } from "ai";
import { z } from "zod";
import { aiAvailable, ENRICH_MODEL } from "./models";

const linkEnrichment = z.object({
  title: z.string().describe("A clean, human-readable title for the page"),
  summary: z
    .string()
    .describe("2-3 sentence summary of what the page is about"),
  tags: z
    .array(z.string())
    .max(5)
    .describe("Short lowercase topic tags, e.g. 'ai', 'productivity'"),
});

export async function fetchPage(url: string) {
  const res = await fetch(url, {
    headers: { "user-agent": "Mozilla/5.0 (compatible; SecondBrain/1.0)" },
    signal: AbortSignal.timeout(10_000),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`fetch failed: ${res.status}`);
  const html = await res.text();
  const title = /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1]?.trim();
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 20_000);
  return { title, text };
}

export async function enrichLink(url: string): Promise<{
  title: string;
  summary: string | null;
  tags: string[];
  content: string | null;
}> {
  let pageTitle: string | undefined;
  let pageText = "";
  try {
    const page = await fetchPage(url);
    pageTitle = page.title;
    pageText = page.text;
  } catch (error) {
    console.error("page fetch failed", error);
  }

  const fallbackTitle = pageTitle || url.replace(/^https?:\/\//, "");
  if (!aiAvailable() || !pageText) {
    return {
      title: fallbackTitle,
      summary: null,
      tags: [],
      content: pageText || null,
    };
  }

  try {
    const { object } = await generateObject({
      model: ENRICH_MODEL,
      schema: linkEnrichment,
      prompt: `Summarize this saved web page for a personal knowledge base.\n\nURL: ${url}\nPage title: ${pageTitle ?? "unknown"}\n\nPage text:\n${pageText.slice(0, 12_000)}`,
    });
    return { ...object, content: pageText };
  } catch (error) {
    console.error("link enrichment failed", error);
    return { title: fallbackTitle, summary: null, tags: [], content: pageText };
  }
}
