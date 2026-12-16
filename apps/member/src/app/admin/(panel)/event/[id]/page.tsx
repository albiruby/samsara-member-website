import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { CopyButton } from "@/components/copy-button";
import { fmtWib } from "@/lib/dates";
import { EVENT_SELECT, EVENT_STATUS_LABEL, eventQuestions, fmtEventTime, placeLabel, rsvpStats, type EventRow } from "@/lib/events";
import { qrDataUrl, siteOrigin } from "@/lib/links";
import { formatPhone } from "@/lib/phone";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { targetLabel, targetOptions, type Target } from "@/lib/target";
import { mediaUrl } from "@/lib/upload";
import { cancelEvent, deleteEvent, publishEvent, saveEvent, setQuota } from "../actions";
import { EventFields } from "../event-fields";

export const metadata: Metadata = { title: "Detail event · Admin Samsara", robots: { index: false } };
export const instant = false;

type Rsvp = { member_id: string; response: string; guests: number; responded_at: string; waitlisted_at: string | null; members: { name: string; phone: string } };
type Att = { member_id: string; kind: string; guests_arrived: number; checked_in_at: string; members: { name: string; phone: string } };

const RESP: Record<string, string> = { going: "Hadir", waitlisted: "Daftar tunggu", not_going: "Tidak hadir" };

const hasStarted = (iso: string) => Date.parse(iso) <= Date.now();

export default async function EventDetailPage({ params }: PageProps<"/admin/event/[id]">) {
  await requireStaff(["superadmin"]);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = adminClient();
  const { data } = await db.from("events").select(EVENT_SELECT).eq("id", id).maybeSingle();
  const e = data as unknown as EventRow | null;
  if (!e) notFound();

  const questions = await eventQuestions(e.id);
  const [opts, stats, { count: invited }, { data: rsvpRows }, { data: attRows }, { data: answers }] = await Promise.all([
    targetOptions(), rsvpStats(e.id),
    db.from("event_invitations").select("member_id", { count: "exact", head: true }).eq("event_id", e.id),
    db.from("event_rsvps").select("member_id, response, guests, responded_at, waitlisted_at, event_invitations(members(name, phone))").eq("event_id", e.id),
    db.from("event_attendance").select("member_id, kind, guests_arrived, checked_in_at, members(name, phone)").eq("event_id", e.id).order("checked_in_at"),
    db.from("event_answers").select("question_id, rating, answer_text").in("question_id", questions.map((q) => q.id)),
  ]);
  // RSVP tidak punya relasi langsung ke members; namanya lewat undangan.
  const rsvps = ((rsvpRows ?? []) as unknown as (Rsvp & { event_invitations: { members: Rsvp["members"] } })[])
    .map((r) => ({ ...r, members: r.event_invitations.members }));
  const attendance = (attRows ?? []) as unknown as Att[];
  const waitlist = rsvps.filter((r) => r.response === "waitlisted").sort((a, b) => (a.waitlisted_at ?? "").localeCompare(b.waitlisted_at ?? ""));
  const going = rsvps.filter((r) => r.response === "going").sort((a, b) => a.members.name.localeCompare(b.members.name));
  const arrived = attendance.reduce((n, a) => n + 1 + a.guests_arrived, 0);
  const shareLink = e.share_slug ? `${await siteOrigin()}/e/${e.share_slug}` : null;
  const image = mediaUrl(e.image_path);
  const shareQr = shareLink ? await qrDataUrl(shareLink) : null;

  return (
    <div className="flex flex-col gap-12">
      <div className="flex flex-col gap-4">
        <Link href="/admin/event" className="text-link self-start !min-h-0">← Event</Link>
        <header className="flex flex-col gap-2">
          <p className="label label-accent">{EVENT_STATUS_LABEL[e.status]} · {placeLabel(e.outlets)}</p>
          <h1 className="page-title">{e.title}</h1>
          <p className="lead">{fmtEventTime(e.starts_at, e.ends_at)}</p>
        </header>
        <dl className="card grid gap-x-8 gap-y-2 p-5 text-[15px] md:grid-cols-4">
          {[
            ["Kursi", `${stats.seatsUsed}/${e.seat_quota}`],
            ["Diundang", e.status === "draft" ? "-" : String(invited ?? 0)],
            ["Daftar tunggu", String(stats.waitlisted)],
            ["Sudah datang", `${arrived} orang`],
            ["Batas RSVP", fmtWib(e.rsvp_deadline)],
            ["Tamu/member", String(e.guests_allowed)],
            ["Penerima", targetLabel(e.target as Target, opts)],
          ].map(([k, v]) => <div key={k}><dt className="label">{k}</dt><dd>{v}</dd></div>)}
        </dl>
      </div>

      {e.status === "draft" && (
        <>
          <section className="flex flex-col gap-3 border border-outline-variant bg-white p-6" aria-labelledby="pub">
            <h2 id="pub" className="section-title">Publikasikan</h2>
            <p className="text-[15px] text-on-surface-variant">Daftar penerima dibekukan saat ini dan undangan masuk inbox mereka. Setelah itu yang bisa diubah hanya kuota kursi.</p>
            <ActionForm action={publishEvent} submit="Publikasikan sekarang" pendingLabel="Mempublikasikan..." confirm="Publikasikan event dan kirim undangan?">
              <input type="hidden" name="id" value={e.id} />
            </ActionForm>
          </section>
          <section className="card flex max-w-3xl flex-col gap-4 p-5 md:p-6" aria-labelledby="ubah">
            <h2 id="ubah" className="section-title">Ubah draf</h2>
            {/* eslint-disable-next-line @next/next/no-img-element -- gambar dari storage */}
            {image && <img src={image} alt="" className="max-h-48 w-auto self-start" />}
            <ActionForm action={saveEvent} submit="Simpan draf"><EventFields e={e} questions={questions} opts={opts} /></ActionForm>
          </section>
        </>
      )}

      {e.status === "published" && shareLink && (
        <section className="grid gap-6 border border-outline-variant bg-white p-6 md:grid-cols-[auto_1fr] md:items-center" aria-labelledby="share">
          {/* eslint-disable-next-line @next/next/no-img-element -- QR dibuat di server */}
          <img src={shareQr ?? ""} alt="QR link event" width={160} height={160} className="size-40 border border-outline-variant p-1" />
          <div className="flex flex-col gap-3">
            <h2 id="share" className="section-title">Link undangan</h2>
            <p className="text-[15px] text-on-surface-variant">Member yang membuka link ini (setelah login) ikut diundang, walau tidak masuk target awal. Bagikan hanya ke member.</p>
            <input readOnly value={shareLink} aria-label="Link event" className="field-input font-mono text-[13px]" />
            <CopyButton text={shareLink} label="Salin link" />
          </div>
        </section>
      )}

      {e.status === "published" && (
        <section className="card grid gap-8 p-5 md:grid-cols-2 md:p-6">
          <div className="flex flex-col gap-3">
            <h2 className="section-title">Kuota kursi</h2>
            <ActionForm action={setQuota} submit="Simpan kuota">
              <input type="hidden" name="id" value={e.id} />
              <input name="seat_quota" type="number" min={1} max={5000} defaultValue={e.seat_quota} className="field-input max-w-40" aria-label="Kuota kursi" />
            </ActionForm>
          </div>
          <div className="flex flex-col gap-3">
            <h2 className="section-title">Batalkan event</h2>
            <p className="text-[15px] text-on-surface-variant">Member yang sudah RSVP hadir atau di daftar tunggu dikabari di inbox.</p>
            <ActionForm action={cancelEvent} submit="Batalkan event" variant="outline" confirm={`Batalkan ${e.title}?`}>
              <input type="hidden" name="id" value={e.id} />
            </ActionForm>
          </div>
        </section>
      )}

      {e.status === "draft" && (
        <ActionForm action={cancelEvent} submit="Hapus draf (batalkan)" variant="outline" confirm="Batalkan draf ini?">
          <input type="hidden" name="id" value={e.id} />
        </ActionForm>
      )}

      {(e.status === "draft" || e.status === "cancelled") && (
        <section className="card flex max-w-3xl flex-col gap-3 p-5 md:p-6" aria-labelledby="hapus-event">
          <h2 id="hapus-event" className="section-title text-error">Hapus event permanen</h2>
          <p className="text-[15px] text-on-surface-variant">
            Hanya event draf atau batal yang belum punya riwayat kehadiran yang bisa dihapus permanen.
            Event yang sudah berjalan cukup dibatalkan supaya riwayat member tetap utuh.
          </p>
          <ActionForm action={deleteEvent} submit="Hapus permanen" pendingLabel="Menghapus..." variant="outline"
            confirm={`Hapus ${e.title} permanen? Tindakan ini tidak bisa dibatalkan.`}>
            <input type="hidden" name="id" value={e.id} />
            <label className="field"><span className="label">Ketik HAPUS untuk konfirmasi</span>
              <input name="confirm" className="field-input" autoComplete="off" maxLength={10} /></label>
          </ActionForm>
        </section>
      )}

      {e.status !== "draft" && (
        <section className="card grid gap-10 p-5 md:p-6 lg:grid-cols-2">
          <div className="flex flex-col gap-2">
            <h2 className="section-title">RSVP hadir ({going.length})</h2>
            <ul className="lined text-[15px]">
              {going.map((r) => {
                const att = attendance.find((a) => a.member_id === r.member_id);
                return (
                  <li key={r.member_id} className="flex justify-between gap-4 py-2">
                    <span>{r.members.name} <span className="text-on-surface-variant">{formatPhone(r.members.phone)}</span>{r.guests ? ` +${r.guests}` : ""}</span>
                    <span className={`label ${att ? "text-[#2f5a34]" : ""}`}>{att ? "Datang" : RESP[r.response]}</span>
                  </li>
                );
              })}
            </ul>
            {waitlist.length > 0 && (
              <>
                <h3 className="label label-accent mt-4">Daftar tunggu (urut)</h3>
                <ol className="lined text-[15px]">
                  {waitlist.map((r, i) => (
                    <li key={r.member_id} className="py-2">{i + 1}. {r.members.name}{r.guests ? ` +${r.guests}` : ""}</li>
                  ))}
                </ol>
              </>
            )}
            <p className="mt-2 text-sm text-on-surface-variant">Tidak hadir: {stats.notGoing} · belum merespons: {Math.max(0, (invited ?? 0) - rsvps.length)} · RSVP tidak datang: {!hasStarted(e.starts_at) ? "-" : going.filter((r) => !attendance.some((a) => a.member_id === r.member_id)).length}</p>
          </div>
          <div className="flex flex-col gap-2">
            <h2 className="section-title">Check-in ({attendance.length})</h2>
            <ul className="lined text-[15px]">
              {attendance.map((a) => (
                <li key={a.member_id} className="flex justify-between gap-4 py-2">
                  <span>{a.members.name}{a.guests_arrived ? ` +${a.guests_arrived}` : ""}</span>
                  <span className="label">{a.kind === "walk_in" ? "Walk-in · " : ""}{fmtWib(a.checked_in_at)}</span>
                </li>
              ))}
            </ul>
            {questions.length > 0 && (
              <>
                <h2 className="section-title mt-6">Jawaban setelah acara</h2>
                {questions.map((q) => {
                  const mine = (answers ?? []).filter((a) => a.question_id === q.id);
                  const ratings = mine.map((a) => a.rating).filter((r): r is number => r !== null);
                  return (
                    <div key={q.id} className="flex flex-col gap-1 border-t border-outline-variant py-3">
                      <p className="font-semibold">{q.label}</p>
                      {q.type === "rating" && <p className="text-sm">{ratings.length ? `Rata-rata ${(ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1)} dari ${ratings.length} jawaban` : "Belum ada jawaban"}</p>}
                      {q.type === "choice" && <p className="text-sm">{(q.options ?? []).map((o) => `${o}: ${mine.filter((a) => a.answer_text === o).length}`).join(" · ")}</p>}
                      {q.type === "text" && (
                        <ul className="text-sm text-on-surface-variant">{mine.slice(0, 20).map((a, i) => <li key={i}>“{a.answer_text}”</li>)}</ul>
                      )}
                    </div>
                  );
                })}
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
