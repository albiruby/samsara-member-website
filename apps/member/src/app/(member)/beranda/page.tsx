import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { cache, Suspense } from "react";
import { AmbienceImage, PHOTOS } from "@/components/ambience";
import { Avatar } from "@/components/avatar";
import { OnboardingCard } from "@/components/push";
import { fmtEventTime, placeLabel } from "@/lib/events";
import { wibToday } from "@/lib/dates";
import { memberHistory } from "@/lib/member";
import { signedUrl } from "@/lib/upload";
import { usageStats, whenShort } from "@/lib/usage-stats";
import { UsageTable } from "../riwayat/usage-table";
import { adminClient } from "@/lib/supabase/admin";
import { sessionClient } from "@/lib/supabase/server";
import { LogoutButton, MemberQr } from "./member-qr";
import { heroPhotos } from "@/lib/outlet-photos";
import { HeroRotator } from "./hero-rotator";

export const metadata: Metadata = { title: "Beranda · Samsara Membership" };

type Row = {
  id: string; status: string; start_date: string; end_date: string | null;
  packages: { name: string }; outlets: { name: string; city: string | null };
};

// Penanda paket hampir habis mulai H-5 (sama dengan pengingat inbox).
function expiringIn(r: Row): number | null {
  if (r.status !== "active" || !r.end_date) return null;
  const days = Math.round((Date.parse(`${r.end_date}T00:00:00Z`) - Date.parse(`${wibToday()}T00:00:00Z`)) / 864e5);
  return days >= 0 && days <= 5 ? days : null;
}

// Paket privilege (kartu) ditampilkan sebagai tier di kartu member.
const TIERS = ["Platinum", "Gold", "Silver"];

const fmt = (d: string, month: "short" | "long" = "short") =>
  new Intl.DateTimeFormat("id-ID", { day: "numeric", month, year: "numeric", timeZone: "UTC" }).format(new Date(d + "T00:00:00Z"));

// Status membership global di kartu member.
function membershipLine(validUntil: string | null) {
  if (!validUntil) return "Membership aktif";
  return validUntil < wibToday() ? `Membership berakhir ${fmt(validUntil)}` : `Membership aktif s.d. ${fmt(validUntil)}`;
}

// Dipakai sapaan dan isi halaman; cache() memastikan query hanya jalan sekali per request.
const getHome = cache(async () => {
  const supabase = await sessionClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/masuk");

  const db = adminClient();
  const { data: member } = await db.from("members").select("id, name, joined_at, photo_path, membership_valid_until").eq("auth_user_id", auth.user.id).maybeSingle();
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
        <Suspense fallback={<AmbienceImage photo={PHOTOS.lounge} sizes="100vw" priority />}><HeroPhotos /></Suspense>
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

// Foto beranda bergantian dari semua outlet; bila daftar kosong, pakai foto lounge bawaan.
async function HeroPhotos() {
  const slides = await heroPhotos();
  if (!slides.length) return <AmbienceImage photo={PHOTOS.lounge} sizes="100vw" priority />;
  return <HeroRotator slides={slides} />;
}

async function Greeting({ searchParams }: { searchParams: PageProps<"/beranda">["searchParams"] }) {
  const { member } = await getHome();
  const isNew = (await searchParams).baru === "1";
  const welcome = isNew
    ? ((await adminClient().from("app_settings").select("value").eq("key", "welcome_message").maybeSingle()).data?.value as string | undefined)
    : undefined;
  return (
    <header className="flex max-w-2xl flex-col gap-3">
      <p className="label !text-warm-sand">{isNew ? "Akun aktif" : "Beranda"}</p>
      <h1 className="page-title">Hai, {member.name.split(" ")[0]}</h1>
      {isNew && <p className="leading-relaxed text-white/80">{welcome || "Selamat datang di Samsara Membership. Tunjukkan kartu ini ke staff saat berkunjung."}</p>}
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
  const db = adminClient();
  const nowIso = new Date().toISOString();
  const [{ usage }, photo, { data: inv }, { data: news }] = await Promise.all([
    memberHistory(member.id),
    signedUrl("profile-photos", member.photo_path),
    db.from("event_invitations").select("events!inner(id, title, starts_at, ends_at, status, outlets(name, city))")
      .eq("member_id", member.id).eq("events.status", "published").gte("events.ends_at", nowIso),
    db.from("notifications").select("id, source_id, title, created_at, read_at").eq("member_id", member.id)
      .eq("source_type", "announcement").order("created_at", { ascending: false }).limit(3),
  ]);
  const nextEvent = ((inv ?? []) as unknown as { events: { id: string; title: string; starts_at: string; ends_at: string; outlets: { name: string; city: string | null } } }[])
    .map((i) => i.events).sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
  const stats = usageStats(usage);
  const usedBy = new Map(stats.byPackage.map((p) => [p.assignmentId, p]));
  const tier = rows.find((r) => r.status === "active" && TIERS.includes(r.packages.name));

  return (
    <div className="wrap home-grid">
      {/* Kartu member: gaya .member-card landing di atas band charcoal */}
      <section id="kartu" aria-label="Kartu member" className="home-card scroll-mt-[calc(var(--header-h)+16px)] m-card !p-0">
        <div className="px-6 pb-7 pt-9 text-center">
          {photo ? (
            <div className="mb-[18px] flex justify-center"><Avatar name={member.name} url={photo} size={84} /></div>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src="/assets/mark-black.webp" alt="" width={240} height={259} className="mx-auto mb-[18px] h-auto w-11" />
          )}
          <p className="text-[22px] font-bold leading-[1.1] lg:text-[26px]">{member.name}</p>
          <p className="label label-accent mt-2.5">
            {tier ? `${tier.packages.name} · ${tier.outlets.name}${tier.outlets.city ? " " + tier.outlets.city : ""}` : "Member"}
          </p>
          <p className="label mt-7">Member sejak {fmt(member.joined_at, "long")}</p>
          <p className="label mt-1">{membershipLine(member.membership_valid_until)}</p>
          <MemberQr />
        </div>
      </section>

      <div className="flex min-w-0 flex-col gap-6">
        {member.membership_valid_until && member.membership_valid_until < wibToday() && (
          <p role="alert" className="alert">
            Keanggotaan kamu berakhir {fmt(member.membership_valid_until)}. Kamu tetap bisa masuk dan melihat riwayat,
            tetapi klaim benefit baru ditolak sampai outlet memperpanjang masa keanggotaan.
          </p>
        )}
        <OnboardingCard />
      <section className="m-card flex flex-col gap-4" aria-labelledby="paket">
        <p className="label label-accent">Paket kamu</p>
        <h2 id="paket" className="section-title lg:text-[28px]">Paket aktif</h2>
        {rows.length ? (
          <ul className="lined">
            {rows.map((r) => (
              <li key={r.id}>
                <Link href={`/paket/${r.id}`} className="group grid grid-cols-[1fr_auto_auto] items-baseline gap-3 py-4 lg:py-6">
                  <span className="min-w-0">
                    <span className="block text-[18px] font-bold uppercase leading-[1.15] group-hover:text-terracotta-text lg:text-[22px]">{r.packages.name}</span>
                    <span className="mt-1 block text-sm text-on-surface-variant">
                      {usedBy.get(r.id)
                        ? <><b className="font-semibold text-on-surface">{usedBy.get(r.id)!.claims}x</b> klaim · terakhir {whenShort(usedBy.get(r.id)!.last)}</>
                        : r.status === "scheduled" ? "Belum mulai" : "Belum pernah dipakai"}
                    </span>
                  </span>
                  <span className={`label text-right ${expiringIn(r) !== null ? "label-accent" : ""}`}>
                    {r.status === "scheduled" ? `Mulai ${fmt(r.start_date)}`
                      : expiringIn(r) === 0 ? "Hari terakhir"
                      : expiringIn(r) !== null ? `Habis ${expiringIn(r)} hari lagi`
                      : r.end_date ? `S.d. ${fmt(r.end_date)}` : "Tanpa batas"}
                  </span>
                  <span aria-hidden="true" className="text-on-surface-variant transition-transform group-hover:translate-x-0.5">→</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl bg-surface-low p-4 text-sm text-on-surface-variant">
            Belum ada paket aktif. Paket muncul di sini setelah admin outlet meng-assign-nya untukmu.
          </p>
        )}
      </section>


        {(nextEvent || (news ?? []).length > 0) && (
          <section className="m-card flex flex-col gap-4" aria-labelledby="kabar">
            <h2 id="kabar" className="section-title lg:text-[28px]">Kabar untukmu</h2>
            <ul className="lined">
              {nextEvent && (
                <li>
                  <Link href={`/undangan/${nextEvent.id}`} className="flex flex-col gap-1 py-4 hover:bg-surface-low">
                    <span className="label label-accent">Undangan</span>
                    <b className="text-[17px] font-bold uppercase leading-tight">{nextEvent.title}</b>
                    <span className="text-sm text-on-surface-variant">{placeLabel(nextEvent.outlets)} · {fmtEventTime(nextEvent.starts_at, nextEvent.ends_at)}</span>
                  </Link>
                </li>
              )}
              {(news ?? []).map((n) => (
                <li key={n.id}>
                  <Link href={`/pengumuman/${n.source_id}`} className="flex flex-col gap-1 py-4 hover:bg-surface-low">
                    <span className="label label-accent">Pengumuman{n.read_at ? "" : " · baru"}</span>
                    <b className="text-[17px] font-bold uppercase leading-tight">{n.title}</b>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-x-6">
              <Link href="/undangan" className="text-link">Semua undangan</Link>
              <Link href="/pengumuman" className="text-link">Semua pengumuman</Link>
            </div>
          </section>
        )}

        <section className="m-card flex flex-col gap-4" aria-labelledby="riwayat">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id="riwayat" className="section-title lg:text-[28px]">Riwayat terbaru</h2>
            {usage.length > 0 && (
              <p className="font-mono text-[13px] tabular-nums"><b>{stats.claims}</b> klaim · <b>{stats.claimsThisMonth}</b> bulan ini</p>
            )}
          </div>
          <UsageTable items={usage.slice(0, 8)} empty="Belum ada klaim atau kunjungan. Tunjukkan QR ke staff saat berkunjung." />
          {usage.length > 0 && <Link href="/riwayat" className="btn btn-outline self-start">Lihat riwayat lengkap</Link>}
        </section>

        <LogoutButton />
      </div>
    </div>
  );
}
