// House prose style for everything the models write back into the brain.
//
// Applied only to prompts whose output is prose the user re-reads later: item
// summaries, image descriptions, wiki pages, weekly digests, and filed-back notes.
// The chat system prompt is deliberately exempt, because chat answers are read once
// and thrown away; the durable note that survives a chat is written by the file-back
// judge, which does carry this.
//
// Kept to a few lines on purpose. The full house blocklist runs to 200+ phrases, and
// pasting it here would spend model attention on style policing that belongs on
// finding connections between items.
//
// Note this only shapes new output. Items summarized before this existed keep their
// original prose until they are re-saved, and wiki pages converge as lint rewrites them.
export const PROSE_STYLE = `Write in plain prose. Use ordinary punctuation: periods, commas, colons, never em-dashes. No emoji, no rhetorical openers ("Here's the thing"), no closing call to action. Prefer a specific fact or number over an intensifier.`;
