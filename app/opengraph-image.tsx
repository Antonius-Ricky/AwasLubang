import { C, OG_SIZE, renderOg } from "@/lib/og";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "AwasLubang: laporkan, pantau, hindari jalan berlubang";

export default async function Image() {
  return renderOg({
    body: (
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", fontFamily: "Display", fontSize: 128, textTransform: "uppercase", color: C.ivory, lineHeight: 1 }}>Awas lubang.</div>
        <div style={{ display: "flex", fontFamily: "Display", fontSize: 96, textTransform: "uppercase", color: C.yellow, lineHeight: 1.05 }}>
          Laporkan, pantau, hindari.
        </div>
        <div style={{ display: "flex", fontSize: 34, color: C.grey, marginTop: 24 }}>
          Foto, pin, kirim. Pantau sampai benar-benar ditambal. Cek rute sebelum berangkat.
        </div>
      </div>
    ),
  });
}
