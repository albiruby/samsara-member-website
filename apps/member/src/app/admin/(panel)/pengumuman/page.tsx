import { ExportLink } from "@/components/export-link";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { SelectableRow, SelectionProvider, SelectionToolbar } from "@/components/selection";
import { TargetFields } from "@/components/target-fields";
import { fmtWib, toWibInput } from "@/lib/dates";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { targetLabel, targetOptions, type Target, type TargetOptions } from "@/lib/target";
import { mediaUrl } from "@/lib/upload";
import { deleteAnnouncements, publishNow, saveAnnouncement, withdrawAnnouncement } from "./actions";

export const metadata: Metadata = { title: "Pengumuman · Admin Samsara", robots: { index: false } };
export const instant = false;

type Ann = { id: string; title: string; body: string; image_path: string | null; target: Target; publish_at: string | null; send_push: boolean; status: string; created_at: string };

const STATUS: Record<string, { label: string; tone: string }> = {
  draft: { label: "Draf", tone: "bg-amber-50 text-amber-900" },
  scheduled: { label: "Terjadwal", tone: "bg-sky-50 text-sky-800" },
  published: { label: "Terkirim", tone: "bg-emerald-50 text-emerald-800" },
  withdrawn: { label: "Ditarik", tone: "bg-stone-100 text-stone-600" },
};

const TABS = [
  { key: "", label: "Semua" },
  { key: "published", label: "Terkirim" },
  { key: "withdrawn", label: "Ditarik" },
] as const;

function Fields({ a, opts }: { a?: Ann; opts: TargetOptions }) {
  return (
    <>
      <input type="hidden" name="id" value={a?.id ?? ""} />
      <label className="field"><span className="label">Judul</span>
        <input name="title" className="field-input" maxLength={100} defaultValue={a?.title}
          placeholder="Mis. Menu baru dan jam buka akhir pekan" /></label>
      <label className="field"><span className="label">Isi</span>
        <textarea name="body" rows={5} maxLength={2000} className="field-input !h-auto py-3" defaultValue={a?.body}
          placeholder="Tulis kabar singkat yang ingin dibaca member." /></label>
      <div className="flex flex-col gap-2">
        <label className="field"><span className="label">Gambar <span className="normal-case tracking-normal">(opsional, maks 2 MB)</span></span>
          <input name="image" type="file" accept="image/jpeg,image/png,image/webp" className="field-input py-2" /></label>
        {a?.image_path && (
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mediaUrl(a.image_path) ?? ""} alt="Gambar pengumuman saat ini" className="h-14 w-20 rounded-lg object-cover" />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="remove_image" className="size-4 accent-[var(--primary)]" /> Hapus gambar yang sekarang</label>
          </div>
        )}
      </div>
      <TargetFields opts={opts} value={a?.target} />
      <fieldset className="flex flex-col gap-2">
        <legend className="label mb-2">Kapan</legend>
        <label className="flex items-center gap-3 text-[15px]"><input type="radio" name="when" value="now" className="size-5 accent-[var(--primary)]" /> Kirim sekarang</label>
        <label className="flex flex-wrap items-center gap-3 text-[15px]">
          <input type="radio" name="when" value="schedule" defaultChecked={a?.status === "scheduled"} className="size-5 accent-[var(--primary)]" /> Jadwalkan
          <input type="datetime-local" name="publish_at" className="field-input !min-h-11 !w-auto" defaultValue={toWibInput(a?.publish_at)} aria-label="Waktu terbit (WIB)" />
          <span className="label">WIB</span>
        </label>
        <label className="flex items-center gap-3 text-[15px]"><input type="radio" name="when" value="draft" defaultChecked={!a || a.status === "draft"} className="size-5 accent-[var(--primary)]" /> Simpan sebagai draf</label>
      </fieldset>
      <label className="flex items-center gap-3 text-sm">
        <input type="checkbox" name="send_push" defaultChecked={a?.send_push ?? true} className="size-5 accent-[var(--primary)]" />
        Kirim juga sebagai notifikasi push (member yang mematikan push pengumuman tetap menerimanya di Inbox)
      </label>
    </>
  );
}

export default async function PengumumanPage({ searchParams }: PageProps<"/admin/pengumuman">) {
  await requireStaff(["superadmin"]);
  const sp = await searchParams;
  const tab = typeof sp.tab === "string" ? sp.tab : "";
  const editId = typeof sp.edit === "string" ? sp.edit : "";
  const db = adminClient();
  const [{ data }, opts, { data: stats }] = await Promise.all([
    db.from("announcements").select("id, title, body, image_path, target, publish_at, send_push, status, created_at").order("created_at", { ascending: false }).limit(50),
    targetOptions(),
    db.from("notifications").select("source_id, read_at").eq("source_type", "announcement").limit(20000),
  ]);
  const list = (data ?? []) as Ann[];
  const count = new Map<string, { sent: number; read: number }>();
  for (const n of stats ?? []) {
    const c = count.get(n.source_id!) ?? { sent: 0, read: 0 };
    c.sent++; if (n.read_at) c.read++;
    count.set(n.source_id!, c);
  }

  const editing = editId
    ? list.find((a) => a.id === editId && (a.status === "draft" || a.status === "scheduled"))
    : undefined;
  const visible = tab ? list.filter((a) => a.status === tab) : list;
  const counts: Record<string, number> = {
    "": list.length,
    published: list.filter((a) => a.status === "published").length,
    withdrawn: list.filter((a) => a.status === "withdrawn").length,
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-2">
          <p className="label label-accent">Inbox member</p>
          <h1 className="page-title">Pengumuman</h1>
          <ExportLink name="pengumuman" />
          <p className="lead max-w-2xl">
            Masuk ke inbox aplikasi member. Pengumuman yang ditarik hilang dari inbox, termasuk yang belum dibaca.
          </p>
        </div>
        <Link href="/admin/pengumuman#pengumuman-baru" className="btn btn-dark !w-auto px-5">+ Pengumuman baru</Link>
      </header>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        <section id="pengumuman-baru" className="card flex min-w-0 flex-col gap-5 p-5 md:p-6" aria-labelledby="form-pengumuman">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <h2 id="form-pengumuman" className="section-title">{editing ? "Ubah pengumuman" : "Pengumuman baru"}</h2>
              <p className="text-sm text-on-surface-variant">
                {editing
                  ? "Perubahan hanya tersedia selama pengumuman masih draf atau terjadwal."
                  : "Draf bisa diubah kapan saja sebelum dikirim. Pengumuman terkirim hanya bisa ditarik."}
              </p>
            </div>
            {editing && <Link href="/admin/pengumuman#pengumuman-baru" className="text-link !min-h-9 text-sm">Batal ubah</Link>}
          </div>
          <ActionForm action={saveAnnouncement} submit="Simpan">
            <Fields a={editing} opts={opts} />
          </ActionForm>
        </section>

        <section className="card flex min-w-0 flex-col gap-4 p-5 md:p-6" aria-label="Riwayat pengumuman">
          <SelectionProvider key={tab} action={deleteAnnouncements}>
            <SelectionToolbar title="Riwayat" ids={visible.map((a) => a.id)}
              note="Pengumuman yang dipilih dihapus permanen beserta salinannya di inbox member. Audit log tetap tersimpan. Tindakan ini tidak bisa dibatalkan." />

            <nav aria-label="Filter riwayat" className="flex flex-wrap gap-2">
              {TABS.map((t) => (
                <Link key={t.key} href={t.key ? `/admin/pengumuman?tab=${t.key}` : "/admin/pengumuman"}
                  aria-current={tab === t.key ? "page" : undefined}
                  className={`admin-chip !min-h-9 px-3 text-[13px] font-semibold ${tab === t.key ? "!border-primary !bg-primary !text-white" : ""}`}>
                  {t.label} <span className="ml-1 tabular-nums opacity-70">{counts[t.key]}</span>
                </Link>
              ))}
            </nav>

            {visible.length === 0 ? (
              <div className="flex flex-col items-start gap-2 rounded-xl border border-dashed border-outline-variant bg-surface-low px-5 py-8">
                <p className="font-semibold">{tab === "published" ? "Belum ada pengumuman terkirim." : tab === "withdrawn" ? "Belum ada pengumuman ditarik." : "Belum ada pengumuman."}</p>
                <p className="text-sm text-on-surface-variant">Tulis pengumuman pertama di panel sebelah kiri.</p>
                <a href="#pengumuman-baru" className="text-link !min-h-8 text-sm">Isi form pengumuman</a>
              </div>
            ) : (
              <ul className="flex flex-col gap-2">
                {visible.map((a) => {
                  const c = count.get(a.id);
                  const meta = STATUS[a.status] ?? { label: a.status, tone: "bg-stone-100 text-stone-600" };
                  const editable = a.status === "draft" || a.status === "scheduled";
                  return (
                    <SelectableRow key={a.id} id={a.id} title={a.title}>
                      <div className="flex flex-col gap-2">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <b className={`min-w-0 font-semibold ${a.status === "withdrawn" ? "line-through" : ""}`}>{a.title}</b>
                          <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${meta.tone}`}>{meta.label}</span>
                        </div>
                        <p className="text-[13px] text-on-surface-variant">{targetLabel(a.target, opts)}</p>
                        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] font-medium text-on-surface-variant">
                          <span>{a.publish_at ? fmtWib(a.publish_at) : `Dibuat ${fmtWib(a.created_at)}`}</span>
                          {c && <><span aria-hidden="true">·</span><span>Dibaca {c.read}/{c.sent}</span></>}
                        </p>
                        <div className="flex flex-wrap items-center gap-4">
                          {editable && (
                            <Link href={`/admin/pengumuman?edit=${a.id}#pengumuman-baru`} className="text-link !min-h-9 text-sm">Ubah</Link>
                          )}
                          {editable && (
                            <form action={publishNow}><input type="hidden" name="id" value={a.id} />
                              <button className="text-link !min-h-9 text-sm">Kirim sekarang</button></form>
                          )}
                          {a.status !== "withdrawn" && (
                            <form action={withdrawAnnouncement}><input type="hidden" name="id" value={a.id} />
                              <button className="text-link !min-h-9 text-sm text-error">{a.status === "published" ? "Tarik" : "Batalkan"}</button></form>
                          )}
                        </div>
                      </div>
                    </SelectableRow>
                  );
                })}
              </ul>
            )}
          </SelectionProvider>
        </section>
      </div>
    </div>
  );
}
