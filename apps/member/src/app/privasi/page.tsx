import type { Metadata } from "next";
import { Suspense } from "react";
import { adminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Kebijakan privasi · Samsara Membership" };

// Halaman publik (tanpa login): ditautkan dari undangan, login, dan profil.
export default function PrivasiPage() {
  return (
    <div className="site-page wrap flex !max-w-[820px] flex-col gap-6 py-8 md:gap-8 md:py-14">
      <header className="flex flex-col gap-2">
        <p className="label label-accent">Samsara Group</p>
        <h1 className="page-title">Kebijakan privasi</h1>
      </header>
      <Suspense fallback={<div className="h-60 animate-pulse rounded-[20px] bg-surface-container" aria-busy="true" />}>
        <Policy />
      </Suspense>
    </div>
  );
}

// Paragraf dipisah baris kosong. Baris pertama yang diawali "## " atau "1. " jadi subjudul.
async function Policy() {
  const { data } = await adminClient().from("app_settings").select("key, value").in("key", ["privacy_policy", "privacy_policy_version"]);
  const get = (k: string) => { const v = data?.find((r) => r.key === k)?.value; return typeof v === "string" ? v : ""; };
  const blocks = get("privacy_policy").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  return (
    <article className="card flex flex-col gap-5 p-6 text-[16px] leading-relaxed md:p-10 md:text-[17px]">
      {get("privacy_policy_version") && <p className="label">Versi {get("privacy_policy_version")}</p>}
      {blocks.map((b, i) => {
        const [first, ...rest] = b.split("\n");
        const heading = /^(##\s+|\d+\.\s+)/.test(first);
        return heading ? (
          <section key={i} className="flex flex-col gap-2">
            <h2 className="section-title">{first.replace(/^##\s+/, "")}</h2>
            {rest.length > 0 && <p className="whitespace-pre-line">{rest.join("\n")}</p>}
          </section>
        ) : <p key={i} className="whitespace-pre-line">{b}</p>;
      })}
    </article>
  );
}
