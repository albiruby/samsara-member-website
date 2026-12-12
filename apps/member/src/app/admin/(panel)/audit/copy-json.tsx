"use client";

import { useState } from "react";
import { Icon } from "../admin-icons";

// Menyalin isi perubahan (sebelum/sesudah) sebagai JSON ke clipboard.
export function CopyJson({ json }: { json: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="btn btn-outline !min-h-10 !w-auto gap-2 px-4"
      onClick={async () => {
        try { await navigator.clipboard.writeText(json); setDone(true); setTimeout(() => setDone(false), 1800); } catch { /* clipboard diblokir browser */ }
      }}>
      <Icon name={done ? "centang" : "salin"} size={16} />{done ? "Tersalin" : "Salin JSON"}
    </button>
  );
}
