import { db } from "@/lib/db";
import { brainIdentity } from "@/lib/db/schema";

// ---------------------------------------------------------------------------
// Instance isolation guard. See the "Instance isolation" section of AGENTS.md.
//
// This codebase runs as two independent instances (personal and work) whose data
// must never mix. The failure mode is irreversible: the wiki layer fuses items into
// new prose, so a single write into the wrong database cannot be undone.
//
// The database itself records which brain it is. If the running process disagrees
// with that record, we refuse to proceed rather than guess. Fail closed, always.
// ---------------------------------------------------------------------------

export const BRAIN_SCOPES = ["personal", "work"] as const;
export type BrainScope = (typeof BRAIN_SCOPES)[number];

function isBrainScope(value: string): value is BrainScope {
  return (BRAIN_SCOPES as readonly string[]).includes(value);
}

// Absent means "personal": the original instance predates this guard, so an untouched
// Vercel environment keeps working and claims "personal" on first boot.
//
// Present-but-empty is a DIFFERENT case and is deliberately an error, not a default.
// Someone editing an env file to blank is expressing an intent we cannot read, and on a
// fresh unclaimed database a silent "personal" default would let the work brain claim
// itself as personal — the one scenario the mismatch check downstream cannot catch.
export function configuredScope(): BrainScope {
  const raw = (process.env.BRAIN_SCOPE ?? "personal").trim();
  if (!isBrainScope(raw)) {
    throw new Error(
      `BRAIN_SCOPE is "${raw}", which is not one of: ${BRAIN_SCOPES.join(", ")}.`,
    );
  }
  return raw;
}

function mismatch(expected: BrainScope, actual: string): Error {
  return new Error(
    `BRAIN SCOPE MISMATCH — refusing to touch this database.\n` +
      `  This process is configured as: ${expected}\n` +
      `  The database identifies as:    ${actual}\n` +
      `DATABASE_URL is almost certainly pointing at the wrong brain. Writing here ` +
      `would mix work and personal content, which the wiki layer makes irreversible. ` +
      `Fix the environment — do not bypass this check. See AGENTS.md.`,
  );
}

let verified: Promise<BrainScope> | null = null;

// Verified once per process, then cached. A failed check clears the cache so a
// transient database error retries, while a genuine mismatch keeps throwing.
export function assertBrainScope(): Promise<BrainScope> {
  if (!verified) {
    verified = verifyBrainScope().catch((error) => {
      verified = null;
      throw error;
    });
  }
  return verified;
}

async function verifyBrainScope(): Promise<BrainScope> {
  const expected = configuredScope();

  const [existing] = await db.select().from(brainIdentity).limit(1);
  if (existing) {
    if (existing.scope !== expected) throw mismatch(expected, existing.scope);
    return expected;
  }

  // Unclaimed database — claim it. onConflictDoNothing keeps this safe if two
  // requests race on a cold start; the re-read below is what actually decides.
  await db
    .insert(brainIdentity)
    .values({ id: "singleton", scope: expected })
    .onConflictDoNothing({ target: brainIdentity.id });

  const [claimed] = await db.select().from(brainIdentity).limit(1);
  if (!claimed) {
    throw new Error(
      "Could not claim brain identity — the brain_identity row is missing after insert. " +
        "Run `npm run db:migrate` before starting the app.",
    );
  }
  if (claimed.scope !== expected) throw mismatch(expected, claimed.scope);
  return expected;
}
