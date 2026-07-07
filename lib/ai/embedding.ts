import { embed } from "ai";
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

export function embeddingInput(parts: Array<string | null | undefined>) {
  return parts.filter(Boolean).join("\n").trim();
}
