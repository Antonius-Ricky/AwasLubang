// Server-only (node:fs): used exclusively by opengraph-image route files.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReactNode } from "react";
import { ImageResponse } from "next/og";
import { USE_MOCK } from "@/lib/config";

/**
 * Shared Open Graph renderer (next/og, Satori) in the AwasLubang design system.
 * Satori rules: every element with more than one child needs display:flex,
 * only inline styles, static TTF fonts (see /assets/fonts, OFL-licensed).
 */
export const OG_SIZE = { width: 1200, height: 630 };

export const C = {
  yellow: "#F5B800",
  dark: "#1D1E22",
  black: "#0B0C0E",
  ivory: "#EBEAE5",
  grey: "#9D9F9C",
  line: "#34353b",
};

let fontsPromise: Promise<{ name: string; data: Buffer; weight: 500 | 700 | 800; style: "normal" }[]> | null = null;

function loadFonts() {
  fontsPromise ??= (async () => {
    const dir = join(process.cwd(), "assets", "fonts");
    const [display, body, mono] = await Promise.all([
      readFile(join(dir, "BarlowCondensed-ExtraBold.ttf")),
      readFile(join(dir, "Barlow-Medium.ttf")),
      readFile(join(dir, "JetBrainsMono-Bold.ttf")),
    ]);
    return [
      { name: "Display", data: display, weight: 800, style: "normal" },
      { name: "Body", data: body, weight: 500, style: "normal" },
      { name: "Mono", data: mono, weight: 700, style: "normal" },
    ];
  })();
  return fontsPromise;
}

/** Diamond warning-sign logo. */
function Logo() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
      <svg width="46" height="46" viewBox="0 0 32 32">
        <rect x="5" y="5" width="22" height="22" rx="2" transform="rotate(45 16 16)" fill={C.yellow} />
        <rect x="7.5" y="7.5" width="17" height="17" rx="1" transform="rotate(45 16 16)" fill="none" stroke={C.black} strokeWidth="1.6" />
        <ellipse cx="16" cy="18.5" rx="5.5" ry="2.2" fill={C.black} />
      </svg>
      <div style={{ display: "flex", fontFamily: "Display", fontSize: 40, letterSpacing: 1 }}>
        <span style={{ color: C.ivory }}>AWAS</span>
        <span style={{ color: C.yellow }}>LUBANG</span>
      </div>
    </div>
  );
}

/** Yellow/black hazard stripe made of skewed blocks (Satori has no repeating gradients). */
function HazardStripe({ height = 18 }: { height?: number }) {
  return (
    <div style={{ display: "flex", width: "100%", height, overflow: "hidden", background: C.black }}>
      {Array.from({ length: 64 }, (_, i) => (
        <div key={i} style={{ width: 22, height, marginRight: 22, background: C.yellow, transform: "skewX(-40deg)", flexShrink: 0 }} />
      ))}
    </div>
  );
}

function LaneDashes() {
  return (
    <div style={{ display: "flex", gap: 32, width: "100%", height: 6, overflow: "hidden" }}>
      {Array.from({ length: 18 }, (_, i) => (
        <div key={i} style={{ width: 54, height: 6, background: C.yellow, flexShrink: 0 }} />
      ))}
    </div>
  );
}

/** Frame: stripe, header (logo + optional demo tag), body, footer line. */
export async function renderOg({ body, footer, accent = "stripe" }: { body: ReactNode; footer?: ReactNode; accent?: "stripe" | "lane" }) {
  return new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: C.black, color: C.ivory, fontFamily: "Body" }}>
        {accent === "stripe" ? <HazardStripe /> : <div style={{ display: "flex", height: 18, background: C.black }} />}
        <div style={{ display: "flex", flexDirection: "column", flex: 1, padding: "40px 64px 36px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <Logo />
            {USE_MOCK && (
              <div style={{ display: "flex", border: `2px solid ${C.yellow}`, color: C.yellow, fontFamily: "Mono", fontSize: 18, padding: "4px 10px", letterSpacing: 3 }}>
                DATA DEMO
              </div>
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center" }}>{body}</div>
          {footer && <div style={{ display: "flex", alignItems: "center", fontSize: 28, color: C.grey, marginTop: 12 }}>{footer}</div>}
        </div>
        <LaneDashes />
        <div style={{ display: "flex", height: 18 }} />
      </div>
    ),
    { ...OG_SIZE, fonts: await loadFonts() },
  );
}

export function CheckIcon({ size = 64, color = C.black, bg = C.ivory }: { size?: number; color?: string; bg?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="11" fill={bg} />
      <path d="M6.5 12.5 L10.3 16.2 L17.5 8.6" fill="none" stroke={color} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export const idNum = (n: number) => n.toLocaleString("id-ID");
