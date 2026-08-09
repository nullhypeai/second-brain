import type { MetadataRoute } from "next";
import { brand } from "@/lib/brand";

// Generated per instance rather than served as a static file. Installing both brains as
// PWAs previously produced two launchers named "Second Brain" with identical icons —
// and, worse, two identical entries in the Android share sheet. Sharing a work
// transcript into the personal brain is the misroute the BRAIN_SCOPE guard cannot catch,
// because that app is correctly configured; it just received the wrong content.
export default function manifest(): MetadataRoute.Manifest {
  const { name, shortName, description, themeColor, scope, slug } = brand();

  return {
    name,
    short_name: shortName,
    description,
    start_url: "/",
    // Distinct install identity per instance, so Android treats them as two apps
    // rather than one updating the other. Keyed on the brand slug, not BRAIN_SCOPE —
    // the manifest is served publicly and must not name the instance's purpose.
    id: `/?brain=${slug}`,
    display: "standalone",
    background_color: themeColor,
    theme_color: themeColor,
    // Personal keeps its existing artwork untouched; other instances get a tinted,
    // generated icon so the launcher and Android share sheet are visually distinct.
    icons:
      scope === "personal"
        ? [
            { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
            { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
            {
              src: "/icon-512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "maskable",
            },
          ]
        : [
            { src: "/icons/192.png", sizes: "192x192", type: "image/png" },
            { src: "/icons/512.png", sizes: "512x512", type: "image/png" },
            {
              src: "/icons/512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "maskable",
            },
          ],
    share_target: {
      action: "/share",
      method: "GET",
      params: { title: "title", text: "text", url: "url" },
    },
  } satisfies MetadataRoute.Manifest;
}
