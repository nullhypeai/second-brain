import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

// Two drivers, one codebase:
//   - neon-http  → the personal brain on Vercel (serverless, HTTP, no TCP pooling)
//   - node-postgres → the work brain, self-hosted against a local Postgres
// The Neon HTTP driver cannot speak to a plain Postgres at all, so self-hosting
// requires this branch. See the instance-isolation section of AGENTS.md.
const connectionString = process.env.DATABASE_URL!;
const isNeon = /neon\.tech|neon\.build/.test(connectionString);

// Both drivers expose the same query-builder surface for everything this app does,
// but their Drizzle types are structurally distinct, so the Neon instance is cast to
// the node-postgres type to give callers one concrete type to program against.
// CAVEAT: that makes db.transaction() type-check even on Neon HTTP, which does not
// support transactions at runtime. Don't introduce transactions without gating on
// `isNeon` — or move the personal brain to the Neon WebSocket driver first.
export const db: NodePgDatabase<typeof schema> = isNeon
  ? (drizzleNeon(neon(connectionString), {
      schema,
    }) as unknown as NodePgDatabase<typeof schema>)
  : drizzlePg(new Pool({ connectionString }), { schema });
