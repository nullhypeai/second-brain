# <img src="public/icon.svg" width="27" height="27" alt="" align="top" /> Second Brain

A personal knowledge base with AI-native recall. Capture notes, links, documents, and tasks; everything is embedded on save so you can search semantically and chat with what you've saved.

Unlike a notes app, it reads what you save: an LLM-maintained wiki layer folds every capture into compounding topic pages, and chat answers that synthesize something new are filed back as notes. It works from any AI conversation over MCP.

**[Install it](SETUP.md)** · **[How it works](ARCHITECTURE.md)** · **[Contributing conventions](AGENTS.md)**

## Stack

- **Next.js 16** (App Router) + TypeScript + Tailwind CSS 4
- **Postgres + pgvector** via Drizzle ORM. One database holds items, embeddings, and wiki pages
- **AI SDK v7** through the **Vercel AI Gateway**: `openai/text-embedding-3-small` for embeddings, `anthropic/claude-haiku-4.5` for link summaries and tags, `anthropic/claude-sonnet-5` for chat
- **Vercel Blob** for document storage, or the local filesystem when self-hosted
- **Stateless server tier.** Every durable byte lives in Postgres, so there is no Redis, session store, or queue to run alongside it

## How it works

- **Capture** (`/`): one box for everything. Plain text → note, `https://…` → link (page is fetched, summarized, and auto-tagged), toggle → task, attach → document (uploaded to Blob; text files are indexed).
- **YouTube links**: the video's caption transcript is fetched (no API key; InnerTube Android client) and the summary is written from the actual content, with the full transcript stored on the item. Falls back to page-description enrichment when captions are unavailable.
- **Long content**: transcripts and articles over ~18k chars are map-reduced (parallel chunk summaries, then synthesis), so a 3-hour podcast's summary covers the whole runtime.
- **Images**: uploaded screenshots, photos, and diagrams are described and their text transcribed by Haiku vision, then embedded, which makes them findable by meaning rather than filename.
- **Search**: every item is embedded on save; the search bar does cosine-similarity search over pgvector (keyword fallback when AI is unconfigured). Ranking blends in a gentle recency boost (`+0.05 × exp(−age/90d)`) so newer items win near-ties against stale near-duplicates; displayed relevance stays raw similarity.
- **Ask** (`/chat`): RAG chat. Your question is embedded, the top matching wiki pages and items are retrieved and handed to Claude as context, and answers cite your saved items.
- **Wiki** (`/wiki`): the synthesis layer, after Karpathy's [LLM-wiki pattern](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f). Items are immutable raw sources; the brain maintains compounding topic pages on top, folding each capture into a related page (or spawning a new one) in the background. A weekly cron (`/api/cron/digest`, Mondays 03:00 UTC) reviews the week's items, finds connections to the older archive, and files a digest page back into the brain. Requires `CRON_SECRET` in production; you can also trigger it from the Wiki page.
- **Auth**: password gate via `proxy.ts` and `APP_PASSWORD`. Auth is off when `APP_PASSWORD` is unset (local dev) and on when it's set (production).
- **File-back**: chat answers that synthesize something new across sources are filed back as `from-chat` notes and folded into the wiki, closing the second half of the Karpathy loop.
- **Lint**: a health-check pass over wiki pages (stale, contradictory, or bloated pages get revised; orphaned ones are deleted). Runs with the weekly cron and on demand from the Wiki page.
- **Mobile capture**: capture from your phone without opening the app first. On **Android**, ⋮ → Add to Home screen installs a PWA that registers in the system share sheet, so any link or text shares straight in. On **iOS**, Safari installs the app but WebKit has no Web Share Target support, so a one-action iOS Shortcut pointed at `/share?text=` gives you the same one tap. Both handle text and links; files and photos go through the attach control inside the app. [SETUP.md](SETUP.md) has both recipes.
- **MCP server** (`/api/mcp`): the brain works from any AI conversation. Three tools: `search_brain` (semantic search over items and wiki), `ask_brain` (RAG answer with the same file-back loop as chat), and `save_to_brain` (full capture pipeline, including URL enrichment, embedding, and wiki fold). Secured by `MCP_TOKEN` bearer auth, which falls open only when the whole app is unauthenticated locally. Connect from Claude Code: `claude mcp add --transport http second-brain https://<your-app>/api/mcp --header "Authorization: Bearer <MCP_TOKEN>"`. From claude.ai: Settings → Connectors → Add custom connector → `https://<your-app>/api/mcp?token=<MCP_TOKEN>` (query-param fallback for clients that can't send headers).

## Quick start

Needs Node 20.9+, a Postgres database with pgvector, and a [Vercel AI Gateway](https://vercel.com/docs/ai-gateway) key.

```bash
git clone https://github.com/nullhypeai/second-brain.git && cd second-brain && npm install
```

```bash
cp .env.example .env.local
```

Set `DATABASE_URL` and `AI_GATEWAY_API_KEY` in `.env.local`, then:

```bash
npm run db:migrate && npm run dev
```

**[SETUP.md](SETUP.md) is the full guide**, covering database options, optional features (password gate, MCP, weekly cron, uploads, phone capture), deployment, and troubleshooting. It is written to be followed by a person or by any coding agent.

## Deploy

```bash
npx vercel
```

Production env vars: `DATABASE_URL`, `AI_GATEWAY_API_KEY`, `BLOB_READ_WRITE_TOKEN`, `APP_PASSWORD` (login password; set this before your first production deploy, or the app is publicly readable), `CRON_SECRET` (any random string, which Vercel sends as a Bearer token when invoking the digest cron), and `MCP_TOKEN` (any random string, the bearer token for the MCP endpoint).

Self-hosting works the same way: `npm run build && npm start` against a plain Postgres URL. Because the server keeps no state between requests, that single process is the whole deployment.

## Roadmap

Data lifecycle (trigger: ~500+ items, or when search first surfaces something stale):

- **Archive tier + usage tracking.** `last_retrieved_at` and `archived_at` on items; search bumps the timestamp, and a monthly job archives long-done tasks and never-retrieved items out of default retrieval (still searchable explicitly, nothing deleted). Slip the two columns into the next schema migration so usage data accumulates early.
- **Capture-time dedupe.** The embedding is already computed on save; check the nearest neighbour first and flag or link near-clones (similarity ≳ 0.9) instead of silently inserting.
- **Item-level lint.** Extend the wiki-lint pattern to raw items: a capped weekly Haiku batch flags superseded or stale items for archiving.
- **Digest consolidation.** Quarterly, roll the 13 weekly digest pages into one and delete the originals.

Features:

- **Non-blocking link enrichment.** Save the raw link immediately and enrich (fetch, Haiku, embedding) in `after()`. Do the Android share path first, since it is fire-and-forget and a pure win; desktop capture only if link saves still feel slow after the sin1 region fix. Known wrinkle: the item shows as a bare URL until enrichment lands, and the list doesn't auto-refresh.
- **Share files from the phone share sheet.** The share target is `method: GET` with text params, so a PDF or photo cannot be shared into the app; those go through the attach control instead. Share Target Level 2 (`method: POST`, `enctype: multipart/form-data`, a `files` param) plus a `/share` route accepting a form POST would fix it. Android only, since iOS implements no share target at all.
- PDF text extraction for uploaded documents
- Video-file understanding via Gemini through the AI Gateway, once video files become a real input (YouTube is already covered by transcripts)
- Backlinks and related-items surfacing on each item
- Browser extension for desktop one-tap capture

Done: capture/enrich/embed pipeline, YouTube transcripts, long-content map-reduce, image understanding, wiki layer (fold, weekly digest, lint), RAG chat with file-back, share-target capture (Android native, iOS via Shortcut), MCP server (2026-07-08), recency-weighted search ranking (2026-07-11).
