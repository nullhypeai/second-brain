import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  vector,
} from "drizzle-orm/pg-core";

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
