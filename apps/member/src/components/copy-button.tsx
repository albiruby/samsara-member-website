"use client";

import { useState } from "react";

export function CopyButton({ text, label, className = "btn btn-outline md:!w-auto md:self-start md:px-8" }: { text: string; label: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className={className} onClick={async () => { await navigator.clipboard.writeText(text); setDone(true); }}>
      {done ? "Tersalin" : label}
    </button>
  );
}
