import { cookies } from "next/headers";
import { AUTH_COOKIE, authToken } from "@/lib/auth";
import { contentTypeFor, readLocalDocument } from "@/lib/storage";

// Serves locally-stored uploads for the self-hosted (work) instance.
//
// This route authenticates itself rather than relying on proxy.ts: the proxy matcher
// deliberately skips paths ending in .svg/.png/.webmanifest for static assets, and an
// upload named "photo.png" would otherwise slip straight through the password gate.
//
// Inline HTML and SVG can execute script on this origin, so they are forced to download
// instead of rendering. Everything else is served inline with sniffing disabled.
const FORCE_DOWNLOAD = new Set(["image/svg+xml", "text/html; charset=utf-8"]);

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ key: string }> },
) {
  const token = await authToken();
  if (token) {
    const jar = await cookies();
    if (jar.get(AUTH_COOKIE)?.value !== token) {
      return new Response("Unauthorized", { status: 401 });
    }
  }

  const { key } = await params;
  const file = await readLocalDocument(decodeURIComponent(key));
  if (!file) return new Response("Not found", { status: 404 });

  const contentType = contentTypeFor(key);
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": FORCE_DOWNLOAD.has(contentType)
        ? "attachment"
        : "inline",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
