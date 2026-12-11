"use client";

import { usePathname } from "next/navigation";

export function HeaderLabel() {
  const admin = usePathname().startsWith("/admin");
  return <span className="label ml-auto !text-warm-sand">{admin ? "Admin" : "Membership"}</span>;
}
