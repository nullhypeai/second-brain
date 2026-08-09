<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Second Brain — project context

Personal knowledge base with AI-native recall (Karpathy LLM-wiki pattern). Live at https://second-brain-henna-nine.vercel.app — Vercel project `second-brain` is connected to the private GitHub repo `saikiranandula/second-brain`, so **`git push` to main IS a production deploy**.

## ⚠️ Instance isolation — read before changing retrieval, capture, wiki, or DB config

This codebase runs as **two independent instances** that must never share data:

| | Personal brain | Work brain |
| --- | --- | --- |
| Content | Personal notes, links, documents | Infotechtion work context (own notes, own docs, consented Teams recaps) |
| Hosting | Vercel + Neon (`sin1`) | Self-hosted, WSL2 on an always-on Windows laptop |
| Storage | Vercel Blob | Local filesystem |
| Repo | This one (public, MIT) | Private fork, pulls generic changes from here |
| `BRAIN_SCOPE` | `personal` | `work` |

**THE INVARIANT: work-brain content must NEVER be written into the personal brain.**
Violation is irreversible, so this outranks convenience, cleverness, and "it's just a
quick test."

**Why it's irreversible:** `updateWikiForItem` in [lib/wiki.ts](lib/wiki.ts) folds items
into LLM-authored topic pages that *fuse* sources into new prose. Once work content
merges into a page that also cites personal items, it cannot be extracted — not for
offboarding, not for a legal hold. A `scope` column cannot un-blend a completed merge.
The work brain must remain deletable in full, on one day's notice, with zero impact here.

**The one code path that turns a read into permanent corruption:** `fileAnswerBack` in
[lib/brain.ts](lib/brain.ts) writes chat synthesis back as a `from-chat` note and
immediately calls `updateWikiForItem`. So *any* cross-brain retrieval wired into
`buildBrainContext` would silently persist foreign content and blend it into the wiki.

### Rules for every agent, LLM, and chat session

1. **Never wire cross-brain reads into `lib/brain.ts`, `lib/search.ts`, or the chat
   route.** Federation happens only at the Claude-app level by registering both MCP
   endpoints, where a human explicitly picks the `save_to_brain` target.
2. **Never share storage or env between instances** — separate DB, separate file storage,
   separate process, separate `.env.local`.
3. **Never weaken or bypass the `BRAIN_SCOPE` guard** ([lib/db/scope.ts](lib/db/scope.ts)).
   It fails closed by design; a mismatch means *stop*, not *override*.
4. **Never commit work-specific code here.** Recap prompts, retention policy, and
   Infotechtion taxonomy belong in the private fork. This repo is open-source.
5. **Keep this section current.** If you change how isolation works, update it in the same
   change. Silently drifting docs are a defect, not a nit.

⚠️ **`BRAIN_SCOPE` must be set at BUILD time, not just at runtime.** Statically prerendered
pages bake the header, title, and theme colour from [lib/brand.ts](lib/brand.ts) at build
time. A work instance built without the variable renders "Second Brain" in its header even
though the database guard is working correctly — the worst kind of failure here, because
the UI is what tells you which brain you're typing into.

## Architecture

- **Next.js 16** App Router + TypeScript + Tailwind 4. Middleware is `proxy.ts` (Next 16 renamed `middleware` → `proxy`). Password gate: `APP_PASSWORD` set = auth on (prod); unset = auth off (local dev). Login preserves destination via validated `?next=`.
- **Neon Postgres + pgvector** via Drizzle. [lib/db/schema.ts](lib/db/schema.ts): `items` (note|link|document|task; `embedding vector(1536)`, HNSW index) and `pages` (LLM-maintained wiki, kind topic|digest; `linted_at` rotates the lint queue). Migrations: `npm run db:generate` then `npm run db:migrate` ([drizzle.config.ts](drizzle.config.ts) loads `.env.local` itself).
- **AI SDK v7 through the Vercel AI Gateway** — models are plain strings in [lib/ai/models.ts](lib/ai/models.ts): chat `anthropic/claude-sonnet-5`, enrichment/vision `anthropic/claude-haiku-4.5`, embeddings `openai/text-embedding-3-small` (1536 dims). **Do not trust memorized AI SDK APIs — read `node_modules/ai/docs/` first.**
- **Vercel Blob** (public store) for uploads.

## Data flow

- **Capture** ([app/actions.ts](app/actions.ts)): plain text → note/task; URL → link enriched by [lib/ai/enrich.ts](lib/ai/enrich.ts). YouTube URLs: transcript via InnerTube `ANDROID` client (the watch page's timedtext URLs return empty bodies without a proof-of-origin token; srv3 XML `<p>` parsing). Content >18k chars is map-reduced (14k-char chunks, ≤12, parallel Haiku, then synthesis). Everything embedded on save; `after()` folds each item into the wiki (`updateWikiForItem` in [lib/wiki.ts](lib/wiki.ts): update/create/skip topic pages).
- **Upload** ([app/api/upload/route.ts](app/api/upload/route.ts)): Blob + text-file extraction; images ≤4.5MB → Haiku vision (`enrichImage`): description → summary, OCR → content.
- **Chat** ([app/api/chat/route.ts](app/api/chat/route.ts)): RAG over top items + wiki pages; after streaming, a Haiku judge files genuine synthesis back as a `from-chat` note (Karpathy loop). Retrieval/prompt/file-back live in [lib/brain.ts](lib/brain.ts); the capture pipeline in [lib/capture.ts](lib/capture.ts) — both shared with MCP.
- **MCP server** ([app/api/[transport]/route.ts](app/api/[transport]/route.ts), endpoint `/api/mcp`): `mcp-handler` (streamable HTTP only; SSE disabled — needs Redis) exposing `search_brain` / `ask_brain` / `save_to_brain`. Auth: `Authorization: Bearer $MCP_TOKEN` (or `?token=` fallback for header-less clients like claude.ai custom connectors); with `MCP_TOKEN` unset the endpoint is open only when `APP_PASSWORD` is also unset (local dev). `/api/mcp` is exempt in `proxy.ts`. Connect: `claude mcp add --transport http second-brain https://<app>/api/mcp --header "Authorization: Bearer <token>"`.
- **Cron** Mondays 03:00 UTC → `/api/cron/digest` (Bearer `CRON_SECRET`; the path is exempt from the auth proxy): weekly digest page + `lintWiki(5)` (revise stale / delete orphaned pages).
- **Android capture**: installable PWA with a share target → `/share` auto-captures shared text/URLs.

## Conventions & gotchas

- Env in `.env.local`: `DATABASE_URL`, `AI_GATEWAY_API_KEY`, `BLOB_READ_WRITE_TOKEN` (`APP_PASSWORD`, `CRON_SECRET`, `MCP_TOKEN` prod-only). File may lack a trailing newline after manual edits — check before appending.
- Verify with `npm run lint && npm run build` (pass a placeholder `DATABASE_URL` to build without env). Dev server via `.claude/launch.json` (`preview_start`).
- Writing secrets to Vercel prod env and running prod deploys are permission-gated for agents — prepare exact commands for the user to run (or push to main for deploys).
- Date formatting must pin a locale (`toLocaleDateString("en-US", ...)`) — server/client locale mismatch causes hydration errors.
- AI calls degrade gracefully by design: every enrichment/embedding is wrapped so capture never fails because AI is down or unconfigured.

## Next steps

MCP server shipped (2026-07-08, `MCP_TOKEN` set in prod); recency-weighted search ranking shipped (2026-07-11). The roadmap lives in [README.md](README.md) — data-lifecycle items (archive tier, dedupe, item lint, digest consolidation) are deliberately deferred until ~500+ items; features: PDF extraction, video understanding, backlinks, browser extension.
