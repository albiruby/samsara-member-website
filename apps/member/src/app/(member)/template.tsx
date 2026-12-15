import type { ReactNode } from "react";

// Template dibuat ulang setiap pindah halaman member, jadi isi halaman baru
// masuk dengan animasi naik-memudar (lihat .m-enter di globals.css).
export default function MemberTemplate({ children }: { children: ReactNode }) {
  return <div className="m-enter">{children}</div>;
}
