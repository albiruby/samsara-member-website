import type { ReactNode } from "react";

// Dibuat ulang setiap pindah halaman admin: isi naik-memudar dan kartu muncul berurutan (.m-enter di globals.css).
export default function AdminTemplate({ children }: { children: ReactNode }) {
  return <div className="m-enter">{children}</div>;
}
