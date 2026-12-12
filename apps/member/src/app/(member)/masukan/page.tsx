import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { fmtWib } from "@/lib/dates";
import { TOPIC_LABEL } from "@/lib/feedback";
import { requireMember } from "@/lib/member";
import { adminClient } from "@/lib/supabase/admin";
import { sendFeedback } from "./actions";

export const metadata: Metadata = { title: "Masukan · Samsara Membership" };
export const instant = false;

const STATUS: Record<string, string> = { new: "Terkirim", in_progress: "Sedang ditangani", resolved: "Selesai" };

export default async function MasukanPage() {
  const m = await requireMember();
  const db = adminClient();
  const [{ data: outlets }, { data: mine }] = await Promise.all([
    db.from("outlets").select("id, name, city").eq("status", "active").order("name"),
    db.from("feedback").select("id, topic, body, status, reply, replied_at, created_at").eq("member_id", m.id).order("created_at", { ascending: false }).limit(20),
  ]);

  return (
    <div className="wrap flex max-w-[760px] flex-col gap-6 pb-12 pt-6 md:pt-12">
      <header className="flex flex-col gap-2">
        <p className="label label-accent">Dibaca langsung oleh tim Samsara</p>
        <h1 className="page-title">Kirim masukan</h1>
      </header>
      <div className="m-card"><ActionForm action={sendFeedback} submit="Kirim masukan" pendingLabel="Mengirim...">
        <div className="grid gap-4 md:grid-cols-2">
          <label className="field"><span className="label">Topik</span>
            <select name="topic" className="field-input" defaultValue="general">
              {Object.entries(TOPIC_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select></label>
          <label className="field"><span className="label">Outlet <span className="normal-case tracking-normal">(opsional)</span></span>
            <select name="outlet" className="field-input" defaultValue="">
              <option value="">-</option>
              {(outlets ?? []).map((o) => <option key={o.id} value={o.id}>{o.city ? `${o.name} ${o.city}` : o.name}</option>)}
            </select></label>
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="label mb-2">Nilai <span className="normal-case tracking-normal">(opsional)</span></legend>
          <div className="flex gap-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className="grid size-12 cursor-pointer place-items-center border border-outline-variant bg-white has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-white">
                <input type="radio" name="rating" value={n} className="sr-only" />{n}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="field"><span className="label">Masukan</span>
          <textarea name="body" rows={5} maxLength={2000} className="field-input !h-auto py-3" /></label>
        <label className="field"><span className="label">Foto <span className="normal-case tracking-normal">(opsional, maks. 4 MB)</span></span>
          <input name="photo" type="file" accept="image/jpeg,image/png,image/webp" className="field-input py-2" /></label>
      </ActionForm></div>

      {(mine ?? []).length > 0 && (
        <section className="m-card flex flex-col gap-2" aria-labelledby="riwayat">
          <h2 id="riwayat" className="section-title">Masukan kamu</h2>
          <ul className="lined">
            {(mine ?? []).map((f) => (
              <li key={f.id} className="flex flex-col gap-2 py-4">
                <span className="label">{TOPIC_LABEL[f.topic]} · {fmtWib(f.created_at)} · {STATUS[f.status]}</span>
                <p className="whitespace-pre-line">{f.body}</p>
                {f.reply && <p className="border-l-2 border-terracotta pl-3 text-[15px]"><b className="label block">Balasan tim</b>{f.reply}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
