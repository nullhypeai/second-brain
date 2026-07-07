"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { capture } from "@/app/actions";

export function CaptureBox() {
  const [kind, setKind] = useState<"note" | "task">("note");
  const [text, setText] = useState("");
  const [uploading, setUploading] = useState(false);
  const [pending, startTransition] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const isUrl = /^https?:\/\/\S+$/i.test(text.trim());

  function submit() {
    const value = text.trim();
    if (!value || pending) return;
    const formData = new FormData();
    formData.set("text", value);
    formData.set("kind", kind);
    startTransition(async () => {
      await capture(formData);
      setText("");
    });
  }

  async function uploadFile(file: File) {
    setUploading(true);
    try {
      const formData = new FormData();
      formData.set("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        alert(body?.error ?? "Upload failed");
        return;
      }
      router.refresh();
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  return (
    <div className="rounded-xl border border-neutral-200 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            submit();
          }
        }}
        rows={3}
        placeholder="Capture a thought, paste a link, or jot a task…"
        className="w-full resize-none rounded-t-xl bg-transparent p-4 text-sm outline-none placeholder:text-neutral-400"
      />
      <div className="flex items-center gap-2 border-t border-neutral-100 px-3 py-2 dark:border-neutral-800">
        <div className="flex gap-1">
          {(["note", "task"] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              className={`rounded-full px-3 py-1 text-xs capitalize transition-colors ${
                kind === k && !isUrl
                  ? "bg-neutral-900 text-white dark:bg-white dark:text-neutral-900"
                  : "text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              }`}
            >
              {k}
            </button>
          ))}
          {isUrl && (
            <span className="rounded-full bg-sky-100 px-3 py-1 text-xs text-sky-700 dark:bg-sky-950 dark:text-sky-300">
              link — will be summarized
            </span>
          )}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <input
            ref={fileInput}
            type="file"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) uploadFile(file);
            }}
          />
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            disabled={uploading}
            className="rounded-full px-3 py-1 text-xs text-neutral-500 hover:bg-neutral-100 disabled:opacity-50 dark:hover:bg-neutral-800"
          >
            {uploading ? "Uploading…" : "Attach file"}
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={pending || !text.trim()}
            className="rounded-full bg-neutral-900 px-4 py-1.5 text-xs font-medium text-white disabled:opacity-40 dark:bg-white dark:text-neutral-900"
          >
            {pending ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
