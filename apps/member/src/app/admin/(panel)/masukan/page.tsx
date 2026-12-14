import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { ExportLink } from "@/components/export-link";
import { SelectableRow, SelectionProvider, SelectionToolbar } from "@/components/selection";
import { fmtWib } from "@/lib/dates";
import { FEEDBACK_STATUS, TOPIC_LABEL } from "@/lib/feedback";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { deleteFeedbacks, replyFeedback } from "./actions";

export const metadata: Metadata = { title: "Masukan · Admin Samsara", robots: { index: false } };
export const instant = false;

type Row = {
  id: string; topic: string; rating: number | null; body: string; photo_path: string | null; status: string;
  reply: string | null; replied_at: string | null; created_at: string;
  members: { id: string; name: string }; outlets: { name: string; city: string | null } | null;
};

export default async function AdminMasukanPage({ searchParams }: PageProps<"/admin/masukan">) {
  await requireStaff(["superadmin"]);
  const sp = await searchParams;
  const filter = typeof sp.status === "string" && sp.status in FEEDBACK_STATUS ? sp.status : "open";
  const db = adminClient();
  const topic = typeof sp.topik === "string" && sp.topik in TOPIC_LABEL ? sp.topik : "";
  const outletId = typeof sp.outlet === "string" && /^[0-9a-f-]{36}$/.test(sp.outlet) ? sp.outlet : "";
  const rating = typeof sp.nilai === "string" && /^[1-5]$/.test(sp.nilai) ? Number(sp.nilai) : 0;
  const { data: outletList } = await db.from("outlets").select("id, name").neq("status", "inactive").order("name");
  let q = db.from("feedback").select("id, topic, rating, body, photo_path, status, reply, replied_at, created_at, members(id, name), outlets(name, city)")
    .order("created_at", { ascending: false }).limit(100);
  q = filter === "open" ? q.neq("status", "resolved") : q.eq("status", filter);
  if (topic) q = q.eq("topic", topic as never);
  if (outletId) q = q.eq("outlet_id", outletId);
  if (rating) q = q.eq("rating", rating);
  const keep = new URLSearchParams({ ...(topic && { topik: topic }), ...(outletId && { outlet: outletId }), ...(rating && { nilai: String(rating) }) }).toString();
  const { data } = await q;
  const rows = (data ?? []) as unknown as Row[];
  const photos = new Map<string, string>();
  for (const r of rows) {
    if (!r.photo_path) continue;
    const { data: s } = await db.storage.from("feedback-photos").createSignedUrl(r.photo_path, 3600);
    if (s?.signedUrl) photos.set(r.id, s.signedUrl);
  }

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="page-title">Masukan member</h1>
        <p className="lead max-w-2xl">Balasan masuk ke inbox member. Data pribadi di masukan hanya untuk menindaklanjuti.</p>
      </header>
      <nav aria-label="Filter" className="flex flex-wrap gap-2">
        {[["open", "Belum selesai"], ["new", "Baru"], ["in_progress", "Ditangani"], ["resolved", "Selesai"]].map(([v, l]) => (
          <Link key={v} href={`/admin/masukan?status=${v}${keep ? `&${keep}` : ""}`} aria-current={filter === v ? "page" : undefined}
            className="label border border-outline-variant px-4 py-2.5 aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-white">{l}</Link>
        ))}
      </nav>
      <form method="get" action="/admin/masukan" className="card flex flex-wrap items-end gap-3 p-4" aria-label="Saring masukan">
        <input type="hidden" name="status" value={filter} />
        <label className="field min-w-[11rem]"><span className="label">Topik</span>
          <select name="topik" defaultValue={topic} className="field-input"><option value="">Semua topik</option>
            {Object.entries(TOPIC_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="field min-w-[11rem]"><span className="label">Outlet</span>
          <select name="outlet" defaultValue={outletId} className="field-input"><option value="">Semua outlet</option>
            {(outletList ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
        <label className="field min-w-[9rem]"><span className="label">Nilai</span>
          <select name="nilai" defaultValue={rating ? String(rating) : ""} className="field-input"><option value="">Semua nilai</option>
            {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} dari 5</option>)}</select></label>
        <button className="btn btn-outline !w-auto px-6">Terapkan</button>
        {keep && <Link href={`/admin/masukan?status=${filter}`} className="text-link self-center">Hapus filter</Link>}
        <span className="ml-auto self-center"><ExportLink name="masukan" label="Unduh semua (CSV)" /></span>
      </form>
      <SelectionProvider key={`${filter}:${topic}:${outletId}:${rating}`} action={deleteFeedbacks}>
        <SelectionToolbar title="Daftar masukan" ids={rows.map((f) => f.id)}
          note="Masukan yang dipilih dihapus permanen beserta foto dan balasannya di inbox member. Tindakan ini tidak bisa dibatalkan." />
        {rows.length === 0 && <p className="text-on-surface-variant">Tidak ada masukan di sini.</p>}
        <ul className="card px-5">
          {rows.map((f) => (
            <SelectableRow key={f.id} id={f.id} title={`masukan ${f.members.name}`} variant="flush">
              <div className="grid gap-4 lg:grid-cols-2 lg:gap-10">
            <div className="flex flex-col gap-2">
              <p className="label">{TOPIC_LABEL[f.topic]}{f.outlets ? ` · ${f.outlets.name}` : ""} · {fmtWib(f.created_at)}{f.rating ? ` · nilai ${f.rating}/5` : ""}</p>
              <Link href={`/admin/member/${f.members.id}`} className="font-semibold underline-offset-2 hover:underline">{f.members.name}</Link>
              <p className="whitespace-pre-line">{f.body}</p>
              {/* eslint-disable-next-line @next/next/no-img-element -- signed URL storage */}
              {photos.get(f.id) && <a href={photos.get(f.id)} target="_blank" rel="noreferrer"><img src={photos.get(f.id)} alt="Foto dari member" className="max-h-48 w-auto" /></a>}
            </div>
            <div className="flex flex-col gap-5">
              <ActionForm action={replyFeedback} submit="Simpan">
                <input type="hidden" name="id" value={f.id} />
                <label className="field"><span className="label">Balasan {f.replied_at ? `(terakhir ${fmtWib(f.replied_at)})` : ""}</span>
                  <textarea name="reply" rows={3} maxLength={2000} className="field-input !h-auto py-3" defaultValue={f.reply ?? ""} /></label>
                <label className="field"><span className="label">Status</span>
                  <select name="status" className="field-input" defaultValue={f.status === "new" ? "resolved" : f.status}>
                    {Object.entries(FEEDBACK_STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select></label>
              </ActionForm>
            </div>
            </div>
            </SelectableRow>
          ))}
        </ul>
      </SelectionProvider>
    </div>
  );
}
