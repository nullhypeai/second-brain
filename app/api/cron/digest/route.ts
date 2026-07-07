import { generateWeeklyDigest, lintWiki } from "@/lib/wiki";

export const maxDuration = 300;

// Invoked by Vercel Cron (see vercel.json). The proxy exempts /api/cron/*;
// this route authenticates itself via CRON_SECRET instead.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const page = await generateWeeklyDigest();
  const lint = await lintWiki(5);
  return Response.json({ ok: true, digest: page?.slug ?? null, lint });
}
