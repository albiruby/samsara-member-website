"use client";

import { useState, useTransition } from "react";
import { Avatar } from "@/components/avatar";
import { dailyLimitMessage, rejectMessage } from "@/lib/claims";
import type { MemberView, ViewBlock, ViewPackage } from "@/lib/scan";
import type { ClaimResult, LookupResult } from "@/lib/scan-actions";
import { Camera } from "./camera";
import { PairingDialog } from "./pairing-dialog";
import type { StartPairingResult } from "./pairing-actions";

type Screen =
  | { kind: "scan"; error?: string }
  | { kind: "member"; session: string; view: MemberView }
  | { kind: "rejected"; code: string; name?: string }
  | { kind: "confirm"; session: string; view: MemberView; assignmentId: string; blockId: string; menu: MenuOption; packageName: string }
  | { kind: "result"; session: string; result: ClaimResult };

const shortDate = (d: string) =>
  new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

type MenuOption = Extract<ViewBlock, { type: "claim_quota" }>["menus"][number];

const KIND_LABEL: Record<MenuOption["kind"], string> = { drink: "Minuman", food: "Makanan", other: "Lainnya" };
const KIND_EDGE: Record<MenuOption["kind"], string> = { drink: "border-l-[#2f6f8f]", food: "border-l-[#b5643c]", other: "border-l-outline-variant" };

export type ScanApi = {
  lookupQr: (outletId: string, text: string) => Promise<LookupResult>;
  lookupCode: (outletId: string, phone: string, code: string) => Promise<LookupResult>;
  claim: (session: string, assignmentId: string, blockId: string, menuId: string) => Promise<ClaimResult>;
  visit: (session: string, assignmentId: string, receipt: string, amount: string) => Promise<ClaimResult>;
  startPairing: () => Promise<StartPairingResult>;
  pollPairing: (id: string) => Promise<{ payload?: string }>;
  stopPairing: (id: string) => Promise<void>;
};

// Permintaan putus di tengah jalan: server mungkin sudah mencatat. Jangan kembali ke daftar menu
// yang lama, supaya kasir tidak mengulang tanpa mengecek.
function unsure(detail: string): ClaimResult {
  const time = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Asia/Jakarta" }).format(new Date());
  return { ok: false, unsure: true, code: null, title: "Koneksi terputus", detail, view: null, time };
}

export function Scanner({ outletId, outletName, api }: { outletId: string; outletName: string; api: ScanApi }) {
  const { claim, lookupCode, lookupQr, visit, startPairing, pollPairing, stopPairing } = api;
  const [screen, setScreen] = useState<Screen>({ kind: "scan" });
  const [pairingOpen, setPairingOpen] = useState(false);
  const [busy, start] = useTransition();

  const handle = (r: LookupResult) => {
    if ("found" in r) setScreen({ kind: "member", session: r.found.session, view: r.found.view });
    else if ("rejected" in r) setScreen({ kind: "rejected", ...r.rejected });
    else setScreen({ kind: "scan", error: r.error });
  };
  const run = (job: () => Promise<LookupResult>) => start(async () => {
    try { handle(await job()); } catch { setScreen({ kind: "scan", error: "Koneksi terputus. Coba lagi." }); }
  });
  const next = () => setScreen({ kind: "scan" });

  if (screen.kind === "rejected") {
    return (
      <Verdict ok={false} title={screen.name ?? "Tidak dikenali"} detail={rejectMessage(screen.code)}>
        <button type="button" className="btn btn-dark" onClick={next} autoFocus>Scan berikutnya</button>
      </Verdict>
    );
  }

  if (screen.kind === "result") {
    const { result, session } = screen;
    return (
      <Verdict ok={result.ok} label={result.unsure ? "Belum pasti" : undefined} title={result.title}
        sub={result.view ? `${result.view.name} · ${result.time} WIB` : result.time}
        detail={result.ok || result.code === "DAILY_LIMIT" || !result.code ? result.detail : rejectMessage(result.code)}>
        {result.view && (
          <button type="button" className="btn btn-outline" onClick={() => setScreen({ kind: "member", session, view: result.view! })}>
            Kembali ke {result.view.name.split(" ")[0]}
          </button>
        )}
        <button type="button" className="btn btn-dark" onClick={next} autoFocus>Scan berikutnya</button>
      </Verdict>
    );
  }

  if (screen.kind === "confirm") {
    const { session, view, assignmentId, blockId, menu } = screen;
    const back = () => setScreen({ kind: "member", session, view });
    return (
      <ConfirmClaim view={view} menu={menu} packageName={screen.packageName} busy={busy} onCancel={back}
        onConfirm={() => start(async () => {
          const result = await claim(session, assignmentId, blockId, menu.id)
            .catch(() => unsure("Klaim mungkin sudah tercatat. Scan ulang QR member dan cek sisa kuota sebelum mengklaim lagi."));
          setScreen({ kind: "result", session, result });
        })} />
    );
  }

  if (screen.kind === "member") {
    return (
      <MemberPanel view={screen.view} outletName={outletName} busy={busy} onDone={next}
        onClaim={(a, b, m) => {
          // Klaim belum disimpan: kasir melihat dulu nama member dan menu yang dipilih.
          const pkg = screen.view.packages.find((p) => p.assignmentId === a);
          const block = pkg?.blocks.find((x) => x.id === b);
          const menu = block?.type === "claim_quota" ? block.menus.find((x) => x.id === m) : undefined;
          if (pkg && menu) setScreen({ kind: "confirm", session: screen.session, view: screen.view, assignmentId: a, blockId: b, menu, packageName: pkg.name });
        }}
        onVisit={(a, receipt, amount) => start(async () => {
          const result = await visit(screen.session, a, receipt, amount)
            .catch(() => unsure("Kunjungan mungkin sudah tercatat. Cek Log klaim atau tanya admin sebelum mencatat ulang."));
          setScreen({ kind: "result", session: screen.session, result });
        })} />
    );
  }

  return (
    <>
      <div className="grid gap-6 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] md:gap-10">
        <div className="flex flex-col gap-3">
          <Camera active={!busy} onRead={(text) => run(() => lookupQr(outletId, text))} />
          <p className="label" aria-live="polite">{busy ? "Memeriksa QR..." : `Arahkan kamera ke QR di HP member · ${outletName}`}</p>
          <button type="button" className="btn btn-outline" onClick={() => setPairingOpen(true)}>
            Scan pakai HP (desktop tanpa kamera)
          </button>
          {screen.error && <p role="alert" className="text-sm text-error">{screen.error}</p>}
        </div>
        <ManualForms busy={busy}
          onPayload={(t) => run(() => lookupQr(outletId, t))}
          onCode={(p, c) => run(() => lookupCode(outletId, p, c))} />
      </div>

      <PairingDialog
        open={pairingOpen}
        start={startPairing}
        poll={pollPairing}
        stop={stopPairing}
        onClose={() => setPairingOpen(false)}
        onPayload={(text) => { setPairingOpen(false); run(() => lookupQr(outletId, text)); }}
      />
    </>
  );
}

function ConfirmClaim({ view, menu, packageName, busy, onCancel, onConfirm }: {
  view: MemberView; menu: MenuOption; packageName: string; busy: boolean; onCancel: () => void; onConfirm: () => void;
}) {
  return (
    <section aria-labelledby="konfirmasi" className="mx-auto flex w-full max-w-xl flex-col gap-6 border border-outline-variant bg-white p-6 md:p-8">
      <p id="konfirmasi" className="label label-accent">Periksa sebelum klaim</p>
      <div className="flex items-center gap-4">
        <Avatar name={view.name} url={view.photoUrl} size={88} />
        <div className="min-w-0">
          <p className="label">Member</p>
          <p className="text-[26px] font-extrabold uppercase leading-[1.05] md:text-[30px]">{view.name}</p>
          <p className="label mt-1">HP ••••{view.phoneTail}</p>
        </div>
      </div>
      <div className={`border border-outline-variant border-l-[6px] ${KIND_EDGE[menu.kind]} bg-surface-low p-4`}>
        <p className="label">{menu.category ?? KIND_LABEL[menu.kind]} · {packageName}</p>
        <p className="mt-1 text-[28px] font-extrabold leading-tight md:text-[32px]">{menu.name}</p>
      </div>
      <button type="button" className="btn btn-dark min-h-16 text-[20px]" disabled={busy} onClick={onConfirm} autoFocus>
        {busy ? "Mencatat..." : "Klaim"}
      </button>
      <button type="button" className="btn btn-outline" disabled={busy} onClick={onCancel}>Batal, pilih ulang</button>
    </section>
  );
}

export function ManualForms({ busy, onPayload, onCode }: { busy: boolean; onPayload: (t: string) => void; onCode: (phone: string, code: string) => void }) {
  return (
    <div className="flex flex-col gap-8">
      <form className="flex flex-col gap-3 border border-outline-variant bg-white p-5"
        onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); onCode(String(f.get("phone")), String(f.get("code"))); }}>
        <h2 className="section-title">Kode manual</h2>
        <p className="text-sm leading-relaxed text-on-surface-variant">Kamera bermasalah? Minta nomor HP member dan 6 angka di bawah QR-nya.</p>
        <label className="field">
          <span className="label">Nomor HP member</span>
          <input name="phone" type="tel" inputMode="tel" autoComplete="off" className="field-input" placeholder="0812..." required />
        </label>
        <label className="field">
          <span className="label">Kode 6 angka</span>
          <input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} className="field-input field-pin" placeholder="000000" required />
        </label>
        <button className="btn btn-dark" disabled={busy}>{busy ? "Memeriksa..." : "Periksa"}</button>
      </form>
      {/* Pemindai USB/Bluetooth di kasir mengetik isi QR lalu Enter. */}
      <form className="flex flex-col gap-2"
        onSubmit={(e) => { e.preventDefault(); const el = e.currentTarget.elements.namedItem("payload") as HTMLInputElement; onPayload(el.value); el.value = ""; }}>
        <label className="field">
          <span className="label">Pemindai kasir</span>
          <input name="payload" autoComplete="off" spellCheck={false} className="field-input font-mono text-[13px]" placeholder="Klik di sini lalu scan dengan pemindai" />
        </label>
      </form>
    </div>
  );
}

export function Verdict({ ok, label, title, sub, detail, children }: { ok: boolean; label?: string; title: string; sub?: string; detail?: string | null; children: React.ReactNode }) {
  return (
    <section role="status" aria-live="assertive" className={`flex flex-col gap-6 p-6 text-white md:p-10 ${ok ? "bg-[#2f5a34]" : "bg-error"}`}>
      <div className="flex items-start gap-5">
        <span aria-hidden="true" className="grid size-16 shrink-0 place-items-center border-2 border-white text-[34px] font-bold leading-none">{ok ? "✓" : "✕"}</span>
        <div className="flex min-w-0 flex-col gap-2">
          <p className="label !text-white/80">{label ?? (ok ? "Berhasil" : "Ditolak")}</p>
          <p className="text-[26px] font-extrabold uppercase leading-[1.05] md:text-[34px]">{title}</p>
          {sub && <p className="text-white/85">{sub}</p>}
        </div>
      </div>
      {detail && <p className="text-[17px] leading-relaxed">{detail}</p>}
      <div className="verdict-actions flex flex-col gap-3 sm:flex-row">{children}</div>
    </section>
  );
}

type PanelProps = {
  view: MemberView; outletName: string; busy: boolean; onDone: () => void;
  onClaim: (assignmentId: string, blockId: string, menuId: string) => void;
  onVisit: (assignmentId: string, receipt: string, amount: string) => void;
};

function MemberPanel({ view, outletName, busy, onDone, onClaim, onVisit }: PanelProps) {
  const usable = view.packages.filter((p) => p.usable);
  const other = view.packages.filter((p) => !p.usable);
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-4 border-l-4 border-[#2f5a34] bg-white p-5 md:flex-row md:items-center md:justify-between md:p-6">
        <div className="flex items-center gap-4">
          <Avatar name={view.name} url={view.photoUrl} size={72} />
          <div>
          <p className="label label-accent">Member terverifikasi</p>
          <h2 className="mt-1 text-[28px] font-extrabold uppercase leading-[1.05] md:text-[34px]">{view.name}</h2>
          <p className="label mt-2">HP ••••{view.phoneTail} · member sejak {shortDate(view.joinedAt)}</p>
          </div>
        </div>
        <button type="button" className="btn btn-outline" onClick={onDone}>Selesai</button>
      </header>

      {usable.length === 0 && (
        <p className="border border-dashed border-outline-variant p-5 text-on-surface-variant">
          Member ini tidak punya paket yang bisa dipakai di {outletName} hari ini.
          {other.some((p) => p.offOutlet) ? " Paketnya berlaku di outlet lain, lihat di bawah." : ""}
        </p>
      )}
      {usable.map((p) => <PackageCard key={p.assignmentId} p={p} busy={busy} onClaim={onClaim} onVisit={onVisit} />)}

      {other.length > 0 && (
        <section className="flex flex-col gap-4">
          <h3 className="label">Tidak bisa dipakai sekarang</h3>
          {other.map((p) => <LockedPackage key={p.assignmentId} p={p} outletName={outletName} />)}
        </section>
      )}
    </div>
  );
}

// Paket milik member yang tidak bisa dipakai di sini: isinya tetap terlihat, tanpa tombol klaim.
function LockedPackage({ p, outletName }: { p: ViewPackage; outletName: string }) {
  const lines = p.blocks.map((b) => b.type === "claim_quota" ? `Kuota klaim · ${b.rule}` : b.text);
  return (
    <section className="flex flex-col gap-3 border border-dashed border-outline-variant bg-surface-low p-5">
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="text-[18px] font-bold uppercase leading-tight text-on-surface-variant">{p.name} <span className="label">v{p.version}</span></h3>
        <span className="label shrink-0">{p.endDate ? `S.d. ${shortDate(p.endDate)}` : "Tanpa batas"}</span>
      </div>
      <p className="border-l-4 border-error bg-white p-3 text-[15px] font-semibold">
        {p.offOutlet ? `Tidak bisa dipakai di ${outletName}.` : p.note}
      </p>
      {p.offOutlet && p.validAt.length > 0 && (
        <p className="text-sm text-on-surface-variant">Paket ini hanya berlaku di: <b className="font-semibold text-on-surface">{p.validAt.join(", ")}</b>.</p>
      )}
      {lines.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm text-on-surface-variant">
          {lines.map((l, i) => <li key={i}>· {l}</li>)}
        </ul>
      )}
    </section>
  );
}

function PackageCard({ p, busy, onClaim, onVisit }: { p: ViewPackage; busy: boolean } & Pick<PanelProps, "onClaim" | "onVisit">) {
  const [visitOpen, setVisitOpen] = useState(false);
  return (
    <section className="flex flex-col gap-5 border border-outline-variant bg-white p-5 md:p-6">
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="text-[20px] font-bold uppercase leading-tight">{p.name} <span className="label">v{p.version}</span></h3>
        <span className="label shrink-0">{p.endDate ? `S.d. ${shortDate(p.endDate)}` : "Tanpa batas"}</span>
      </div>
      {p.daysLeft !== null && p.daysLeft <= 5 && (
        <p role="note" className="border-l-4 border-terracotta bg-surface-low p-3 text-[15px] font-semibold">
          {p.daysLeft <= 0 ? "Paket berakhir hari ini." : `Paket habis ${p.daysLeft} hari lagi.`} Tawarkan perpanjangan ke member.
        </p>
      )}
      {p.blocks.map((b) => <BlockRow key={b.id} b={b} busy={busy} onClaim={(blockId, menuId) => onClaim(p.assignmentId, blockId, menuId)} />)}
      <div className="border-t border-outline-variant pt-4">
        {visitOpen ? (
          <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
            onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); onVisit(p.assignmentId, String(f.get("receipt")), String(f.get("amount"))); }}>
            <label className="field"><span className="label">No. struk ESB (opsional)</span><input name="receipt" maxLength={40} className="field-input" /></label>
            <label className="field"><span className="label">Total tagihan (opsional)</span><input name="amount" inputMode="numeric" className="field-input" placeholder="Rp" /></label>
            <button className="btn btn-dark" disabled={busy}>Catat</button>
          </form>
        ) : (
          <button type="button" className="text-link" onClick={() => setVisitOpen(true)}>Catat kunjungan</button>
        )}
      </div>
    </section>
  );
}

function BlockRow({ b, busy, onClaim }: { b: ViewBlock; busy: boolean; onClaim: (blockId: string, menuId: string) => void }) {
  if (b.type === "discount") {
    return <p className="flex gap-3 text-[15px]"><span className="label label-accent w-24 shrink-0 pt-0.5">Diskon</span><span>{b.text}. Berikan di kasir.</span></p>;
  }
  if (b.type === "privilege") {
    return <p className="flex gap-3 text-[15px]"><span className="label label-accent w-24 shrink-0 pt-0.5">Privilege</span><span>{b.text}</span></p>;
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="label label-accent">Kuota klaim</p>
        <p className="font-mono text-[13px] tabular-nums">
          Hari ini <b>{b.today}/{b.maxPerDay}</b>{b.maxTotal !== null && <> · total <b>{b.total}/{b.maxTotal}</b></>}
        </p>
      </div>
      <p className="text-sm text-on-surface-variant">{b.rule}</p>
      {b.blocked ? (
        <p className="border-l-4 border-error bg-surface-low p-3 text-[15px] font-semibold">{b.blocked === "DAILY_LIMIT" ? dailyLimitMessage(b.lastAt) : rejectMessage(b.blocked)}</p>
      ) : b.menus.length === 0 ? (
        <p className="text-sm text-on-surface-variant">Belum ada menu aktif untuk blok ini di outlet ini.</p>
      ) : (
        <>
          <p className="text-sm text-on-surface-variant">Pilih menu. Urutan dari yang paling sering diklaim di outlet ini. Klaim baru tersimpan setelah dikonfirmasi.</p>
          <ul aria-label="Pilih menu" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {b.menus.map((m) => (
              <li key={m.id}>
                <button type="button" disabled={busy} onClick={() => onClaim(b.id, m.id)}
                  className={`flex min-h-16 w-full flex-col justify-center gap-0.5 border border-outline-variant border-l-[6px] ${KIND_EDGE[m.kind]} bg-white px-4 py-3 text-left hover:bg-surface-low focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-60`}>
                  <span className="text-[17px] font-semibold leading-snug">{m.name}</span>
                  <span className="label">{m.category ?? KIND_LABEL[m.kind]}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
