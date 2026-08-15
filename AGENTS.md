<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Second Brain: project context

Personal knowledge base with AI-native recall (Karpathy LLM-wiki pattern). Next.js 16 with
Postgres/pgvector and AI SDK v7, deployable on Vercel or self-hosted.

**This repository is public.** Everything in it, including code, comments, commit messages,
and this file, is world-readable. See "The publication boundary" below before you write
anything down.

New here? [SETUP.md](SETUP.md) is the step-by-step install guide.
[ARCHITECTURE.md](ARCHITECTURE.md) explains how the pieces fit together.

## ⚠️ Instance isolation: read before changing retrieval, capture, wiki, or DB config

This codebase is built to run as **multiple independent instances** that must never share
data, for example a personal brain and a separate one scoped to work. Instances differ by
**configuration, not code**: same repository, different `BRAIN_SCOPE`, database, storage, and
process.

| | `BRAIN_SCOPE=personal` | `BRAIN_SCOPE=work` |
| --- | --- | --- |
| Database | its own | its own, never shared |
| Storage | Vercel Blob, or local filesystem | Vercel Blob, or local filesystem |
| Hosting | Vercel or self-hosted | Vercel or self-hosted |

**THE INVARIANT: content must NEVER cross from one instance into another.**
Violation is irreversible, so this outranks convenience, cleverness, and "it's just a
quick test."

**Why it's irreversible:** `updateWikiForItem` in [lib/wiki.ts](lib/wiki.ts) folds items
into LLM-authored topic pages that *fuse* sources into new prose. Once content from one
instance merges into a page that also cites another's items, it cannot be extracted, not for
offboarding and not for a legal hold. A `scope` column cannot un-blend a completed merge.
Each instance must remain deletable in full, on one day's notice, with zero impact on the
others.

**The one code path that turns a read into permanent corruption:** `fileAnswerBack` in
[lib/brain.ts](lib/brain.ts) writes chat synthesis back as a `from-chat` note and
immediately calls `updateWikiForItem`. So *any* cross-instance retrieval wired into
`buildBrainContext` would silently persist foreign content and blend it into the wiki.

### Rules for every agent, LLM, and chat session

1. **Never wire cross-instance reads into `lib/brain.ts`, `lib/search.ts`, or the chat
   route.** Federation happens only at the client level, by registering both MCP endpoints,
   where a human explicitly picks the `save_to_brain` target.
2. **Never share storage or env between instances.** Separate DB, separate file storage,
   separate process, separate `.env.local`.
3. **Never weaken or bypass the `BRAIN_SCOPE` guard** ([lib/db/scope.ts](lib/db/scope.ts)).
   It fails closed by design; a mismatch means *stop*, not *override*.
4. **Keep instance-specific material out of this repo.** Content domains, taxonomies,
   retention policies, deployment hostnames, and org-specific prompts belong in that
   instance's own private configuration. See the publication boundary below.
5. **Keep this section current.** If you change how isolation works, update it in the same
   change. Silently drifting docs are a defect, not a nit.

⚠️ **`BRAIN_SCOPE` must be set at BUILD time, not just at runtime.** Statically prerendered
pages bake the header, title, and theme colour from [lib/brand.ts](lib/brand.ts) at build
time. An instance built without the variable renders the default identity in its header even
though the database guard is working correctly. That is the worst kind of failure here,
because the UI is what tells you which brain you're typing into.

## The publication boundary

Instance isolation protects the *data*. This protects the *repository*, and it is a separate
boundary with a different blast radius: a data mix is irreversible but private, whereas
anything committed here is public immediately and permanently, in the file, in the git
history, and in every clone.

**Write every file in this repo as if it were already published, because it is.** That
includes code comments and commit messages, which are the easiest place to leak by accident:
the honest rationale for generic code is often specific to one deployment.

Anything that names a private deployment, an employer, an internal tool, a hostname, or a
personal operational detail goes in **`AGENTS.local.md`**, which is untracked via
`.gitignore` and present only on the machine that needs it. Agents should read it when it
exists and never create a tracked copy of it.

## Architecture

Full detail in [ARCHITECTURE.md](ARCHITECTURE.md). In brief:

- **Next.js 16** App Router with TypeScript and Tailwind 4. Middleware is `proxy.ts` (Next 16 renamed `middleware` to `proxy`). Password gate: `APP_PASSWORD` set means auth on (prod), unset means auth off (local dev). Login preserves destination via validated `?next=`.
- **Postgres + pgvector** via Drizzle. [lib/db/index.ts](lib/db/index.ts) picks the driver from `DATABASE_URL`: `neon-http` for Neon, `node-postgres` for a plain Postgres. [lib/db/schema.ts](lib/db/schema.ts) holds `items` (note|link|document|task), `chunks` (chunk-level embeddings for long items), `pages` (LLM-maintained wiki, kind topic|digest, with `linted_at` rotating the lint queue), and `brain_identity` (the scope claim). All vectors are `vector(1536)` with HNSW indexes. Migrations: `npm run db:generate` then `npm run db:migrate` ([drizzle.config.ts](drizzle.config.ts) loads `.env.local` itself).
- **The server tier is stateless.** Every durable byte is in Postgres or blob storage, which is why there is no Redis (the MCP route sets `disableSse: true`), no session table (the auth cookie is derived from `APP_PASSWORD` rather than issued), and no sidecar to self-host. Do not introduce in-memory state that a second process would need to see; put it in Postgres or pass it per request.
- **AI SDK v7 through the Vercel AI Gateway.** Models are plain strings in [lib/ai/models.ts](lib/ai/models.ts): chat `anthropic/claude-sonnet-5`, enrichment/vision `anthropic/claude-haiku-4.5`, embeddings `openai/text-embedding-3-small` (1536 dims). **Do not trust memorized AI SDK APIs. Read `node_modules/ai/docs/` first.**
- **Storage** ([lib/storage.ts](lib/storage.ts)) switches on `BLOB_READ_WRITE_TOKEN`: Vercel Blob when set, local filesystem when not, served by the authenticated [app/files/[key]/route.ts](app/files/[key]/route.ts) because `proxy.ts`'s matcher skips static-looking paths.

## Data flow

- **Capture** ([app/actions.ts](app/actions.ts)): plain text becomes a note or task; a URL becomes a link enriched by [lib/ai/enrich.ts](lib/ai/enrich.ts). YouTube URLs get a transcript via the InnerTube `ANDROID` client (the watch page's timedtext URLs return empty bodies without a proof-of-origin token; srv3 XML `<p>` parsing). Content over 18k chars is map-reduced (14k-char chunks, max 12, parallel Haiku, then synthesis). Everything is embedded on save, and content over `CHUNK_THRESHOLD` also gets chunk-level embeddings ([lib/chunk.ts](lib/chunk.ts)). `after()` folds each item into the wiki (`updateWikiForItem` in [lib/wiki.ts](lib/wiki.ts): update, create, or skip topic pages).
- **Upload** ([app/api/upload/route.ts](app/api/upload/route.ts)): storage plus text-file extraction; images up to 4.5MB go to Haiku vision (`enrichImage`), where the description becomes the summary and OCR becomes the content.
- **Chat** ([app/api/chat/route.ts](app/api/chat/route.ts)): RAG over top items, chunks, and wiki pages, gated on a relevance floor so an unrelated question gets an honest "nothing saved" instead of a force-fit. After streaming, a Haiku judge files genuine synthesis back as a `from-chat` note (Karpathy loop). Retrieval, prompt, and file-back live in [lib/brain.ts](lib/brain.ts); the capture pipeline is in [lib/capture.ts](lib/capture.ts). Both are shared with MCP.
- **MCP server** ([app/api/[transport]/route.ts](app/api/[transport]/route.ts), endpoint `/api/mcp`): `mcp-handler` over streamable HTTP only (SSE is disabled because it would need Redis), exposing `search_brain`, `ask_brain`, and `save_to_brain`. Auth is `Authorization: Bearer $MCP_TOKEN`, with a `?token=` fallback for header-less clients. `/api/mcp` is exempt in `proxy.ts`.
- **Cron** Mondays 03:00 UTC hits `/api/cron/digest` (Bearer `CRON_SECRET`; the path is exempt from the auth proxy): weekly digest page plus `lintWiki(5)`, which revises stale pages and deletes orphaned ones.
- **Mobile capture**: `/share` is a GET route reading `title`, `text`, and `url`, declared as the PWA `share_target` in [app/manifest.ts](app/manifest.ts). Android registers it in the system share sheet natively; iOS has no Web Share Target support in WebKit, so it is driven by a user-created Shortcut opening the same URL. Text and links only, since the manifest declares no `files` param. Keep `/share` working as a plain GET: that is what keeps the iOS path possible at all.

## Conventions & gotchas

- Env lives in `.env.local`. Start from [.env.example](.env.example). `DATABASE_URL` and `AI_GATEWAY_API_KEY` are the only ones needed for a working local install; the rest are opt-in. The file may lack a trailing newline after manual edits, so check before appending.
- Verify with `npm run lint && npm run build` (pass a placeholder `DATABASE_URL` to build without env).
- Deploys and writes to a hosting provider's production env are permission-gated for agents. Prepare the exact commands for a human to run. On a Vercel project wired to this repo, pushing the default branch **is** a production deploy.
- Date formatting must pin a locale (`toLocaleDateString("en-US", ...)`), because a server/client locale mismatch causes hydration errors.
- AI calls degrade gracefully by design: every enrichment and embedding is wrapped so capture never fails because AI is down or unconfigured. The `BRAIN_SCOPE` guard is deliberately placed *outside* those try/catch blocks so it can never be swallowed.
- **Prose style:** no em-dashes, no emoji in body copy, no generic CTAs. Use a colon, comma, or a second sentence instead. The `nextjs-agent-rules` block above is tool-generated and exempt.

## Next steps

The roadmap lives in [README.md](README.md). Data-lifecycle items (archive tier, dedupe, item
lint, digest consolidation) are deliberately deferred until ~500+ items. Features: PDF
extraction, video understanding, backlinks, browser extension.
