"use client";

import { Suspense, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { capture } from "@/app/actions";
import { BrainMark } from "@/components/brain-mark";

function ShareHandler() {
  const params = useSearchParams();
  const router = useRouter();
  const fired = useRef(false);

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
      router.replace("/");
      return;
    }

    const formData = new FormData();
    formData.set("text", shared);
    formData.set("kind", "note");
    capture(formData).then(() => router.replace("/"));
  }, [params, router]);

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-neutral-500">
      <BrainMark size={44} />
      <p>Saving to your brain…</p>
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
