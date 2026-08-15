import { configuredScope, type BrainScope } from "@/lib/db/scope";

// Per-instance identity. Several brains can run from this codebase and must never be
// confused for one another — the BRAIN_SCOPE guard catches an app pointed at the wrong
// database, but nothing catches a human typing into the wrong tab. That is what this is
// for: name, colour, and launcher identity should make "which brain am I in?" answerable
// at a glance, and make the Android share sheet unambiguous.
//
// These strings surface in the browser tab, the app launcher, the share sheet, and the
// MCP tool list, so treat them as public-facing: give each instance a distinct look, and
// let the visual difference — not the wording — carry the distinction. The BRAIN_SCOPE
// value itself is internal (env + database) and is never rendered.
export type Brand = {
  scope: BrainScope;
  // Short, neutral identifier used in tool names and ids. Never displayed as prose.
  slug: string;
  name: string;
  shortName: string;
  description: string;
  themeColor: string;
  accentClass: string;
};

const BRANDS: Record<BrainScope, Brand> = {
  personal: {
    scope: "personal",
    slug: "personal",
    name: "Second Brain",
    shortName: "Brain",
    description: "Personal knowledge base with semantic search and AI recall",
    themeColor: "#171717",
    accentClass: "text-neutral-900 dark:text-neutral-100",
  },
  work: {
    scope: "work",
    slug: "lab",
    name: "Lab",
    shortName: "Lab",
    description: "Knowledge base with semantic search and AI recall",
    themeColor: "#0f3d3e",
    accentClass: "text-teal-700 dark:text-teal-300",
  },
};

export function brand(): Brand {
  return BRANDS[configuredScope()];
}
