"use client";

import { startTransition, useActionState, useState } from "react";
import { endFor, fmtDate } from "@/lib/dates";
import { durationLabel, rupiah } from "@/lib/packages";
import { assignPackage, type AssignState } from "./actions";

export type AssignOption = {
  id: string; name: string; description: string | null; price: number; duration: number | null;
  outletIds: string[]; suggestedStart: string; renewal: boolean; blocked: boolean;
};

const METHODS = [
  { value: "cash", label: "Tunai di kasir" },
  { value: "qris", label: "QRIS di kasir" },
  { value: "card", label: "Kartu di kasir" },
  { value: "bank_transfer", label: "Transfer bank" },
  { value: "complimentary", label: "Komplimen (gratis)" },
];

export function AssignForm({ memberId, today, options, outlets, defaultOutlet }: {
  memberId: string; today: string; options: AssignOption[];
  outlets: { id: string; name: string }[] | null; defaultOutlet: string;
}) {
  const [state, action, pending] = useActionState<AssignState, FormData>(assignPackage, {});
  const v = state.values;
  const [pkgId, setPkgId] = useState(v?.packageId ?? "");
  const pkg = options.find((o) => o.id === pkgId);
  const [start, setStart] = useState(v?.start ?? "");
  const [end, setEnd] = useState(v?.end ?? "");
  const [endTouched, setEndTouched] = useState(!!v?.end);
  const [method, setMethod] = useState(v?.method ?? "");
  const [amount, setAmount] = useState(v?.amount ?? "");
  const [outlet, setOutlet] = useState(v?.outletId ?? defaultOutlet);

  function choose(o: AssignOption) {
    setPkgId(o.id);
    setStart(o.suggestedStart);
    setEnd(endFor(o.suggestedStart, o.duration) ?? "");
    setEndTouched(false);
    setMethod(o.price === 0 ? "complimentary" : "cash");
    setAmount(String(o.price));
    if (outlets && !o.outletIds.includes(outlet)) setOutlet(o.outletIds[0]);
  }

  const amountNum = amount === "" ? NaN : Number(amount);
  const differs = pkg && Number.isFinite(amountNum) && amountNum !== pkg.price;
  const atCashier = ["cash", "qris", "card"].includes(method);

  return (
    // Submit manual: aksi form bawaan React mengosongkan form setelah error,
    // termasuk <select> cara bayar, sehingga isian tidak cocok lagi dengan yang tampil.
    <form className="flex flex-col gap-10" noValidate onSubmit={(e) => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      startTransition(() => action(data));
    }}>
      <input type="hidden" name="memberId" value={memberId} />
      <input type="hidden" name="packageId" value={pkgId} />

      <fieldset className="flex flex-col gap-3">
        <legend className="section-title mb-4"><span className="mr-3 font-mono text-sm text-terracotta-text">01</span>Paket</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {options.map((o) => (
            <button key={o.id} type="button" aria-pressed={pkgId === o.id} disabled={o.blocked} onClick={() => choose(o)}
              className="flex flex-col gap-2 border border-outline-variant bg-white p-4 text-left aria-pressed:border-primary aria-pressed:shadow-[inset_0_0_0_1px_var(--primary)] disabled:opacity-50">
              <span className="flex items-baseline justify-between gap-3">
                <b className="text-lg font-extrabold uppercase leading-tight">{o.name}</b>
                {o.renewal && <span className="label label-accent shrink-0">{o.blocked ? "Sudah aktif" : "Perpanjang"}</span>}
              </span>
              <span className="font-mono text-[13px]">{rupiah(o.price)} · {durationLabel(o.duration)}</span>
              {o.blocked && <span className="text-sm text-on-surface-variant">Masih aktif tanpa batas waktu.</span>}
            </button>
          ))}
        </div>
      </fieldset>

      {pkg && (
        <>
          <fieldset className="flex flex-col gap-5">
            <legend className="section-title mb-4"><span className="mr-3 font-mono text-sm text-terracotta-text">02</span>Masa berlaku</legend>
            {outlets && (
              <label className="field max-w-sm">
                <span className="label">Outlet yang meng-assign</span>
                <select name="outletId" className="field-input" value={outlet} onChange={(e) => setOutlet(e.target.value)}>
                  {outlets.filter((o) => pkg.outletIds.includes(o.id)).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
              </label>
            )}
            <div className="grid gap-5 sm:grid-cols-2">
              <label className="field">
                <span className="label">Tanggal mulai</span>
                <input type="date" name="start" className="field-input font-mono" min={today} value={start} onChange={(e) => {
                  setStart(e.target.value);
                  if (!endTouched && e.target.value) setEnd(endFor(e.target.value, pkg.duration) ?? "");
                }} />
              </label>
              <label className="field">
                <span className="label">Tanggal akhir</span>
                <input type="date" name="end" className="field-input font-mono" min={start} value={end} placeholder="Tanpa batas"
                  onChange={(e) => { setEnd(e.target.value); setEndTouched(true); }} />
              </label>
            </div>
            <p className="text-sm text-on-surface-variant">
              {start > today ? `Paket terjadwal, aktif otomatis ${fmtDate(start)}.` : "Paket langsung aktif hari ini."}
              {end ? ` Berakhir ${fmtDate(end)}.` : " Tanpa tanggal akhir."}
              {pkg.renewal && " Mulai setelah paket yang sama berakhir."}
            </p>
          </fieldset>

          <fieldset className="flex flex-col gap-5">
            <legend className="section-title mb-4"><span className="mr-3 font-mono text-sm text-terracotta-text">03</span>Pembayaran</legend>
            <div className="grid gap-5 sm:grid-cols-2">
              <label className="field">
                <span className="label">Cara bayar</span>
                <select name="method" className="field-input" value={method} onChange={(e) => {
                  setMethod(e.target.value);
                  if (e.target.value === "complimentary") setAmount("0");
                  else if (amount === "0") setAmount(String(pkg.price));
                }}>
                  {METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </label>
              <label className="field">
                <span className="label">Nominal (Rp)</span>
                <input name="amount" className="field-input font-mono" inputMode="numeric" value={amount} readOnly={method === "complimentary"}
                  onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} />
              </label>
              {atCashier && (
                <label className="field">
                  <span className="label">Nomor struk ESB</span>
                  <input name="receipt" className="field-input font-mono" defaultValue={v?.receipt} maxLength={40} />
                </label>
              )}
              {method === "bank_transfer" && (
                <label className="field">
                  <span className="label">Bukti transfer (JPG/PNG/PDF, maks 4 MB)</span>
                  <input type="file" name="proof" accept="image/jpeg,image/png,image/webp,application/pdf"
                    className="field-input py-3 text-sm file:mr-3 file:border-0 file:bg-surface-container file:px-3 file:py-1.5 file:font-mono file:text-xs file:uppercase" />
                  <span className="text-xs text-on-surface-variant">Paket langsung aktif; pembayaran menunggu verifikasi superadmin.</span>
                </label>
              )}
              <label className="field">
                <span className="label">Tanggal bayar</span>
                <input type="date" name="paidOn" className="field-input font-mono" max={today} defaultValue={v?.paidOn ?? today} />
              </label>
              {differs && (
                <label className="field sm:col-span-2">
                  <span className="label">Alasan nominal beda dari harga ({rupiah(pkg.price)})</span>
                  <input name="amountNote" className="field-input" defaultValue={v?.amountNote} maxLength={200} placeholder="Diskon pembukaan outlet" />
                </label>
              )}
            </div>
          </fieldset>

          {state.error && <p role="alert" className="alert">{state.error}</p>}
          <button className="btn btn-dark sm:w-auto sm:self-start sm:px-10" disabled={pending}>
            {pending ? "Menyimpan..." : `Assign ${pkg.name}`}
          </button>
        </>
      )}
    </form>
  );
}
