# Architecture

How Second Brain works and why it is built this way.

For installation, see [SETUP.md](SETUP.md). For the conventions to respect when changing
the code, see [AGENTS.md](AGENTS.md).

---

## The idea

Most note apps are write-only. You capture diligently, the pile grows, and retrieval decays
until the app is a graveyard with good search. Storage was never the bottleneck. The problem
is that nothing ever *reads* what you saved and does anything with it.

This is an implementation of Andrej Karpathy's
[LLM-wiki pattern](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f), which
proposes a different split:

- **Items are immutable raw sources.** A note, a link, a document, a task. Never rewritten.
- **Pages are LLM-authored synthesis on top.** Each new item is folded into a related topic
  page, or spawns one. Pages compound as you save more.

The consequence is that the knowledge base gets *better* as it grows rather than noisier,
because there is a layer whose whole job is to keep re-reading the raw material and
rewriting the summary of it. Retrieval hits the synthesis first and the raw sources second.

The loop closes when you use it: a chat answer that synthesizes something new across your
sources is filed back as a new item, then folded into the wiki like any other capture.
Thinking with the brain adds to the brain.

---

## The loop

<img src="docs/architecture-loop.svg" alt="Captures become immutable items; items are folded into synthesized wiki pages; retrieval reads both behind a relevance gate; answers that synthesize something new are filed back as new items." width="900" />

The brass arrow is the part that makes it a brain rather than a database: thinking with what
you saved adds to what you saved. The dashed path matters nearly as much. When nothing clears
the relevance gate, the honest answer is that nothing is saved.

<details>
<summary>Same diagram as Mermaid</summary>

```mermaid
flowchart LR
    A[Capture<br/>note · link · doc · task] --> B[Enrich<br/>fetch · summarize · tag]
    B --> C[(Items<br/>immutable)]
    C --> D[Embed<br/>item + chunks]
    D --> E{{Wiki fold}}
    E --> F[(Pages<br/>synthesized)]
    C --> G[Retrieval]
    F --> G
    G --> H[Search / Chat / MCP]
    H -.->|answer synthesizes<br/>something new| A
```

</details>

---

## Data model

Four tables, one Postgres database ([lib/db/schema.ts](lib/db/schema.ts)).

| Table | Purpose |
| --- | --- |
| `items` | Raw captures. `type` (note/link/document/task), title, content, summary, url, tags, done, `embedding vector(1536)`. Never edited by the AI layer. |
| `chunks` | Chunk-level embeddings for long items. `item_id` (cascade delete), `idx`, content, embedding. Short items have none. |
| `pages` | The wiki. `slug`, `kind` (topic/digest), title, content, `source_ids[]`, embedding, `linted_at`. |
| `brain_identity` | Single row. Records which brain this database belongs to. See *Instance isolation*. |

Every vector column carries an HNSW index with `vector_cosine_ops`. One database holds the
records and the vectors together, so there is no separate vector store to keep in sync. At
personal scale that simplifies operations without costing anything in retrieval quality.

### Why chunks exist

A single embedding over a 60k-character transcript averages out to noise, and the embedding
call truncates at 8k characters anyway. Measured on a 64k-char item: the item vector alone
scored **0.266** against a query its own text directly answered, below the 0.30 relevance
gate, so the item was being dropped from retrieval entirely. With chunk-level embeddings,
best-of-item-or-chunk scored **0.500** and ranked first.

Content over `CHUNK_THRESHOLD` (4,000 chars) is split and embedded piecewise alongside the
item vector. Both probes are index-backed top-k queries.

---

## Capture

[app/actions.ts](app/actions.ts) → [lib/capture.ts](lib/capture.ts), shared with the MCP
server so every entry point behaves identically.

One input box classifies what you gave it:

- **Plain text** → note (or task, with the toggle)
- **URL** → link. The page is fetched, summarized, and auto-tagged by Claude Haiku
  ([lib/ai/enrich.ts](lib/ai/enrich.ts))
- **YouTube URL** → the caption transcript is fetched via the InnerTube `ANDROID` client and
  the summary is written from the actual content, with the full transcript stored on the
  item. The watch page's `timedtext` URLs return empty bodies without a proof-of-origin
  token, hence InnerTube; captions come back as srv3 XML and are parsed from `<p>` elements.
  Falls back to page-description enrichment when captions are unavailable.
- **File** → document. Text files are extracted and indexed. Images up to 4.5MB go through
  Haiku vision: the description becomes the summary and OCR'd text becomes the content, so
  a screenshot is findable by what it depicts rather than by its filename.

**Long content** (>18k chars) is map-reduced: 14k-char chunks, capped at 12, summarized in
parallel by Haiku, then synthesized into one summary. A three-hour podcast gets a summary
covering the whole runtime instead of the first twenty minutes.

Everything is embedded on save. The wiki fold runs in `after()`, so it never blocks the
response.

---

## Retrieval

Three consumers (the search box, chat, and MCP) share one pipeline
([lib/search.ts](lib/search.ts), [lib/brain.ts](lib/brain.ts)).

**Ranking.** Cosine similarity over pgvector, plus a deliberately gentle recency boost:

```
score = similarity + 0.05 × exp(−age / 90 days)
```

At most +0.05 for a brand-new item, about +0.02 at 90 days, negligible after a year. Enough
to break near-ties in favour of the fresher of two near-duplicates, and too small to let
recency beat relevance. The displayed relevance number stays raw similarity.

The re-ranking happens in application code over `max(limit × 3, 30)` candidates rather than
in SQL, because sorting by a computed expression in SQL makes the HNSW index unusable and
degrades the query to a sequential scan.

**Relevance gating.** Chat retrieval applies a floor: `MIN_SIMILARITY = 0.3` for items and
`0.2` for wiki pages. When nothing clears it, the model is instructed to say the brain has
nothing saved on the topic, and to cite nothing, before optionally helping from general
knowledge and labelling it as such.

This is the most important behavioural decision in the app. An ungated RAG system always
retrieves *something*, and a helpful model will always find a way to connect it to your
question. That produces answers confidently grounded in material that does not support them.
A brain that admits it knows nothing is worth more than one that improvises, because the
whole value of the tool is that the citation can be trusted.

**No keyword index?** Correct, by design at this scale. When AI is unconfigured, search falls
back to `ILIKE` matching so the app still functions, but hybrid BM25 and vector search is not
worth the complexity for a personal corpus.

---

## The wiki layer

[lib/wiki.ts](lib/wiki.ts). Three background operations, all LLM-driven with structured
output.

**Fold** (`updateWikiForItem`, on every capture). Find the most similar existing pages, then
let the model decide: *update* an existing page with the new material, *create* a new topic
page, or *skip*. Not everything deserves a page, and forcing one for every capture is how you
get a wiki full of stubs.

**Digest** (`generateWeeklyDigest`, Mondays 03:00 UTC via cron). Reviews the week's items,
looks for connections into the older archive, and files a digest page back into the brain as
a first-class page.

**Lint** (`lintWiki(5)`, same cron). Rotates through pages by `linted_at`, oldest first, and
checks a handful per run for staleness, contradiction, and bloat, revising what is fixable
and deleting pages whose sources are gone. Without this, synthesized pages accumulate
contradictions silently, because nothing else ever re-reads them.

### The irreversibility this creates

Folding *fuses* sources into new prose. It does not append or annotate; it rewrites the page
as a single coherent piece. That is what makes the wiki valuable, and it is also what makes
mixing content from two different brains unrecoverable. Once material from two sources is
blended into one paragraph, no column, tag, or scope filter can separate it again. This is
the reason for the isolation guard below.

---

## Interfaces

| Surface | Path | Notes |
| --- | --- | --- |
| **Web** | `/`, `/chat`, `/wiki` | Capture, RAG chat, browsable synthesis |
| **Share target** | `/share` | GET reading `title`, `text`, `url`. Native in the Android share sheet; reachable on iOS through a user-made Shortcut. Text and links only |
| **MCP server** | `/api/mcp` | `search_brain`, `ask_brain`, `save_to_brain` |
| **Cron** | `/api/cron/digest` | Weekly digest and wiki lint |

The **MCP server** is what makes this more than a website. Registering it with an AI client
puts the brain inside any conversation: the assistant can search it before answering, and
save to it without you leaving the chat. `ask_brain` runs the same file-back loop as the web
chat, so synthesis produced in an external client still compounds back into the wiki.

It is `mcp-handler` over streamable HTTP, authenticated with a bearer token, with a `?token=`
query fallback for clients that cannot send custom headers. SSE is disabled deliberately;
see the next section.

**Mobile capture splits by platform**, and the split is not symmetric.
[app/manifest.ts](app/manifest.ts) declares `share_target` as `method: GET` with `title`,
`text`, and `url`. Android's Chrome implements the Web Share Target API, so installing the
PWA puts the app in the system share sheet directly. WebKit does not implement it, so on
iOS the installed app never appears there. The route survives that gap by being an ordinary
GET: `/share?text=<url>` captures from anything that can open a URL, which is what makes a
one-action iOS Shortcut a complete substitute. [app/share/page.tsx](app/share/page.tsx)
prefers an explicit `url` param, then a URL found inside `text`, then the raw text, because
Android frequently puts the shared link in `text`.

Files are the honest limitation. The manifest declares no `files` param, so no phone can
share a PDF or photo into the app from the system share sheet. Those go through the attach
control in the capture box, which is a plain file input and works in any mobile browser.
Supporting shared files needs Share Target Level 2 (`method: POST`,
`enctype: multipart/form-data`, a `files` entry) and a `/share` route that accepts a form
POST. Android only, since iOS has no share-target support to extend.

---

## Runtime

**Next.js 16 App Router**, TypeScript, Tailwind 4. Middleware lives in `proxy.ts`, which is
what Next 16 renamed `middleware` to.

### The server tier holds no state

Every durable byte lives in Postgres (plus blob storage for uploaded files). No request
leaves anything behind in the process that serves it. Four consequences, each of which is
otherwise a separate mystery in this codebase:

1. **No Redis.** The MCP server runs streamable HTTP with `disableSse: true`
   ([app/api/[transport]/route.ts](app/api/[transport]/route.ts)). SSE would hold a session
   across an open event stream, which `mcp-handler` backs with Redis. Disabling it removes
   the dependency entirely.
2. **No session store.** The auth cookie is `SHA-256("second-brain:" + APP_PASSWORD)`
   ([lib/auth.ts](lib/auth.ts)), derived rather than issued, so any process can validate it
   without a shared table.
3. **Self-hosting is one process.** `npm run build && npm start` next to a Postgres is the
   entire deployment. There is no queue, cache, or sidecar to supervise.
4. **Instances differ by configuration alone.** Because nothing is coordinated in memory, a
   second brain is the same code with a different `BRAIN_SCOPE`, database, and storage. See
   *Instance isolation*.

**What it costs.** Chat is stateless too: the client holds the conversation and re-sends the
full `messages` array every turn ([app/api/chat/route.ts](app/api/chat/route.ts)), so a long
thread is re-tokenized on each request and gets more expensive as it grows. Nothing persists
conversations server-side either, so history does not follow you across devices. The only
durable trace of a chat is what the file-back judge decides is worth saving. For single-user
personal scale that trade is worth it; for a multi-user product it would not be.

### Everything else

**Auth** is a single password gate. `APP_PASSWORD` set turns it on; unset turns it off for
local development. The proxy exempts `/api/cron/*` and `/api/mcp`, which authenticate
themselves with their own tokens, and preserves the intended destination across the login
round trip so a shared link still lands on `/share`.

**Two database drivers, one codebase** ([lib/db/index.ts](lib/db/index.ts)): a Neon URL
selects the serverless HTTP driver, anything else uses `node-postgres`. The Neon HTTP driver
cannot talk to a plain Postgres at all, so self-hosting requires the branch. One caveat is
documented in the file: the Neon instance is cast to the node-postgres type so callers have
one type to program against, which makes `db.transaction()` type-check on a driver that does
not support transactions at runtime.

**Two storage backends** ([lib/storage.ts](lib/storage.ts)): Vercel Blob when
`BLOB_READ_WRITE_TOKEN` is set, local filesystem when not. Local files are served by an
authenticated route rather than statically, because the proxy's matcher deliberately skips
static-looking paths and would leave them unprotected.

**Models** ([lib/ai/models.ts](lib/ai/models.ts)), all through the Vercel AI Gateway as plain
strings, with no provider SDKs:

| Role | Model |
| --- | --- |
| Chat | `anthropic/claude-sonnet-5` |
| Enrichment, vision, wiki, lint | `anthropic/claude-haiku-4.5` |
| Embeddings | `openai/text-embedding-3-small` (1536 dims) |

**Graceful degradation is a design rule.** Every enrichment and embedding call is wrapped so
that capture never fails because a model is unavailable or unconfigured. You get a saved item
with no summary instead of a lost thought. The one deliberate exception is the scope guard,
placed *outside* those try/catch blocks precisely so it can never be swallowed.

---

## Instance isolation

The codebase supports running several independent brains, for example a personal one and a
separate one scoped to work, that must never share data. They differ by **configuration, not
code**: same repository, different `BRAIN_SCOPE`, database, storage, and process.

The guard ([lib/db/scope.ts](lib/db/scope.ts)) works like this: the database itself records
which brain it is, in `brain_identity`, claimed on first boot. Every write path asserts that
the running process agrees with that record. A mismatch throws and refuses to touch the
database. It **fails closed**, and a mismatch means stop rather than override.

Two things make this stricter than it might look:

1. **`BRAIN_SCOPE` must be set at build time**, not just runtime, because prerendered pages
   bake the header, title, and theme colour from [lib/brand.ts](lib/brand.ts). An instance
   built without it renders the wrong identity while the database guard is working correctly.
   That is the worst failure mode, since the UI is what tells you which brain you are typing
   into.
2. **Cross-brain retrieval must never be wired into `buildBrainContext`.** `fileAnswerBack`
   writes chat synthesis back as an item and immediately folds it into the wiki, so a read
   from another brain would become a permanent, blended write. Federation belongs at the
   client level: register both MCP endpoints and let a human pick the target.

Full rules in [AGENTS.md](AGENTS.md).

---

## Deliberate omissions

Things that look missing and are not oversights:

- **No hybrid keyword and vector search.** Not worth the complexity below a few thousand
  items.
- **No multi-user support.** Single-user by design; auth is one password rather than accounts.
- **No archive tier, dedupe, or item-level lint yet.** All designed, all deferred until
  ~500+ items, because tuning lifecycle policy against a small corpus produces rules fitted
  to noise. The roadmap in [README.md](README.md) records the trigger conditions.
- **No edit history on items.** Items are immutable; the wiki is where revision happens.
- **No transactions on the hosted path.** Neon's HTTP driver does not support them, and
  nothing in the write path currently needs atomicity across statements.

---

## Cost

Personal use is typically cents per day. Embedding is nearly free. The recurring cost is wiki
synthesis (one Haiku call per capture, plus the weekly digest and lint) and chat, which uses
Sonnet. Everything except chat runs on Haiku for exactly this reason.
