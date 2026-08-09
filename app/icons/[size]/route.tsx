import { ImageResponse } from "next/og";
import { brand } from "@/lib/brand";

// Generated app icon, tinted per instance. Two brains installed as PWAs previously
// showed the same artwork in the launcher and the Android share sheet, which is where a
// mis-share would actually happen. Drawn with plain boxes — no text and no font
// loading — so it renders identically everywhere, including self-hosted.
// The `.png` suffix is load-bearing, not decoration: proxy.ts exempts paths ending in
// .png/.svg/.webmanifest from the auth gate. Without it these icons redirect to /login,
// and a PWA install silently ends up with no artwork. The personal brain never hit this
// because its icons are static files in /public.
const SIZES = new Set([192, 512]);

export function generateStaticParams() {
  return [{ size: "192.png" }, { size: "512.png" }];
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ size: string }> },
) {
  const { size } = await params;
  const px = Number(size.replace(/\.png$/, ""));
  if (!SIZES.has(px)) return new Response("Not found", { status: 404 });

  const { themeColor } = brand();
  const unit = px / 16;

  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: "100%",
          height: "100%",
          background: themeColor,
          // Full-bleed, no rounded corners: launchers apply their own mask, and
          // rounding here left white corners rather than transparent ones. The glyph
          // stays well inside the maskable safe zone.
        }}
      >
        {/* Three stacked bars: a deliberately generic "notes" glyph. */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: unit * 1.2,
          }}
        >
          {[7.5, 5.5, 6.5].map((w, i) => (
            <div
              key={i}
              style={{
                width: unit * w,
                height: unit * 1.1,
                borderRadius: unit,
                background: "#f4f4f5",
                opacity: i === 1 ? 0.55 : 1,
              }}
            />
          ))}
        </div>
      </div>
    ),
    { width: px, height: px },
  );
}
