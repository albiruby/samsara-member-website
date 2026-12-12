"use client";

import { useEffect } from "react";
import { endShift } from "./actions";

// Layar kasir terkunci sendiri setelah tidak disentuh beberapa menit
// (juga saat tablet bangun dari layar mati), supaya klaim tidak tercatat
// atas nama orang yang sudah pergi.
export function IdleLock({ minutes }: { minutes: number }) {
  useEffect(() => {
    let last = Date.now();
    let locking = false;
    const touch = () => { last = Date.now(); };
    const check = () => {
      if (!locking && Date.now() - last > minutes * 60_000) { locking = true; void endShift(); }
    };
    const events = ["pointerdown", "keydown", "scroll"] as const;
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    document.addEventListener("visibilitychange", check);
    const timer = window.setInterval(check, 15_000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, touch));
      document.removeEventListener("visibilitychange", check);
      window.clearInterval(timer);
    };
  }, [minutes]);
  return null;
}
