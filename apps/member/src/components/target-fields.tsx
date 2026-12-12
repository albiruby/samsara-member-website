import type { Target, TargetOptions } from "@/lib/target";

// Pilihan penerima: semua member, atau gabungan outlet / paket / nomor HP.
export function TargetFields({ opts, value, phones = "" }: { opts: TargetOptions; value?: Target; phones?: string }) {
  const segment = !!value && !value.all;
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="label mb-2">Penerima</legend>
      <label className="flex items-center gap-3 text-[15px]">
        <input type="radio" name="target_mode" value="all" defaultChecked={!segment} className="size-5 accent-[var(--primary)]" />
        Semua member aktif
      </label>
      <label className="flex items-center gap-3 text-[15px]">
        <input type="radio" name="target_mode" value="segment" defaultChecked={segment} className="size-5 accent-[var(--primary)]" />
        Hanya member tertentu (gabungan pilihan di bawah)
      </label>
      <div className="ml-8 grid gap-4 border-l border-outline-variant pl-4 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <span className="label">Outlet asal / paket di outlet</span>
          {opts.outlets.map((o) => (
            <label key={o.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="target_outlet" value={o.id} defaultChecked={value?.outlet_ids?.includes(o.id)} className="size-4 accent-[var(--primary)]" />
              {o.label}
            </label>
          ))}
        </div>
        <div className="flex flex-col gap-2">
          <span className="label">Pemegang paket aktif</span>
          {opts.packages.length === 0 && <span className="text-sm text-on-surface-variant">Belum ada paket aktif.</span>}
          {opts.packages.map((p) => (
            <label key={p.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="target_package" value={p.id} defaultChecked={value?.package_ids?.includes(p.id)} className="size-4 accent-[var(--primary)]" />
              {p.name}
            </label>
          ))}
        </div>
        <label className="field md:col-span-2">
          <span className="label">Nomor HP member <span className="normal-case tracking-normal">(opsional, pisahkan dengan spasi atau baris baru)</span></span>
          <textarea name="target_phones" rows={2} className="field-input !h-auto py-2 font-mono text-sm" defaultValue={phones} />
        </label>
      </div>
    </fieldset>
  );
}
