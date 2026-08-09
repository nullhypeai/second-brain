import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { put } from "@vercel/blob";

// ---------------------------------------------------------------------------
// File storage, switched by environment:
//   - Vercel Blob      → the personal brain (BLOB_READ_WRITE_TOKEN set). Unchanged.
//   - Local filesystem → the work brain, self-hosted with no Blob token.
// Local files are served by app/files/[key]/route.ts behind authentication.
// ---------------------------------------------------------------------------

const useBlob = Boolean(process.env.BLOB_READ_WRITE_TOKEN);

const localRoot = path.resolve(
  process.env.LOCAL_BLOB_DIR ?? path.join(process.cwd(), "data", "blobs"),
);

export const storageBackend = useBlob ? "vercel-blob" : "filesystem";

// Keys are flat (never nested) and restricted to a conservative charset, so a
// request can't walk out of the storage directory.
const SAFE_KEY = /^[A-Za-z0-9._-]+$/;

function safeSuffix(filename: string): string {
  const base = path
    .basename(filename)
    .replace(/[^A-Za-z0-9._-]/g, "-")
    .replace(/^[-.]+/, "")
    .slice(-120);
  return base || "file";
}

// Returns the URL to store on the item: an absolute Blob URL, or a local path.
export async function putDocument(file: File): Promise<string> {
  if (useBlob) {
    const blob = await put(`documents/${file.name}`, file, {
      access: "public",
      addRandomSuffix: true,
    });
    return blob.url;
  }

  const key = `${randomUUID()}-${safeSuffix(file.name)}`;
  await mkdir(localRoot, { recursive: true });
  await writeFile(
    path.join(localRoot, key),
    Buffer.from(await file.arrayBuffer()),
  );
  return `/files/${encodeURIComponent(key)}`;
}

export async function readLocalDocument(key: string): Promise<Buffer | null> {
  if (useBlob) return null;
  if (!SAFE_KEY.test(key) || key.includes("..")) return null;

  const resolved = path.resolve(localRoot, key);
  // Belt and braces: the charset check above already forbids separators.
  if (path.dirname(resolved) !== localRoot) return null;

  try {
    return await readFile(resolved);
  } catch {
    return null;
  }
}

const CONTENT_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".html": "text/html; charset=utf-8",
};

export function contentTypeFor(key: string): string {
  return (
    CONTENT_TYPES[path.extname(key).toLowerCase()] ?? "application/octet-stream"
  );
}
