import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

// Judul halaman turunan beranda: tombol kembali + judul. Di HP menempel di atas (bilah logo disembunyikan).
export function PageHeader({ title, backHref = "/beranda", right }: { title: string; backHref?: string; right?: ReactNode }) {
  return (
    <header className="sticky top-0 z-20 border-b border-hairline bg-canvas/95 backdrop-blur-sm md:static md:border-0 md:bg-transparent md:backdrop-blur-none"
      style={{ paddingTop: "var(--safe-top)" }}>
      <div className="m-wrap flex min-h-14 items-center justify-between gap-3 md:pt-8">
        <div className="flex min-w-0 items-center gap-2">
          <Link href={backHref} aria-label="Kembali" className="-ml-2 grid size-10 shrink-0 place-items-center rounded-lg text-pine hover:bg-pine-soft">
            <ArrowLeft className="size-5" strokeWidth={1.75} />
          </Link>
          <h1 className="truncate font-display text-lg font-bold tracking-tight text-pine md:text-2xl">{title}</h1>
        </div>
        {right}
      </div>
    </header>
  );
}
