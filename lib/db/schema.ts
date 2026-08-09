import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  vector,
} from "drizzle-orm/pg-core";

// Which brain this database belongs to. Claimed once, on first boot, and thereafter
// checked against BRAIN_SCOPE on every write path — a mismatch means the app is pointed
// at the wrong database and must not touch it. See lib/db/scope.ts and AGENTS.md.
// Single-row by construction: the primary key is a constant.
export const brainIdentity = pgTable("brain_identity", {
  id: text("id").primaryKey().default("singleton"),
  scope: text("scope").notNull(),
  claimedAt: timestamp("claimed_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type BrainIdentity = typeof brainIdentity.$inferSelect;

export const itemType = pgEnum("item_type", [
  "note",
  "link",
  "document",
  "task",
]);

export const items = pgTable(
  "items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    type: itemType("type").notNull(),
    title: text("title").notNull(),
    content: text("content"),
    summary: text("summary"),
    url: text("url"),
    fileUrl: text("file_url"),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    done: boolean("done").notNull().default(false),
    embedding: vector("embedding", { dimensions: 1536 }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("items_embedding_idx").using(
      "hnsw",
      t.embedding.op("vector_cosine_ops"),
    ),
  ],
);

export type Item = typeof items.$inferSelect;
export type NewItem = typeof items.$inferInsert;
export type ItemType = Item["type"];

// Chunk-level embeddings for long items. A single vector over a 60k-char transcript
// averages out to noise (and embedText truncates at 8k anyway), so long content is also
// split and embedded piecewise. Short items have no chunks and are matched on the item
// vector alone. Cascade-deletes with the parent item.
export const chunks = pgTable(
  "chunks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    idx: integer("idx").notNull(),
    content: text("content").notNull(),
    embedding: vector("embedding", { dimensions: 1536 }),
  },
  (t) => [
    index("chunks_embedding_idx").using(
      "hnsw",
      t.embedding.op("vector_cosine_ops"),
    ),
    index("chunks_item_idx").on(t.itemId),
  ],
);

export type Chunk = typeof chunks.$inferSelect;

export const pageKind = pgEnum("page_kind", ["topic", "digest"]);

// LLM-maintained wiki pages synthesized from items. Items stay immutable; pages compound.
export const pages = pgTable(
  "pages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    kind: pageKind("kind").notNull().default("topic"),
    title: text("title").notNull(),
    content: text("content").notNull(),
    sourceIds: uuid("source_ids").array().notNull().default(sql`'{}'::uuid[]`),
    embedding: vector("embedding", { dimensions: 1536 }),
    lintedAt: timestamp("linted_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("pages_embedding_idx").using(
      "hnsw",
      t.embedding.op("vector_cosine_ops"),
    ),
  ],
);

export type Page = typeof pages.$inferSelect;
