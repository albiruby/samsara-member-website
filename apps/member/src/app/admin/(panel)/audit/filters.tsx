"use client";

import Form from "next/form";
import Link from "next/link";
import type { ReactNode } from "react";

// Form filter log: pilihan, tanggal, dan saklar langsung diterapkan; kolom cari lewat Enter.
export function AuditFilters({ children, active }: { children: ReactNode; active: boolean }) {
  return (
    <Form action="/admin/audit" role="search" aria-label="Saring log audit"
      className="card flex flex-wrap items-center gap-3 p-4"
      onChange={(e) => { if ((e.target as unknown as HTMLInputElement).type !== "search") e.currentTarget.requestSubmit(); }}>
      {children}
      <noscript><button className="btn btn-dark !w-auto px-5">Terapkan</button></noscript>
      {active && <Link href="/admin/audit" className="text-link !min-h-0 text-sm">Reset</Link>}
    </Form>
  );
}
