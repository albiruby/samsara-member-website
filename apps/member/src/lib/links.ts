import "server-only";
import { headers } from "next/headers";
import QRCode from "qrcode";

// Alamat situs untuk link yang dibagikan (undangan, reset PIN, aktivasi tim).
export async function siteOrigin() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
}

// QR untuk link, sebagai data URL SVG (dibuat di server).
export async function qrDataUrl(text: string) {
  const svg = await QRCode.toString(text, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#171613", light: "#ffffff" } });
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

// Link sekali pakai yang ditampilkan ke admin (QR + salin).
export type ShareLink = { link: string; qr: string; expiresAt: string; name: string; phone?: string; title: string; hint: string };
