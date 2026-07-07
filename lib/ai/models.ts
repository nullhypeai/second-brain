// Model IDs resolved through the Vercel AI Gateway.
export const CHAT_MODEL = "anthropic/claude-sonnet-5";
export const ENRICH_MODEL = "anthropic/claude-haiku-4.5";
export const EMBEDDING_MODEL = "openai/text-embedding-3-small";
export const EMBEDDING_DIMENSIONS = 1536;

// Locally the gateway needs an API key; on Vercel deployments OIDC covers it.
export function aiAvailable(): boolean {
  return Boolean(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL);
}
