"use client";

import { useTransition } from "react";
import { deleteItem, toggleTask } from "@/app/actions";
import type { Item } from "@/lib/db/schema";

const TYPE_STYLES: Record<Item["type"], string> = {
  note: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  link: "bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300",
  document:
    "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300",
  task: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
};

export function ItemCard({ item }: { item: Item }) {
  const [pending, startTransition] = useTransition();
  const preview = item.summary ?? item.content ?? "";
  const href = item.url ?? item.fileUrl;

  return (
    <div
      className={`group rounded-xl border border-neutral-200 bg-white p-4 shadow-sm transition-opacity dark:border-neutral-800 dark:bg-neutral-900 ${
        pending ? "opacity-50" : ""
      }`}
    >
      <div className="flex items-start gap-3">
        {item.type === "task" && (
          <input
            type="checkbox"
            checked={item.done}
            onChange={(e) =>
              startTransition(() => toggleTask(item.id, e.target.checked))
            }
            className="mt-1 size-4 accent-emerald-600"
          />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide ${TYPE_STYLES[item.type]}`}
            >
              {item.type}
            </span>
            <time className="text-xs text-neutral-400">
              {new Date(item.createdAt).toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
              })}
            </time>
            <button
              type="button"
              onClick={() => startTransition(() => deleteItem(item.id))}
              className="ml-auto hidden text-xs text-neutral-400 hover:text-red-500 group-hover:block"
              aria-label="Delete item"
            >
              Delete
            </button>
          </div>
          <h3
            className={`mt-1.5 text-sm font-medium ${
              item.type === "task" && item.done
                ? "text-neutral-400 line-through"
                : ""
            }`}
          >
            {href ? (
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                className="hover:underline"
              >
                {item.title} <span className="text-neutral-400">↗</span>
              </a>
            ) : (
              item.title
            )}
          </h3>
          {preview && (
            <p className="mt-1 line-clamp-3 whitespace-pre-line text-sm text-neutral-500 dark:text-neutral-400">
              {preview}
            </p>
          )}
          {item.tags.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {item.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
