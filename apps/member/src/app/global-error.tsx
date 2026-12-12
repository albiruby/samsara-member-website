"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

// Layar terakhir bila layout utama ikut gagal. Error dilaporkan ke Sentry (bila aktif).
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { Sentry.captureException(error); }, [error]);
  return (
    <html lang="id">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: "48px 24px", maxWidth: 560, margin: "0 auto", color: "#171613" }}>
        <p style={{ fontSize: 12, letterSpacing: ".08em", textTransform: "uppercase", color: "#a14a2f" }}>Samsara Membership</p>
        <h1 style={{ fontSize: 28, margin: "8px 0 12px" }}>Ada yang tidak beres</h1>
        <p style={{ lineHeight: 1.6 }}>Halaman belum bisa dibuka. Coba lagi sebentar. Kalau masih terjadi, beri tahu staff outlet{error.digest ? ` dan sebutkan kode ${error.digest}` : ""}.</p>
        <button onClick={reset} style={{ marginTop: 20, minHeight: 48, padding: "0 24px", background: "#171613", color: "#fff", border: 0, fontWeight: 600 }}>Coba lagi</button>
      </body>
    </html>
  );
}
