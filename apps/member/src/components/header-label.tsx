"use client";

import { usePathname } from "next/navigation";

export function HeaderLabel() {
  const path = usePathname();
  const label = path.startsWith("/admin") ? "Admin" : path.startsWith("/kasir") ? "Kasir" : "Membership";
  return <span className="label ml-auto !text-warm-sand">{label}</span>;
}
