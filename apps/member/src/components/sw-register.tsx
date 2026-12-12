"use client";

import { useEffect } from "react";

// Mendaftarkan service worker (push, bisa dipasang ke Layar Utama).
export function SwRegister() {
  useEffect(() => { if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => {}); }, []);
  return null;
}
