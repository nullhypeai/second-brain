import { embed, embedMany } from "ai";
import { aiAvailable, EMBEDDING_MODEL } from "./models";

// Returns null when AI is unconfigured or the call fails, so capture never blocks on it.
export async function embedText(text: string): Promise<number[] | null> {
  const value = text.trim().slice(0, 8000);
  if (!value || !aiAvailable()) return null;
  try {
    const { embedding } = await embed({ model: EMBEDDING_MODEL, value });
    return embedding;
  } catch (error) {
    console.error("embedding failed", error);
    return null;
  }
}

// Batch variant for chunk indexing — one request instead of N. Same graceful
// degradation: null means "carry on without embeddings", never a thrown error.
export async function embedTexts(
  values: string[],
): Promise<number[][] | null> {
  const cleaned = values.map((v) => v.trim().slice(0, 8000)).filter(Boolean);
  if (cleaned.length === 0 || !aiAvailable()) return null;
  try {
    const { embeddings } = await embedMany({
      model: EMBEDDING_MODEL,
      values: cleaned,
    });
    return embeddings;
  } catch (error) {
    console.error("batch embedding failed", error);
    return null;
  }
}

export function embeddingInput(parts: Array<string | null | undefined>) {
  return parts.filter(Boolean).join("\n").trim();
}
