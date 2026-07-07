"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { capture } from "@/app/actions";

function ShareHandler() {
  const params = useSearchParams();
  const router = useRouter();
  const fired = useRef(false);
  const [status, setStatus] = useState<"saving" | "empty">("saving");

  useEffect(() => {
    if (fired.current) return;
    fired.current = true;

    const title = params.get("title")?.trim() ?? "";
    const text = params.get("text")?.trim() ?? "";
    const url = params.get("url")?.trim() ?? "";
    // Android often puts the URL inside `text`; prefer an explicit url, then a
    // URL found in text (shared links become link items), then plain text.
    const urlInText = text.match(/https?:\/\/\S+/)?.[0];
    const shared = url || urlInText || [title, text].filter(Boolean).join("\n");

    if (!shared) {
      setStatus("empty");
      return;
    }

    const formData = new FormData();
    formData.set("text", shared);
    formData.set("kind", "note");
    capture(formData).then(() => router.replace("/"));
  }, [params, router]);

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-neutral-500">
      <p className="text-4xl">🧠</p>
      <p>{status === "saving" ? "Saving to your brain…" : "Nothing to save."}</p>
    </div>
  );
}

export default function SharePage() {
  return (
    <Suspense>
      <ShareHandler />
    </Suspense>
  );
}
