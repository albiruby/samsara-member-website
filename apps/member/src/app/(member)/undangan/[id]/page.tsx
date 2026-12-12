import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { fmtWib } from "@/lib/dates";
import { EVENT_SELECT, eventQuestions, fmtEventTime, placeLabel, rsvpStats, type EventRow } from "@/lib/events";
import { requireMember } from "@/lib/member";
import { adminClient } from "@/lib/supabase/admin";
import { mediaUrl } from "@/lib/upload";
import { answer, rsvp } from "../actions";

export const metadata: Metadata = { title: "Undangan · Samsara Membership" };
export const instant = false;

export default async function UndanganDetailPage({ params }: PageProps<"/undangan/[id]">) {
  const m = await requireMember();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = adminClient();
  const [{ data: inv }, { data }] = await Promise.all([
    db.from("event_invitations").select("event_id").eq("event_id", id).eq("member_id", m.id).maybeSingle(),
    db.from("events").select(EVENT_SELECT).eq("id", id).maybeSingle(),
  ]);
  const e = data as unknown as EventRow | null;
  if (!inv || !e || e.status === "draft") notFound();

  const [{ data: mine }, stats, { data: att }, questions, { data: answered }, { data: queue }] = await Promise.all([
    db.from("event_rsvps").select("response, guests, waitlisted_at").eq("event_id", id).eq("member_id", m.id).maybeSingle(),
    rsvpStats(id),
    db.from("event_attendance").select("checked_in_at, guests_arrived").eq("event_id", id).eq("member_id", m.id).maybeSingle(),
    eventQuestions(id),
    db.from("event_answers").select("question_id").eq("member_id", m.id),
    db.from("event_rsvps").select("member_id, waitlisted_at").eq("event_id", id).eq("response", "waitlisted").order("waitlisted_at"),
  ]);
  const now = new Date().toISOString();
  const open = e.status === "published" && e.rsvp_deadline > now;
  const seatsLeft = Math.max(0, e.seat_quota - stats.seatsUsed);
  const position = mine?.response === "waitlisted" ? (queue ?? []).findIndex((q) => q.member_id === m.id) + 1 : 0;
  const answeredIds = new Set((answered ?? []).map((a) => a.question_id));
  const pending = att ? questions.filter((q) => !answeredIds.has(q.id)) : [];
  const image = mediaUrl(e.image_path);

  return (
    <div className="wrap flex max-w-[860px] flex-col gap-10 pb-12 pt-6 md:pt-12">
      <Link href="/undangan" className="text-link self-start !min-h-0">← Undangan</Link>
      {/* eslint-disable-next-line @next/next/no-img-element -- gambar dari storage */}
      {image && <img src={image} alt="" className="aspect-[16/9] w-full object-cover" />}
      <header className="flex flex-col gap-3">
        <p className="label label-accent">{e.status === "cancelled" ? "Dibatalkan" : placeLabel(e.outlets)}</p>
        <h1 className={`page-title ${e.status === "cancelled" ? "line-through" : ""}`}>{e.title}</h1>
        <p className="lead">{fmtEventTime(e.starts_at, e.ends_at)}</p>
      </header>
      <p className="whitespace-pre-line text-[17px] leading-relaxed">{e.description}</p>

      {e.status === "cancelled" && <p role="status" className="alert">Mohon maaf, acara ini dibatalkan.</p>}

      {att && (
        <p role="status" className="border-l-2 border-[#2f5a34] bg-white px-4 py-3 font-semibold">
          Kamu sudah check-in {fmtWib(att.checked_in_at)}{att.guests_arrived ? ` bersama ${att.guests_arrived} tamu` : ""}. Terima kasih sudah datang.
        </p>
      )}

      {!att && e.status === "published" && (
        <section className="flex flex-col gap-4 border border-outline-variant bg-white p-6" aria-labelledby="rsvp">
          <h2 id="rsvp" className="section-title">Konfirmasi kehadiran</h2>
          <p className="text-[15px] text-on-surface-variant">
            {mine?.response === "going" ? `Kamu tercatat hadir${mine.guests ? ` bersama ${mine.guests} tamu` : ""}. Saat datang, tunjukkan QR member di beranda.`
              : mine?.response === "waitlisted" ? `Kamu di daftar tunggu nomor ${position}. Kalau ada kursi, kamu otomatis naik dan dikabari di inbox.`
              : mine?.response === "not_going" ? "Kamu memilih tidak hadir."
              : `Sisa ${seatsLeft} kursi.`}
            {open ? ` Jawaban bisa diubah sampai ${fmtWib(e.rsvp_deadline)} WIB.` : " Batas konfirmasi sudah lewat."}
          </p>
          {open && (
            <div className="grid gap-4 md:grid-cols-2">
              <ActionForm action={rsvp} submit={mine?.response === "going" ? "Simpan perubahan" : "Saya hadir"}>
                <input type="hidden" name="event" value={e.id} />
                <input type="hidden" name="going" value="1" />
                {e.guests_allowed > 0 && (
                  <label className="field"><span className="label">Bawa tamu</span>
                    <select name="guests" className="field-input" defaultValue={mine?.guests ?? 0}>
                      {Array.from({ length: e.guests_allowed + 1 }, (_, i) => <option key={i} value={i}>{i === 0 ? "Tidak" : `${i} orang`}</option>)}
                    </select></label>
                )}
              </ActionForm>
              {mine?.response !== "not_going" && (
                <ActionForm action={rsvp} submit="Tidak bisa hadir" variant="outline">
                  <input type="hidden" name="event" value={e.id} />
                  <input type="hidden" name="going" value="0" />
                </ActionForm>
              )}
            </div>
          )}
          {mine?.response === "going" && <Link href="/beranda#kartu" className="btn btn-dark md:!w-auto md:self-start md:px-8">Tampilkan QR member</Link>}
        </section>
      )}

      {pending.length > 0 && (
        <section className="flex flex-col gap-4" aria-labelledby="tanya">
          <h2 id="tanya" className="section-title">Bagaimana acaranya?</h2>
          <ActionForm action={answer} submit="Kirim jawaban">
            <input type="hidden" name="event" value={e.id} />
            {pending.map((q) => (
              <fieldset key={q.id} className="flex flex-col gap-2">
                <legend className="mb-2 font-semibold">{q.label}</legend>
                {q.type === "rating" && (
                  <div className="flex gap-2">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <label key={n} className="grid size-12 cursor-pointer place-items-center border border-outline-variant bg-white has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-white">
                        <input type="radio" name={`q_${q.id}`} value={n} className="sr-only" />{n}
                      </label>
                    ))}
                  </div>
                )}
                {q.type === "choice" && (q.options ?? []).map((o) => (
                  <label key={o} className="flex items-center gap-3 text-[15px]"><input type="radio" name={`q_${q.id}`} value={o} className="size-5 accent-[var(--primary)]" />{o}</label>
                ))}
                {q.type === "text" && <textarea name={`q_${q.id}`} rows={3} maxLength={1000} className="field-input !h-auto py-3" aria-label={q.label} />}
              </fieldset>
            ))}
          </ActionForm>
        </section>
      )}
    </div>
  );
}
