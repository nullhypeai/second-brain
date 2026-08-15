# Setting up Second Brain

A step-by-step install guide. Written to be followed by a person, or by any coding agent
(Claude Code, Codex, Cursor, Aider, Gemini CLI, or anything else) working on that person's
behalf.

Time: about 15 minutes to a running local install. You need a Postgres database and one API
key. Postgres is the only service you have to run: the server keeps no state between
requests, so there is no Redis, queue, or session store to set up alongside it.

---

## Instructions for an AI agent following this document

If you are an agent, follow this contract. It is short and it matters.

1. **Work top to bottom. Do not skip a step's verification.** Every step ends with a
   `Verify` block that says what success looks like. If the actual output does not match,
   stop and fix that step before continuing. Do not proceed on the assumption that it
   probably worked.
2. **Never ask the user to paste a secret into the chat, and never type one there
   yourself.** Connection strings, API keys, and passwords go into `.env.local`, which the
   user edits. Your job is to tell them exactly which variable to set and where to get its
   value. If you need to know whether a variable is set, check whether it is non-empty.
   Do not print it.
3. **Never commit `.env.local`** or any file containing real credentials. `.gitignore`
   already excludes it; do not override that.
4. **Ask before anything that costs money, deploys, or is hard to undo.** That includes
   creating paid cloud resources, deploying to production, dropping a database, and
   force-pushing.
5. **Run one command at a time and read its output.** Several steps produce warnings that
   are expected and harmless; the `Verify` blocks tell you which.
6. **If a step fails in a way this document does not cover**, say so plainly and stop.
   Report the actual error text. Do not improvise schema changes or edit migration files in
   `drizzle/` to get past an error.
7. **Read [AGENTS.md](AGENTS.md) before you change code.** It contains a data-isolation
   invariant that is irreversible if violated.

---

## Prerequisites

| Requirement | Notes |
| --- | --- |
| **Node.js 20.9 or newer** | Next.js 16 requires it. Run `node --version` to check. Node 22 LTS is a good default. |
| **npm** | Ships with Node. pnpm, yarn, and bun work too; commands below use npm. |
| **A Postgres database with pgvector** | Either a hosted Neon database (easiest) or a local Postgres 14+ with the `pgvector` extension installed. See Step 2. |
| **A Vercel AI Gateway key** | One key covers the Anthropic and OpenAI models this app uses. Free to create. See Step 3. |
| **git** | To clone the repo. |

You do **not** need a Vercel account to run this locally, and you do not need to deploy it
anywhere. It runs fine as a local app against a local database.

---

## Step 1: Clone and install

```bash
git clone https://github.com/nullhypeai/second-brain.git
```

```bash
cd second-brain && npm install
```

**Verify:** `npm install` finishes without `ERR!` lines, and a `node_modules/` directory
exists. Deprecation warnings from transitive dependencies are normal and can be ignored.

---

## Step 2: Get a Postgres database

The app stores everything (items, embeddings, wiki pages) in one Postgres database with the
[pgvector](https://github.com/pgvector/pgvector) extension. Pick **one** of these.

### Option A: Neon (hosted, recommended)

Easiest, has a free tier, and pgvector is available by default.

1. Create an account at [neon.tech](https://neon.tech), or via the
   [Vercel Marketplace](https://vercel.com/marketplace/neon) if you plan to deploy on Vercel.
2. Create a project. Any region works; if you later deploy, pick one near your users.
3. Copy the connection string. It looks like
   `postgresql://user:password@ep-xxx.region.aws.neon.tech/neondb?sslmode=require`.

The app detects a Neon URL and uses Neon's serverless HTTP driver automatically.

### Option B: Local Postgres

Use this if you want everything on your own machine.

macOS with Homebrew:

```bash
brew install postgresql@16 pgvector && brew services start postgresql@16
```

Debian/Ubuntu:

```bash
sudo apt install postgresql postgresql-16-pgvector
```

Then create a database:

```bash
createdb secondbrain
```

Your connection string is `postgresql://localhost:5432/secondbrain`. Add `user:password@` if
your Postgres requires authentication.

**The `pgvector` extension must be installed on the server**, not just requested by the app.
The app's first migration runs `CREATE EXTENSION IF NOT EXISTS vector`, which fails if the
extension files are not present. That is what the `pgvector` and `postgresql-16-pgvector`
packages above provide.

**Verify (either option):** you have a connection string. Test it if you have `psql`:

```bash
psql "<your-connection-string>" -c "SELECT 1"
```

Expect a one-row result. If this fails, fix connectivity before continuing, because every
later step depends on it.

---

## Step 3: Get an AI Gateway key

The app reaches Anthropic and OpenAI models through the
[Vercel AI Gateway](https://vercel.com/docs/ai-gateway), so one key covers all three models
it uses: Claude Sonnet for chat, Claude Haiku for enrichment and vision, and OpenAI
`text-embedding-3-small` for embeddings.

1. Go to [vercel.com/ai-gateway](https://vercel.com/ai-gateway) and sign in.
2. Create an API key.
3. Copy it. It starts with `vck_`.

**Note on cost:** usage is billed per token by the underlying providers. Personal use is
typically cents per day, but it is not zero. Embedding is very cheap; chat and wiki synthesis
are where the cost is.

**Without this key the app still runs.** Capture works, and search falls back to keyword
matching, but there is no enrichment, no semantic search, no chat, and no wiki. That is a
useful way to try the UI and a poor way to use the product.

---

## Step 4: Configure environment

```bash
cp .env.example .env.local
```

Open `.env.local` and set two values:

- `DATABASE_URL`, the connection string from Step 2
- `AI_GATEWAY_API_KEY`, the key from Step 3

Leave everything else as-is for now. The optional variables are covered in Step 8.

> **Agents:** do not ask the user to paste these values to you. Tell them which two variables
> to fill in, and continue once they confirm. `.env.local` is gitignored; keep it that way.

**Verify:** both variables are present and non-empty.

```bash
grep -c -E '^(DATABASE_URL|AI_GATEWAY_API_KEY)=.+' .env.local
```

Expect `2`. This prints a count, not the values.

---

## Step 5: Create the schema

```bash
npm run db:migrate
```

This enables pgvector and creates four tables: `items`, `chunks`, `pages`, and
`brain_identity`, with HNSW vector indexes.

**Verify:** the command exits without error and reports applied migrations. Confirm the
tables exist:

```bash
psql "$(grep '^DATABASE_URL=' .env.local | cut -d= -f2-)" -c "\dt"
```

Expect `items`, `chunks`, `pages`, `brain_identity`, and Drizzle's internal migrations table.

**If it fails with `extension "vector" is not available`:** pgvector is not installed on the
Postgres server. Go back to Step 2, Option B, and install the extension package. This cannot
be fixed from the application side.

**If it fails with a connection or authentication error:** `DATABASE_URL` is wrong. Test it
with `psql` as in Step 2 before retrying.

---

## Step 6: Run it

```bash
npm run dev
```

Open <http://localhost:3000>.

**Verify by doing all four, in order:**

1. **Capture a note.** Type `testing my second brain` into the box and save. It appears in
   the list below.
2. **Capture a link.** Paste any article URL and save. Within a few seconds it should show a
   generated title, a summary, and tags. *If it stays a bare URL, `AI_GATEWAY_API_KEY` is
   missing or invalid.* Check the terminal running `npm run dev` for the error.
3. **Search.** Search for a word that is *not* literally in the note but is related to it.
   Semantic search should still surface it. If only exact matches work, embeddings are not
   being generated, which has the same cause as above.
4. **Ask.** Go to `/chat` and ask something your saved items actually answer. You should get
   an answer citing them. Ask something unrelated and you should get an honest "nothing saved
   about that", which is the relevance gate working rather than a bug.

Once all four pass, the install is working. Everything below is optional.

---

## Step 7: Understand what you built

Read [ARCHITECTURE.md](ARCHITECTURE.md). The short version: items are immutable raw sources,
and on top of them the app maintains an LLM-authored wiki that compounds. Each capture is
folded into a related topic page in the background, and chat answers that synthesize
something genuinely new get filed back as notes. That feedback loop is the point of the
project; the search box is just the front door.

---

## Step 8: Optional features

Each is independent. Add what you want, and restart `npm run dev` after changing
`.env.local`.

### Password protection

Set `APP_PASSWORD` in `.env.local`. Any non-empty value turns on the login gate for the whole
app.

**With `APP_PASSWORD` unset there is no authentication at all.** That is intentional for
local development. Set it before exposing the app to a network, and before deploying.

### Use it from AI conversations (MCP)

The app exposes an MCP server at `/api/mcp` with three tools: `search_brain`, `ask_brain`,
and `save_to_brain`. This is what makes the brain usable from inside a chat rather than only
through the web UI.

1. Set `MCP_TOKEN` in `.env.local` to a long random string:

   ```bash
   openssl rand -hex 32
   ```

2. Restart the dev server.
3. Register it with your client. For Claude Code:

   ```bash
   claude mcp add --transport http second-brain http://localhost:3000/api/mcp --header "Authorization: Bearer <your-MCP_TOKEN>"
   ```

   For other MCP clients: the endpoint is streamable HTTP (SSE is disabled), authenticated
   with `Authorization: Bearer <MCP_TOKEN>`. Clients that cannot send custom headers can use
   `?token=<MCP_TOKEN>` in the URL instead.

**Verify:** ask your AI client to search your brain. It should return the note you saved in
Step 6.

**Security note:** with `APP_PASSWORD` set and `MCP_TOKEN` unset, the MCP endpoint is closed
rather than open. It only falls open when the entire app is unauthenticated, which is the
local-development case.

### Weekly digest

A cron job at `/api/cron/digest` reviews the week's items, writes a digest page, and lints
the wiki, revising stale pages and deleting orphaned ones. Set `CRON_SECRET` to a random
string; the route requires it as a bearer token. On Vercel, `vercel.json` already schedules
it for Mondays 03:00 UTC and Vercel sends the secret automatically. When self-hosting, drive
it from your own cron:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://<your-host>/api/cron/digest
```

You can also trigger it by hand from the Wiki page.

### File uploads

Uploads work out of the box, writing to `./data/blobs` and serving through an authenticated
route. To use Vercel Blob instead, set `BLOB_READ_WRITE_TOKEN` (Vercel → Storage → Blob). The
storage layer switches on the presence of that variable.

Images up to 4.5MB are described and transcribed by Claude Haiku vision, then embedded, so
screenshots become searchable by meaning.

### Phone capture

**Which phone are you setting up, Android or iOS?** The two paths are genuinely different,
because iOS does not implement the Web Share Target API. Follow only the section that
matches.

> **Agents:** ask the user which phone they have before continuing, and follow only that
> path. Do not walk them through both.

Either path needs the app deployed to an HTTPS URL (Step 9 below). Neither works against
`localhost`.

#### Android

1. Open your deployed URL in Chrome.
2. Tap ⋮ → **Add to Home screen**. That installs the PWA.
3. Share any link or text from any app. Second Brain appears in the system share sheet as a
   destination and captures in one tap.

**Verify:** share a link from Chrome or YouTube into the app. It should open briefly, show
"Saving to your brain", and land back on the item list with the link captured.

#### iOS (iPhone, iPad)

Safari installs the app but **cannot** register it in the share sheet, because WebKit does
not implement the Web Share Target API. An iOS Shortcut gives you the same one-tap capture,
since `/share` is a plain GET route.

1. **Install the app.** Open your deployed URL in Safari, tap the Share button, then
   **Add to Home Screen**. It runs standalone like a native app.
2. **Create the capture Shortcut.** Open the Shortcuts app and make a new shortcut:
   - In the shortcut's details (ⓘ), turn on **Show in Share Sheet** and set the accepted
     input types to **Text** and **URLs**.
   - Add a **URL Encode** action, with *Shortcut Input* as its input.
   - Add a **Text** action containing `https://<your-app>/share?text=` followed by the
     encoded result from the previous step.
   - Add an **Open URLs** action pointing at that text.
   - Name it something short, like *Save to Brain*. The name is what you will see in the
     share sheet.
3. **Use it.** Share a link or text from any app, pick your shortcut, and the capture page
   opens and saves.

Action names shift a little between iOS versions. The shape is always the same: take the
input, URL-encode it, append it to `/share?text=`, open the result.

**Verify:** share a link from Safari through the shortcut. It should open the app and land
on the item list with the link captured.

**If `APP_PASSWORD` is set**, the first capture redirects to the login page and then
continues to the saved item, because the proxy preserves the destination across login. iOS
may also keep separate storage for the home-screen app and Safari, so expect to log in once
in each.

#### Files and photos, both platforms

The share target handles **text and links only**. Sharing a PDF or a photo from the system
share sheet is not supported on either platform: the manifest declares `method: GET` with
`title`, `text`, and `url` params and no `files` entry.

To capture a document or photo from your phone, open the app and use the attach control on
the capture box. That opens the normal file and photo picker and works in any mobile
browser, on both platforms.

---

## Step 9: Deploy (optional)

Only if you want it reachable from your phone or from a hosted AI client.

### Vercel

```bash
npx vercel
```

Then set these in the Vercel project's environment variables: `DATABASE_URL`,
`AI_GATEWAY_API_KEY`, `APP_PASSWORD`, and optionally `BLOB_READ_WRITE_TOKEN`, `CRON_SECRET`,
and `MCP_TOKEN`. Redeploy after adding them.

**Set `APP_PASSWORD` before your first production deploy**, not after. Without it the
deployment is publicly readable.

`vercel.json` pins functions to the `sin1` region. Change it to one near your database, since
every request makes several round trips to Postgres.

### Self-hosting

```bash
npm run build && npm start
```

Runs anywhere Node 20.9+ runs. Use a plain Postgres URL rather than Neon, and leave
`BLOB_READ_WRITE_TOKEN` unset to keep files on local disk. Put it behind a reverse proxy with
TLS, and set `APP_PASSWORD`.

That single Node process plus Postgres is the entire deployment. Because nothing is held in
memory between requests, there is no cache to warm, no session store to back up, and
restarting the process loses nothing.

### Running a second, separate brain

If you want two brains, say one personal and one for work, read the **Instance isolation**
section of [AGENTS.md](AGENTS.md) first. The short version: same code, completely separate
database, storage, process, and `.env.local`, distinguished by `BRAIN_SCOPE`. The database
records which brain it belongs to on first boot and refuses to serve a process that
disagrees.

`BRAIN_SCOPE` must be set at **build** time, not just runtime, because prerendered pages bake
in the header and theme. Mixing the two is not recoverable: the wiki layer fuses sources into
new prose, so blended content cannot be separated afterwards.

---

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `extension "vector" is not available` on migrate | pgvector not installed on the Postgres server | Install the pgvector package (Step 2, Option B). Neon has it by default. |
| Links save as bare URLs, no summary or tags | `AI_GATEWAY_API_KEY` missing or invalid | Check the dev-server terminal for the actual API error. AI failures are swallowed by design so capture never fails. |
| Search only finds exact word matches | Embeddings are not being generated, same cause as above | Fix the gateway key, then re-save an item to confirm. Existing items keep their old embeddings. |
| Chat says nothing is saved, but you have relevant items | Retrieval is relevance-gated | Expected when similarity is genuinely low. If it is clearly wrong, check that items have embeddings. |
| Hydration mismatch errors in the console | A date formatted without a pinned locale | Use `toLocaleDateString("en-US", …)`. Server and client locales differ. |
| Everything is public with no login | `APP_PASSWORD` is unset | Set it. Auth is off by design when it is empty. |
| Build fails without a database | The build reads `DATABASE_URL` | Pass a placeholder: `DATABASE_URL=postgresql://x npm run build`. |
| `BRAIN SCOPE MISMATCH` error | The app is pointed at another instance's database | Do not bypass this. Fix `DATABASE_URL` or `BRAIN_SCOPE`. It is protecting you from an irreversible data mix. |

---

## Where to go next

- [ARCHITECTURE.md](ARCHITECTURE.md), how it works and why it is built this way
- [AGENTS.md](AGENTS.md), conventions and invariants to respect when changing code
- [README.md](README.md), feature overview and roadmap
