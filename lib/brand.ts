import { configuredScope, type BrainScope } from "@/lib/db/scope";

// Per-instance identity. Two brains run from this codebase and must never be confused
// for one another — the BRAIN_SCOPE guard catches a misconfigured app, but nothing
// catches a human pasting work notes into the personal UI. That's what this is for:
// name, colour, and launcher identity should make "which brain am I in?" answerable at
// a glance, and make the Android share sheet unambiguous.
// Nothing here may say "work". These strings surface in the browser tab, the app
// launcher, the Android share sheet, and the MCP tool list — all of which are visible
// during a screen share. Same reasoning as the deliberately uninformative hostname:
// the colour tells Sai which brain he is in; the words tell an onlooker nothing.
// BRAIN_SCOPE itself stays "work" internally (env + database) and is never rendered.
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
