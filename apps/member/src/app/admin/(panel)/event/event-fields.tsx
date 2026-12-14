import { TargetFields } from "@/components/target-fields";
import { toWibInput } from "@/lib/dates";
import { MAX_QUESTIONS, type EventRow, type Question } from "@/lib/events";
import type { Target, TargetOptions } from "@/lib/target";
import { mediaUrl } from "@/lib/upload";

const Q_TYPE = { rating: "Nilai 1–5", text: "Jawaban bebas", choice: "Pilihan" } as const;

// Isi form event (draf): info, waktu, kursi, penerima, dan pertanyaan setelah acara.
// `wide` dipakai halaman buat event: detail acara dan penerima berdampingan supaya
// lebar layar terpakai dan form tidak memanjang ke bawah.
export function EventFields({ e, questions = [], opts, wide = false }: { e?: EventRow; questions?: Question[]; opts: TargetOptions; wide?: boolean }) {
  const details = (
    <>
      <div className="grid gap-4 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <label className="field"><span className="label">Judul</span>
          <input name="title" className="field-input" maxLength={100} defaultValue={e?.title}
            placeholder="Mis. Ngopi bareng Samsara" /></label>
        <label className="field"><span className="label">Outlet</span>
          <select name="outlet" className="field-input" defaultValue={e?.outlet_id}>
            {opts.outlets.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select></label>
      </div>
      <label className="field"><span className="label">Deskripsi</span>
        <textarea name="description" rows={4} maxLength={3000} className="field-input !h-auto py-3" defaultValue={e?.description}
          placeholder="Ceritakan acaranya, siapa yang bisa datang, dan apa yang didapat member." /></label>
      <div className="grid gap-4 md:grid-cols-3">
        <label className="field"><span className="label">Mulai (WIB)</span>
          <input name="starts_at" type="datetime-local" className="field-input" defaultValue={toWibInput(e?.starts_at)} /></label>
        <label className="field"><span className="label">Selesai (WIB)</span>
          <input name="ends_at" type="datetime-local" className="field-input" defaultValue={toWibInput(e?.ends_at)} /></label>
        <label className="field"><span className="label">Batas RSVP (WIB)</span>
          <input name="rsvp_deadline" type="datetime-local" className="field-input" defaultValue={toWibInput(e?.rsvp_deadline)} /></label>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <label className="field"><span className="label">Kuota kursi <span className="normal-case tracking-normal">(termasuk tamu)</span></span>
          <input name="seat_quota" type="number" min={1} max={5000} className="field-input" defaultValue={e?.seat_quota ?? 40} /></label>
        <label className="field"><span className="label">Tamu per member</span>
          <input name="guests_allowed" type="number" min={0} max={5} className="field-input" defaultValue={e?.guests_allowed ?? 1} /></label>
        <label className="field"><span className="label">Daftar tunggu ditutup <span className="normal-case tracking-normal">(jam sebelum acara)</span></span>
          <input name="waitlist_cutoff_hours" type="number" min={0} max={168} className="field-input" defaultValue={e?.waitlist_cutoff_hours ?? 24} /></label>
      </div>
      <div className="flex flex-col gap-3">
        <label className="field"><span className="label">Banner <span className="normal-case tracking-normal">(opsional, maks. 2 MB)</span></span>
          <input name="image" type="file" accept="image/jpeg,image/png,image/webp" className="field-input py-2" /></label>
        {e?.image_path && (
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mediaUrl(e.image_path) ?? ""} alt="Banner event saat ini" className="h-16 w-24 rounded-lg object-cover" />
            <span className="text-sm text-on-surface-variant">Banner saat ini. Unggah gambar baru untuk menggantinya.</span>
          </div>
        )}
      </div>
    </>
  );

  const questionsField = (
    <fieldset className="flex flex-col gap-3">
      <legend className="label mb-1">Pertanyaan setelah acara <span className="normal-case tracking-normal">(opsional, untuk yang hadir)</span></legend>
      {Array.from({ length: MAX_QUESTIONS }, (_, i) => {
        const q = questions[i];
        return (
          <div key={i} className="grid gap-2 md:grid-cols-[160px_1fr_1fr]">
            <select name={`q_type_${i}`} className="field-input !min-h-11" defaultValue={q?.type ?? "rating"} aria-label={`Jenis pertanyaan ${i + 1}`}>
              {Object.entries(Q_TYPE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <input name={`q_label_${i}`} className="field-input !min-h-11" maxLength={200} defaultValue={q?.label}
              placeholder={i === 0 ? "Bagaimana acaranya?" : "Pertanyaan (kosongkan bila tidak dipakai)"} aria-label={`Pertanyaan ${i + 1}`} />
            <input name={`q_options_${i}`} className="field-input !min-h-11" defaultValue={q?.options?.join(", ")}
              placeholder="Pilihan, pisahkan koma (khusus jenis Pilihan)" aria-label={`Pilihan pertanyaan ${i + 1}`} />
          </div>
        );
      })}
    </fieldset>
  );

  return (
    <>
      <input type="hidden" name="id" value={e?.id ?? ""} />
      {wide ? (
        <>
          <div className="grid gap-6 2xl:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)] 2xl:items-start">
            <div className="flex min-w-0 flex-col gap-4">{details}</div>
            <div className="min-w-0">
              <TargetFields opts={opts} value={e?.target as Target | undefined} />
            </div>
          </div>
          {questionsField}
        </>
      ) : (
        <>
          {details}
          <TargetFields opts={opts} value={e?.target as Target | undefined} />
          {questionsField}
        </>
      )}
    </>
  );
}
