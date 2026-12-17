import { ArrowRight, ChevronRight, ClipboardCheck, Megaphone, QrCode, Ticket } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { cache, Suspense } from "react";
import { OnboardingCard } from "@/components/push";
import { fmtEventTime, placeLabel } from "@/lib/events";
import { wibToday } from "@/lib/dates";
import { memberHistory } from "@/lib/member";
import { heroPhotos } from "@/lib/outlet-photos";
import { adminClient } from "@/lib/supabase/admin";
import { sessionClient } from "@/lib/supabase/server";
import { mediaUrl } from "@/lib/upload";
import { usageStats } from "@/lib/usage-stats";
import { PACKAGE_SELECT, type PackageRow as Row, TIERS, packageStatus } from "@/lib/member-packages";
import { UsageRows } from "../riwayat/usage-rows";
import { HeroRotator } from "./hero-rotator";

export const metadata: Metadata = { title: "Beranda · Samsara Membership" };

const TZ = "Asia/Jakarta";
const fmt = (d: string) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(d + "T00:00:00Z"));
const evDay = (iso: string) => new Intl.DateTimeFormat("id-ID", { weekday: "short", day: "numeric", month: "short", timeZone: TZ }).format(new Date(iso));

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: TZ }).format(new Date()));
  return h < 11 ? "Selamat pagi" : h < 15 ? "Selamat siang" : h < 18 ? "Selamat sore" : "Selamat malam";
}

// Dipakai sapaan dan isi halaman; cache() memastikan query hanya jalan sekali per request.
const getHome = cache(async () => {
  const supabase = await sessionClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/masuk");

  const db = adminClient();
  const { data: member, error: memberError } = await db.from("members").select("id, name, joined_at, photo_path, membership_valid_until").eq("auth_user_id", auth.user.id).maybeSingle();
  if (memberError) throw new Error("Gagal memuat member", { cause: memberError });
  if (!member) redirect("/masuk");

  const { data, error } = await db
    .from("assignments")
    .select(PACKAGE_SELECT)
    .eq("member_id", member.id)
    .in("status", ["active", "scheduled"])
    .order("start_date");
  if (error) throw new Error("Gagal memuat paket", { cause: error });
  return { member, rows: (data ?? []) as unknown as Row[] };
});

export default function BerandaPage({ searchParams }: PageProps<"/beranda">) {
  return (
    <div className="m-wrap flex flex-col gap-5 pt-5 md:pt-8">
      <Suspense fallback={<div className="h-[92px]" aria-hidden="true" />}>
        <Greeting searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<HomeSkeleton />}>
        <HomeBody />
      </Suspense>
    </div>
  );
}

async function Greeting({ searchParams }: { searchParams: PageProps<"/beranda">["searchParams"] }) {
  const { member, rows } = await getHome();
  const isNew = (await searchParams).baru === "1";
  const welcome = isNew
    ? ((await adminClient().from("app_settings").select("value").eq("key", "welcome_message").maybeSingle()).data?.value as string | undefined)
    : undefined;
  const tier = rows.find((r) => r.status === "active" && TIERS.includes(r.packages.name));
  const home = tier ?? rows.find((r) => r.status === "active");
  const today = new Intl.DateTimeFormat("id-ID", { weekday: "long", timeZone: TZ }).format(new Date());
  return (
    <section className="flex flex-col items-start gap-2">
      <p className="samsara-mono-label text-muted">{[today, home && placeLabel(home.outlets)].filter(Boolean).join(" · ")}</p>
      <h1 className="font-display text-2xl font-bold tracking-tight md:text-3xl lg:text-[40px] lg:leading-tight">{greeting()}, {member.name.split(" ")[0]}</h1>
      <span className="m-badge samsara-mono-label">
        <span className="size-1.5 rounded-full bg-brass" aria-hidden="true" />
        {tier ? `${tier.packages.name} member` : "Member"}
      </span>
      {isNew && <p className="mt-1 text-sm leading-relaxed text-muted">{welcome || "Selamat datang di Samsara Membership. Tunjukkan kartu member ke staff saat berkunjung."}</p>}
    </section>
  );
}

function HomeSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true">
      <span className="sr-only" role="status">Memuat</span>
      <div className="grid grid-cols-2 gap-3"><div className="h-36 animate-pulse rounded-2xl bg-pine-soft" /><div className="h-36 animate-pulse rounded-2xl bg-pine-soft" /></div>
      <div className="aspect-[16/9] animate-pulse rounded-2xl bg-pine-soft" />
    </div>
  );
}

async function HomeBody() {
  const { member, rows } = await getHome();
  const db = adminClient();
  const nowIso = new Date().toISOString();
  const [{ usage }, slides, { data: inv }, { data: news }] = await Promise.all([
    memberHistory(member.id),
    heroPhotos(),
    db.from("event_invitations").select("events!inner(id, title, starts_at, ends_at, status, image_path, outlets(name, city))")
      .eq("member_id", member.id).eq("events.status", "published").gte("events.ends_at", nowIso),
    db.from("notifications").select("id, source_id, title, created_at, read_at").eq("member_id", member.id)
      .eq("source_type", "announcement").order("created_at", { ascending: false }).limit(3),
  ]);
  type Ev = { id: string; title: string; starts_at: string; ends_at: string; image_path: string | null; outlets: { name: string; city: string | null } };
  const nextEvent = ((inv ?? []) as unknown as { events: Ev }[]).map((i) => i.events).sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
  const eventImage = nextEvent ? mediaUrl(nextEvent.image_path) : null;
  const stats = usageStats(usage);
  const usedBy = new Map(stats.byPackage.map((p) => [p.assignmentId, p]));
  const active = rows.filter((r) => r.status === "active");
  const unused = active.filter((r) => !usedBy.has(r.id)).length;
  const expired = member.membership_valid_until && member.membership_valid_until < wibToday();

  return (
    <>
      {expired && (
        <p role="alert" className="rounded-2xl border border-clay/30 bg-white p-4 text-sm font-medium leading-relaxed text-clay">
          Keanggotaan kamu berakhir {fmt(member.membership_valid_until!)}. Kamu tetap bisa masuk dan melihat riwayat,
          tetapi klaim benefit baru ditolak sampai outlet memperpanjang masa keanggotaan.
        </p>
      )}
      <OnboardingCard />

      {/* Bento 12 kolom, dua kolom tinggi sama (grid items-stretch bawaan).
          Desktop: kiri 7 = QR + Paket berdampingan, banner mengisi sisa tinggi; kanan 5 = Ringkasan, Riwayat, Pengumuman bertumpuk.
          Tablet: 2 kolom. HP: 2 kolom untuk pintasan, lainnya satu kolom penuh (pembungkus desktop memakai display: contents). */}
      <div className="grid grid-cols-2 gap-x-3 gap-y-5 md:gap-x-5 lg:grid-cols-12" aria-label="Ringkasan beranda">
        <div className="contents lg:col-span-7 lg:flex lg:flex-col lg:gap-5">
        <div className="contents lg:grid lg:grid-cols-2 lg:gap-5">
        <Link href="/kartu" className="m-bento-dark flex min-h-36 flex-col justify-between rounded-[22px] bg-pine p-4 text-white lg:min-h-32 lg:p-6">
          <span className="grid size-10 place-items-center rounded-xl bg-white text-pine">
            <QrCode className="size-6" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <span className="mt-5 block">
            <span className="block font-display text-sm font-bold">Buka QR Kasir</span>
            <span className="mt-0.5 block text-xs text-white/75">Scan cepat di outlet →</span>
          </span>
        </Link>
        <Link href="/paket" className="samsara-card flex min-h-36 flex-col justify-between p-4 lg:min-h-32 lg:p-6">
          <span className="font-display text-3xl font-bold">{active.length}</span>
          <span className="mt-4 block">
            <span className="block font-display text-sm font-bold">Paket Aktif</span>
            {active.length > 0 && (
              <span className="mt-1 flex items-center gap-1.5 text-xs text-brass">
                <span className="size-1.5 rounded-full bg-brass" aria-hidden="true" />
                {unused ? `${unused} belum dipakai` : "Semua sudah dipakai"}
              </span>
            )}
          </span>
        </Link>
        </div>

      {/* Banner: undangan terdekat, atau foto suasana outlet bergantian */}
      <Link href={nextEvent ? `/undangan/${nextEvent.id}` : "/undangan"} className="samsara-card col-span-2 flex flex-col overflow-hidden lg:flex-1">
        <div className={`m-photo aspect-[16/9] md:aspect-[21/9] lg:aspect-auto lg:min-h-52 lg:flex-1 ${eventImage ? "" : "m-photo-shade"}`}>
          {eventImage
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={eventImage} alt="" decoding="async" />
            : slides.length ? <HeroRotator slides={slides} /> : null}
        </div>
        <div className="flex items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <p className="samsara-mono-label text-brass">{nextEvent ? "Undangan eksklusif" : "Undangan event"}</p>
            <p className="mt-1 font-display text-sm font-bold">
              {nextEvent ? `${nextEvent.title} · ${evDay(nextEvent.starts_at)}` : "Belum ada undangan baru"}
            </p>
            {nextEvent && <p className="mt-0.5 truncate text-xs text-muted">{placeLabel(nextEvent.outlets)} · {fmtEventTime(nextEvent.starts_at, nextEvent.ends_at)}</p>}
          </div>
          <ArrowRight className="size-4 shrink-0 text-brass" aria-hidden="true" />
        </div>
      </Link>
        </div>

        <div className="contents lg:col-span-5 lg:flex lg:flex-col lg:gap-5">
        {/* Ringkasan manfaat: paket yang berjalan */}
        <section className="samsara-card col-span-2 p-4 md:col-span-1 " aria-labelledby="manfaat">
          <div className="mb-1 flex items-center justify-between">
            <h2 id="manfaat" className="font-display text-sm font-bold">Ringkasan Manfaat</h2>
            <Link href="/paket" className="inline-flex min-h-10 items-center text-xs font-semibold text-brass">Lihat semua →</Link>
          </div>
          {rows.length ? (
            <ul className="divide-y divide-hairline">
              {rows.slice(0, 4).map((r) => {
                const Icon = TIERS.includes(r.packages.name) ? Ticket : ClipboardCheck;
                const used = usedBy.get(r.id);
                return (
                  <li key={r.id}>
                    <Link href={`/paket/${r.id}`} className="flex items-center justify-between gap-3 py-3">
                      <span className="flex min-w-0 items-center gap-3">
                        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-pine-soft text-pine">
                          <Icon className="size-4" strokeWidth={1.7} aria-hidden="true" />
                        </span>
                        <span className="min-w-0 text-sm">
                          <strong className="font-semibold">{r.packages.name}</strong>
                          <span className="block truncate text-xs text-muted">
                            {used ? `${used.claims}x klaim` : r.status === "scheduled" ? "Belum mulai" : "Belum dipakai"} · {packageStatus(r)}
                          </span>
                        </span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="py-2 text-sm text-muted">Belum ada paket aktif. Paket muncul di sini setelah admin outlet meng-assign-nya untukmu.</p>
          )}
        </section>

        {/* Riwayat terbaru */}
        <section className="samsara-card col-span-2 md:col-span-1 " aria-labelledby="riwayat">
          <div className="flex items-center justify-between px-4 pt-3">
            <h2 id="riwayat" className="font-display text-sm font-bold">Riwayat Terbaru</h2>
            <Link href="/riwayat" className="inline-flex min-h-10 items-center text-xs font-semibold text-brass">Lihat semua →</Link>
          </div>
          {usage.length
            ? <UsageRows items={usage.slice(0, 3)} />
            : <p className="px-4 pb-4 pt-1 text-sm text-muted">Belum ada klaim atau kunjungan. Tunjukkan QR ke staff saat berkunjung.</p>}
        </section>

      {(news ?? []).length > 0 && (
        <section className="samsara-card col-span-2 p-4" aria-labelledby="kabar">
          <div className="mb-1 flex items-center justify-between">
            <h2 id="kabar" className="font-display text-sm font-bold">Pengumuman</h2>
            <Link href="/pengumuman" className="inline-flex min-h-10 items-center text-xs font-semibold text-brass">Lihat semua →</Link>
          </div>
          <ul className="divide-y divide-hairline">
            {(news ?? []).map((n) => (
              <li key={n.id}>
                <Link href={`/pengumuman/${n.source_id}`} className="flex items-center gap-3 py-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brass-soft text-brass">
                    <Megaphone className="size-4" strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  <span className={`min-w-0 flex-1 text-sm ${n.read_at ? "" : "font-semibold"}`}>{n.title}</span>
                  {!n.read_at && <span className="size-2 shrink-0 rounded-full bg-pine" aria-label="Baru" />}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
        </div>
      </div>
    </>
  );
}
