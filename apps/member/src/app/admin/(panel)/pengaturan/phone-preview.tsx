// Mockup iPhone untuk pratinjau pesan undangan. Murni tampilan: nama dan link di sini hanya contoh.
const SAMPLE = { name: "Jan Albireo", link: "samsara.id/inv/8x9k" };

// QR hiasan (bukan kode sungguhan), tiap angka = satu baris sel 9 kolom.
const QR = [0b111010111, 0b101001101, 0b111011001, 0b000101010, 0b110110111, 0b001001000, 0b111010101, 0b101100110, 0b111001011];

function renderInvite(text: string) {
  const parts = text.split(/(\{nama\}|\{link\})/g);
  return parts.map((p, i) => p === "{nama}" ? SAMPLE.name : p === "{link}"
    ? <span key={i} className="break-all text-[#0a63c9] underline">{SAMPLE.link}</span> : p);
}

function Signal() {
  return (
    <span className="flex items-center gap-1.5" aria-hidden="true">
      <svg width="17" height="11" viewBox="0 0 17 11" fill="currentColor"><rect x="0" y="7" width="3" height="4" rx="1" /><rect x="4.5" y="5" width="3" height="6" rx="1" /><rect x="9" y="2.5" width="3" height="8.5" rx="1" /><rect x="13.5" y="0" width="3" height="11" rx="1" /></svg>
      <svg width="16" height="11" viewBox="0 0 16 11" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M1.5 4a9 9 0 0 1 13 0" /><path d="M4 6.6a5.4 5.4 0 0 1 8 0" /><circle cx="8" cy="9.2" r="1.1" fill="currentColor" stroke="none" /></svg>
      <svg width="25" height="12" viewBox="0 0 25 12" fill="none"><rect x="0.5" y="0.5" width="21" height="11" rx="3.5" stroke="currentColor" opacity=".4" /><rect x="2" y="2" width="18" height="8" rx="2.2" fill="currentColor" /><rect x="22.6" y="4" width="1.8" height="4" rx=".9" fill="currentColor" opacity=".45" /></svg>
    </span>
  );
}

export function PhonePreview({ welcome, invite }: { welcome: string; invite: string }) {
  return (
    <aside className="card overflow-hidden" aria-label="Pratinjau pesan">
      <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-3">
        <h2 className="section-title">Pratinjau pesan</h2>
        <span className="rounded-lg bg-black/5 px-3 py-1.5 text-[13px] font-medium">Contoh di chat</span>
      </div>
      <div className="flex justify-center px-5 pb-6 pt-3">
        {/* Bingkai iPhone */}
        <div className="relative w-full max-w-[290px] rounded-[46px] bg-[#1b1b1d] p-[9px] shadow-[0_18px_40px_-12px_rgba(0,0,0,.45),inset_0_0_0_2px_#3a3a3d]" role="img" aria-label="Contoh tampilan pesan undangan di aplikasi chat">
          <span aria-hidden="true" className="absolute -left-[3px] top-[88px] h-7 w-[3px] rounded-l bg-[#2b2b2e]" />
          <span aria-hidden="true" className="absolute -left-[3px] top-[130px] h-11 w-[3px] rounded-l bg-[#2b2b2e]" />
          <span aria-hidden="true" className="absolute -left-[3px] top-[184px] h-11 w-[3px] rounded-l bg-[#2b2b2e]" />
          <span aria-hidden="true" className="absolute -right-[3px] top-[140px] h-16 w-[3px] rounded-r bg-[#2b2b2e]" />
          <div className="relative flex h-[560px] flex-col overflow-hidden rounded-[38px] bg-[#efe9dd] text-[#1d1b16]">
            <div className="relative z-10 flex items-center justify-between bg-white/90 px-6 pb-1 pt-3 text-[13px] font-semibold">
              <span>9:41</span>
              <span aria-hidden="true" className="absolute left-1/2 top-2.5 h-[22px] w-[84px] -translate-x-1/2 rounded-full bg-black" />
              <Signal />
            </div>
            <div className="flex items-center gap-2.5 border-b border-black/10 bg-white/90 px-3 pb-2.5 pt-1.5">
              <svg width="12" height="18" viewBox="0 0 12 18" fill="none" stroke="#0a63c9" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9.5 2 3 9l6.5 7" /></svg>
              <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-[#1b1b1d] font-mono text-[11px] font-bold text-[#e9d9b3]">S</span>
              <span className="min-w-0 leading-tight"><b className="block truncate text-[14px]">Samsara Group</b><span className="block text-[11px] text-black/50">Samsara Membership</span></span>
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden px-3 py-3 text-[13px] leading-snug">
              <div className="max-w-[88%] rounded-2xl rounded-tl-md bg-white px-3 py-2.5 shadow-sm">
                <p className="whitespace-pre-line break-words">{invite.trim() ? renderInvite(invite) : <span className="text-black/40">Teks undangan kosong. Hanya link yang akan dikirim.</span>}</p>
                <p className="mt-1 text-right text-[10px] text-black/40">14.20</p>
              </div>
              <div className="max-w-[92%] overflow-hidden rounded-2xl rounded-tl-md bg-white p-1.5 shadow-sm">
                <div className="relative overflow-hidden rounded-xl bg-gradient-to-br from-[#2a2724] to-[#14120f] p-3 text-[#e9d9b3]">
                  <p className="font-mono text-[10px] font-bold tracking-[.14em]">SAMSARA <span className="font-normal opacity-70">MEMBERSHIP</span></p>
                  <div className="mt-6 flex items-end justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-extrabold uppercase tracking-wide">{SAMPLE.name}</p>
                      <p className="font-mono text-[9px] opacity-70">ID: SMR-2026-0812</p>
                      <p className="mt-1.5 font-mono text-[9px]">STATUS: <b>AKTIF</b></p>
                    </div>
                    <svg width="46" height="46" viewBox="0 0 9 9" className="shrink-0 rounded-md bg-white p-1 text-black" aria-hidden="true" shapeRendering="crispEdges">
                      {QR.flatMap((row, y) => Array.from({ length: 9 }, (_, x) => (row >> (8 - x)) & 1 ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="currentColor" /> : null))}
                    </svg>
                  </div>
                </div>
                <p className="whitespace-pre-line break-words px-1.5 pb-1 pt-2">{welcome.trim() || <span className="text-black/40">Sambutan kosong.</span>}</p>
                <p className="px-1.5 pb-0.5 text-right text-[10px] text-black/40">14.21</p>
              </div>
            </div>
            <span aria-hidden="true" className="mx-auto mb-2 h-1 w-28 shrink-0 rounded-full bg-black/80" />
          </div>
        </div>
      </div>
      <p className="flex items-start gap-2 border-t border-black/8 px-5 py-4 text-sm text-on-surface-variant">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="mt-0.5 shrink-0" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>
        Contoh tampilan saat teks ditempel di aplikasi chat. Aplikasi tidak mengirim pesan otomatis; admin menyalin dan mengirimnya sendiri. Nama dan link hanya contoh.
      </p>
    </aside>
  );
}
