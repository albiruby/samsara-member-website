import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cache, Suspense } from "react";
import { AmbienceImage, PHOTOS } from "@/components/ambience";
import { adminClient } from "@/lib/supabase/admin";
import { sessionClient } from "@/lib/supabase/server";
import { logout } from "../masuk/actions";

export const metadata: Metadata = { title: "Beranda · Samsara Membership" };

type Row = {
  id: string; status: string; start_date: string; end_date: string | null;
  packages: { name: string }; outlets: { name: string; city: string | null };
};

// Paket privilege (kartu) ditampilkan sebagai tier di kartu member.
const TIERS = ["Platinum", "Gold", "Silver"];

const fmt = (d: string, month: "short" | "long" = "short") =>
  new Intl.DateTimeFormat("id-ID", { day: "numeric", month, year: "numeric", timeZone: "UTC" }).format(new Date(d + "T00:00:00Z"));

// Dipakai sapaan dan isi halaman; cache() memastikan query hanya jalan sekali per request.
const getHome = cache(async () => {
  const supabase = await sessionClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/masuk");

  const db = adminClient();
  const { data: member } = await db.from("members").select("id, name, joined_at").eq("auth_user_id", auth.user.id).maybeSingle();
  if (!member) redirect("/masuk");

  const { data } = await db
    .from("assignments")
    .select("id, status, start_date, end_date, packages!inner(name), outlets!assignments_assigned_outlet_id_fkey(name, city)")
    .eq("member_id", member.id)
    .in("status", ["active", "scheduled"])
    .order("start_date");
  return { member, rows: (data ?? []) as unknown as Row[] };
});

export default function BerandaPage({ searchParams }: PageProps<"/beranda">) {
  return (
    <>
      {/* Foto suasana statis, jadi tampil seketika; sapaan menyusul */}
      <section className="ambience home-hero">
        <AmbienceImage photo={PHOTOS.lounge} sizes="100vw" priority />
        <div className="ambience-text wrap">
          <Suspense fallback={<p className="label !text-warm-sand">Beranda</p>}>
            <Greeting searchParams={searchParams} />
          </Suspense>
        </div>
      </section>
      <Suspense fallback={<HomeSkeleton />}>
        <HomeBody />
      </Suspense>
    </>
  );
}

async function Greeting({ searchParams }: { searchParams: PageProps<"/beranda">["searchParams"] }) {
  const { member } = await getHome();
  const isNew = (await searchParams).baru === "1";
  return (
    <header className="flex max-w-2xl flex-col gap-3">
      <p className="label !text-warm-sand">{isNew ? "Akun aktif" : "Beranda"}</p>
      <h1 className="page-title">Hai, {member.name.split(" ")[0]}</h1>
      {isNew && <p className="leading-relaxed text-white/80">Selamat datang di Samsara Membership. Tunjukkan kartu ini ke staff saat berkunjung.</p>}
    </header>
  );
}

function HomeSkeleton() {
  return (
    <div className="wrap home-grid" aria-busy="true">
      <span className="sr-only" role="status">Memuat</span>
      <div className="h-72 animate-pulse bg-surface-container" />
      <div className="h-40 animate-pulse bg-surface-container" />
    </div>
  );
}

async function HomeBody() {
  const { member, rows } = await getHome();
  const tier = rows.find((r) => r.status === "active" && TIERS.includes(r.packages.name));

  return (
    <div className="wrap home-grid">
      {/* Kartu member: gaya .member-card landing di atas band charcoal */}
      <section aria-label="Kartu member" className="home-card bg-charcoal p-4 md:p-5">
        <div className="bg-surface px-6 pb-7 pt-9 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/mark-black.webp" alt="" width={240} height={259} className="mx-auto mb-[18px] h-auto w-11" />
          <p className="text-[22px] font-bold uppercase leading-[1.1] lg:text-[26px]">{member.name}</p>
          <p className="label label-accent mt-2.5">
            {tier ? `${tier.packages.name} · ${tier.outlets.name}${tier.outlets.city ? " " + tier.outlets.city : ""}` : "Member"}
          </p>
          <p className="label mt-7">Member sejak {fmt(member.joined_at, "long")}</p>
          <p className="mt-2 text-[13px] text-on-surface-variant">QR untuk discan staff hadir di tahap berikutnya.</p>
        </div>
      </section>

      <section className="flex flex-col gap-4" aria-labelledby="paket">
        <p className="label label-accent">Paket kamu</p>
        <h2 id="paket" className="section-title lg:text-[28px]">Paket aktif</h2>
        {rows.length ? (
          <ul className="lined">
            {rows.map((r) => (
              <li key={r.id} className="grid grid-cols-[1fr_auto] items-baseline gap-4 py-4 lg:py-6">
                <span className="text-[18px] font-bold uppercase leading-[1.15] lg:text-[22px]">{r.packages.name}</span>
                <span className="label text-right">
                  {r.status === "scheduled" ? `Mulai ${fmt(r.start_date)}` : r.end_date ? `S.d. ${fmt(r.end_date)}` : "Tanpa batas"}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="border border-dashed border-outline-variant p-4 text-sm text-on-surface-variant">
            Belum ada paket aktif. Paket muncul di sini setelah admin outlet meng-assign-nya untukmu.
          </p>
        )}
      </section>

      <form action={logout} className="home-actions">
        <button className="btn btn-outline">Keluar</button>
      </form>
    </div>
  );
}
