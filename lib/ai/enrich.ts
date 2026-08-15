import { generateObject, generateText } from "ai";
import { PROSE_STYLE } from "@/lib/ai/style";
import { z } from "zod";
import { aiAvailable, ENRICH_MODEL } from "./models";

const CHUNK_SIZE = 14_000;
const MAX_CHUNKS = 12; // ~2.5-3 hours of speech
const LONG_CONTENT_THRESHOLD = 18_000;

// Map-reduce summarization for content too long for a single enrichment pass
// (podcasts, long talks, long articles): summarize each chunk, then let the
// final enrichment call synthesize across the per-chunk notes.
async function condenseLongContent(
  text: string,
  kind: "video transcript" | "web page",
): Promise<string> {
  const chunks: string[] = [];
  for (let i = 0; i < text.length && chunks.length < MAX_CHUNKS; i += CHUNK_SIZE) {
    chunks.push(text.slice(i, i + CHUNK_SIZE));
  }
  const truncated = text.length > MAX_CHUNKS * CHUNK_SIZE;

  const notes = await Promise.all(
    chunks.map((chunk, index) =>
      generateText({
        model: ENRICH_MODEL,
        prompt: `This is part ${index + 1} of ${chunks.length} of a ${kind}. Summarize the key ideas, claims, and takeaways of this part in 3-6 tight bullets. No preamble.\n\n${chunk}`,
      }).then((result) => `Part ${index + 1}:\n${result.text}`),
    ),
  );

  return (
    notes.join("\n\n") +
    (truncated ? "\n\n(Note: the final portion of the content was not summarized.)" : "")
  );
}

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

const YOUTUBE_PATTERN =
  /(?:youtube\.com\/(?:watch\?[^#]*v=|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/;

type CaptionTrack = { baseUrl: string; languageCode?: string; kind?: string };

function decodeEntities(text: string) {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

// Pull the video title + caption transcript via YouTube's InnerTube player API
// (Android client, its caption URLs don't require a proof-of-origin token,
// unlike the web watch page's). No API key needed. Throws when unavailable so
// the caller can fall back to normal page enrichment.
async function fetchYouTubeTranscript(videoId: string) {
  const res = await fetch("https://www.youtube.com/youtubei/v1/player", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "user-agent":
        "com.google.android.youtube/20.10.38 (Linux; U; Android 11) gzip",
    },
    body: JSON.stringify({
      context: {
        client: {
          clientName: "ANDROID",
          clientVersion: "20.10.38",
          androidSdkVersion: 30,
          hl: "en",
        },
      },
      videoId,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`player API failed: ${res.status}`);
  const data = (await res.json()) as {
    videoDetails?: { title?: string };
    captions?: {
      playerCaptionsTracklistRenderer?: { captionTracks?: CaptionTrack[] };
    };
  };

  const title = data.videoDetails?.title;
  const tracks =
    data.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
  const track =
    tracks.find((t) => t.languageCode?.startsWith("en") && t.kind !== "asr") ??
    tracks.find((t) => t.languageCode?.startsWith("en")) ??
    tracks[0];
  if (!track?.baseUrl) throw new Error("no caption tracks");

  const ttRes = await fetch(track.baseUrl, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!ttRes.ok) throw new Error(`caption fetch failed: ${ttRes.status}`);
  const xml = await ttRes.text();

  // srv3 format: <p t="..." d="...">text, possibly with nested <s> segments</p>
  const transcript = [...xml.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)]
    .map((m) => decodeEntities(m[1].replace(/<[^>]+>/g, "")))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  if (!transcript) throw new Error("empty transcript");

  return { title, transcript };
}

const imageEnrichment = z.object({
  description: z
    .string()
    .describe("2-3 sentence description of what the image shows"),
  extractedText: z
    .string()
    .nullable()
    .describe("all legible text in the image, transcribed verbatim; null if none"),
  tags: z
    .array(z.string())
    .max(5)
    .describe("short lowercase topic tags"),
});

const MAX_VISION_BYTES = 4.5 * 1024 * 1024;

// Describe an uploaded image (screenshot, photo, diagram) and transcribe its
// text so it becomes semantically searchable. Returns null when AI is
// unconfigured, the image is too large, or the call fails, and upload proceeds regardless.
export async function enrichImage(
  data: ArrayBuffer,
  mediaType: string,
  filename: string,
): Promise<{ description: string; extractedText: string | null; tags: string[] } | null> {
  if (!aiAvailable() || data.byteLength > MAX_VISION_BYTES) return null;
  try {
    const { object } = await generateObject({
      model: ENRICH_MODEL,
      schema: imageEnrichment,
      system: PROSE_STYLE,
      messages: [
        {
          role: "user",
          content: [
            { type: "image", image: data, mediaType },
            {
              type: "text",
              text: `This image ("${filename}") was saved to a personal knowledge base. Describe what it shows and transcribe any legible text so it can be found later by search.`,
            },
          ],
        },
      ],
    });
    return object;
  } catch (error) {
    console.error("image enrichment failed", error);
    return null;
  }
}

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
  let isTranscript = false;

  const videoId = YOUTUBE_PATTERN.exec(url)?.[1];
  if (videoId) {
    try {
      const video = await fetchYouTubeTranscript(videoId);
      pageTitle = video.title;
      pageText = video.transcript;
      isTranscript = true;
    } catch (error) {
      console.error("youtube transcript failed, falling back to page", error);
    }
  }

  if (!pageText) {
    try {
      const page = await fetchPage(url);
      pageTitle = page.title;
      pageText = page.text;
    } catch (error) {
      console.error("page fetch failed", error);
    }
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
    const kind = isTranscript ? ("video transcript" as const) : ("web page" as const);
    const isLong = pageText.length > LONG_CONTENT_THRESHOLD;
    const material = isLong
      ? await condenseLongContent(pageText, kind)
      : pageText.slice(0, 16_000);

    const { object } = await generateObject({
      model: ENRICH_MODEL,
      schema: linkEnrichment,
      system: PROSE_STYLE,
      prompt: isTranscript
        ? `Summarize this video for a personal knowledge base, based on its transcript${isLong ? " (condensed into per-part notes covering the full runtime)" : ""}. Capture the key ideas and takeaways, not the phrasing.\n\nURL: ${url}\nVideo title: ${pageTitle ?? "unknown"}\n\n${isLong ? "Per-part notes" : "Transcript"}:\n${material}`
        : `Summarize this saved web page for a personal knowledge base${isLong ? " (condensed into per-part notes covering the full text)" : ""}.\n\nURL: ${url}\nPage title: ${pageTitle ?? "unknown"}\n\n${isLong ? "Per-part notes" : "Page text"}:\n${material}`,
    });
    return { ...object, content: pageText };
  } catch (error) {
    console.error("link enrichment failed", error);
    return { title: fallbackTitle, summary: null, tags: [], content: pageText };
  }
}
