export const AUTH_COOKIE = "sb_auth";

// Auth is enabled only when APP_PASSWORD is set (production). Locally it stays off.
export async function authToken(): Promise<string | null> {
  const password = process.env.APP_PASSWORD;
  if (!password) return null;
  const data = new TextEncoder().encode(`second-brain:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
