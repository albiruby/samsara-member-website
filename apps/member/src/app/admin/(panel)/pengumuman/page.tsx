import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { TargetFields } from "@/components/target-fields";
import { fmtWib, toWibInput } from "@/lib/dates";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { targetLabel, targetOptions, type Target, type TargetOptions } from "@/lib/target";
import { deleteAnnouncement, publishNow, saveAnnouncement, withdrawAnnouncement } from "./actions";

export const metadata: Metadata = { title: "Pengumuman · Admin Samsara", robots: { index: false } };
export const instant = false;

type Ann = { id: string; title: string; body: string; image_path: string | null; target: Target; publish_at: string | null; send_push: boolean; status: string; created_at: string };

const STATUS: Record<string, string> = { draft: "Draf", scheduled: "Terjadwal", published: "Terkirim", withdrawn: "Ditarik" };

function Fields({ a, opts }: { a?: Ann; opts: TargetOptions }) {
  return (
    <>
      <input type="hidden" name="id" value={a?.id ?? ""} />
      <label className="field"><span className="label">Judul</span>
        <input name="title" className="field-input" maxLength={100} defaultValue={a?.title} /></label>
      <label className="field"><span className="label">Isi</span>
        <textarea name="body" rows={5} maxLength={2000} className="field-input !h-auto py-3" defaultValue={a?.body} /></label>
      <div className="flex flex-col gap-2">
        <label className="field"><span className="label">Gambar <span className="normal-case tracking-normal">(opsional, maks 2 MB)</span></span>
          <input name="image" type="file" accept="image/jpeg,image/png,image/webp" className="field-input py-2" /></label>
        {a?.image_path && (
          <label className="flex items-center gap-3 text-sm"><input type="checkbox" name="remove_image" className="size-5" /> Hapus gambar yang sekarang</label>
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

export default async function PengumumanPage() {
  await requireStaff(["superadmin"]);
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

  return (
    <div className="flex flex-col gap-12">
      <header className="flex flex-col gap-2">
        <h1 className="page-title">Pengumuman</h1>
        <p className="lead max-w-2xl">Masuk ke inbox aplikasi member. Pengumuman yang ditarik hilang dari inbox, termasuk yang belum dibaca.</p>
      </header>

      <section className="card flex max-w-3xl flex-col gap-4 p-5 md:p-6" aria-labelledby="baru">
        <h2 id="baru" className="section-title">Pengumuman baru</h2>
        <ActionForm action={saveAnnouncement} submit="Simpan"><Fields opts={opts} /></ActionForm>
      </section>

      <section className="card flex flex-col gap-4 p-5 md:p-6" aria-labelledby="daftar">
        <h2 id="daftar" className="section-title">Riwayat</h2>
        {list.length === 0 && <p className="text-on-surface-variant">Belum ada pengumuman.</p>}
        <ul className="lined">
          {list.map((a) => {
            const c = count.get(a.id);
            const editable = a.status === "draft" || a.status === "scheduled";
            return (
              <li key={a.id} className="flex flex-col gap-2 py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <b className={`font-semibold ${a.status === "withdrawn" ? "line-through" : ""}`}>{a.title}</b>
                  <span className="label">
                    {STATUS[a.status]}
                    {a.publish_at ? ` · ${fmtWib(a.publish_at)}` : ""}
                    {c ? ` · dibaca ${c.read}/${c.sent}` : ""}
                  </span>
                </div>
                <p className="text-sm text-on-surface-variant">{targetLabel(a.target, opts)}</p>
                <div className="flex flex-wrap gap-5">
                  {editable && (
                    <form action={publishNow}><input type="hidden" name="id" value={a.id} />
                      <button className="text-link !min-h-10 text-sm">Kirim sekarang</button></form>
                  )}
                  {a.status !== "withdrawn" && (
                    <form action={withdrawAnnouncement}><input type="hidden" name="id" value={a.id} />
                      <button className="text-link !min-h-10 text-sm text-error">{a.status === "published" ? "Tarik" : "Batalkan"}</button></form>
                  )}
                  <ActionForm action={deleteAnnouncement} submit="Hapus" pendingLabel="Menghapus..." variant="outline"
                    confirm={`Hapus pengumuman "${a.title}" permanen? Salinan di inbox member ikut dihapus.`}
                    className="flex flex-col gap-2">
                    <input type="hidden" name="id" value={a.id} />
                  </ActionForm>
                </div>
                {editable && (
                  <details>
                    <summary className="label cursor-pointer">Ubah</summary>
                    <div className="mt-4 max-w-3xl"><ActionForm action={saveAnnouncement} submit="Simpan perubahan"><Fields a={a} opts={opts} /></ActionForm></div>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
