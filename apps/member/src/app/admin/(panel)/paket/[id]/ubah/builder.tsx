"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  BLOCK_HINT, BLOCK_LABEL, DAY_SHORT, PackageDraft, WEEK_ORDER, publishProblems, suggestTerms, type BlockType,
} from "@/lib/packages";
import { addMenuNames, saveDraft, type SaveState } from "../../actions";
import { PackagePreview } from "../../package-preview";

type Outlet = { id: string; name: string; city: string | null };
type Menu = { id: string; outlet_id: string; name: string; category: string | null; is_active: boolean };
type EditBlock = { key: string; type: BlockType; params: Record<string, unknown>; menu_item_ids: string[] };

export type BuilderInit = {
  versionId: string; versionNo: number; isNew: boolean;
  name: string; description: string; terms: string; price_idr: number; duration_days: number | null; outlet_ids: string[];
  blocks: { type: BlockType; params: Record<string, unknown>; menu_item_ids: string[] }[];
};

const DEFAULTS: Record<BlockType, Record<string, unknown>> = {
  discount: { percent: 10, applies_to: "all" },
  privilege: { text: "", area: null },
  claim_quota: { max_per_day: 1, max_total: null, days: [1, 2, 3, 4, 5], block_public_holidays: true, time_from: null, time_to: null },
};

let seq = 0;
const newKey = () => `b${++seq}`;
const int = (s: string) => (s.trim() === "" ? NaN : Number(s));

export function Builder({ init, outlets, menus: initialMenus, image }: { init: BuilderInit; outlets: Outlet[]; menus: Menu[]; image: string | null }) {
  const [extraMenus, setExtraMenus] = useState<Menu[]>([]);
  const menus = useMemo(() => {
    const ids = new Set(initialMenus.map((m) => m.id));
    return [...initialMenus, ...extraMenus.filter((m) => !ids.has(m.id))];
  }, [initialMenus, extraMenus]);
  const [name, setName] = useState(init.name);
  const [description, setDescription] = useState(init.description);
  const [terms, setTerms] = useState(init.terms);
  const [price, setPrice] = useState(String(init.price_idr));
  const [duration, setDuration] = useState(init.duration_days === null ? "" : String(init.duration_days));
  const [outletIds, setOutletIds] = useState(init.outlet_ids);
  const [blocks, setBlocks] = useState<EditBlock[]>(() => init.blocks.map((b) => ({ ...b, key: newKey() })));
  const [dirty, setDirty] = useState(false);
  const [result, setResult] = useState<SaveState>({});
  const [pending, start] = useTransition();

  // Peringatan sebelum menutup halaman kalau ada perubahan yang belum disimpan.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const touch = <T,>(set: (v: T) => void) => (v: T) => { set(v); setDirty(true); };

  const menuById = useMemo(() => new Map(menus.map((m) => [m.id, m])), [menus]);
  const availableMenus = menus.filter((m) => outletIds.includes(m.outlet_id) && m.is_active);
  const categories = [...new Set(availableMenus.map((m) => m.category).filter((c): c is string => !!c))];

  const draft = {
    name, description, terms,
    price_idr: int(price), duration_days: duration.trim() === "" ? null : int(duration),
    outlet_ids: outletIds,
    blocks: blocks.map(({ type, params, menu_item_ids }) =>
      type === "claim_quota" ? { type, params, menu_item_ids: menu_item_ids.filter((id) => availableMenus.some((m) => m.id === id)) } : { type, params }),
  };
  const check = PackageDraft.safeParse(draft);
  const liveProblems = check.success ? publishProblems(check.data) : [...new Set(check.error.issues.map((i) => i.message))];

  function updateBlock(key: string, patch: Partial<EditBlock> | ((b: EditBlock) => Partial<EditBlock>)) {
    setBlocks((all) => all.map((b) => (b.key === key ? { ...b, ...(typeof patch === "function" ? patch(b) : patch) } : b)));
    setDirty(true);
  }
  const setParam = (key: string, k: string, v: unknown) => updateBlock(key, (b) => ({ params: { ...b.params, [k]: v } }));
  function move(key: string, dir: -1 | 1) {
    setBlocks((all) => {
      const i = all.findIndex((b) => b.key === key);
      const j = i + dir;
      if (j < 0 || j >= all.length) return all;
      const next = [...all];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
    setDirty(true);
  }

  function submit(publish: boolean) {
    start(async () => {
      const res = await saveDraft(init.versionId, JSON.stringify(draft), publish);
      setResult(res ?? {});
      if (res?.savedAt) setDirty(false);
    });
  }

  const preview = {
    name, image, description: description || null, terms, price_idr: Number.isFinite(int(price)) ? int(price) : 0,
    duration_days: draft.duration_days !== null && Number.isFinite(draft.duration_days) ? draft.duration_days : null,
    outlets: outletIds.map((id) => outlets.find((o) => o.id === id)?.name ?? "?"),
    blocks: draft.blocks.map((b) => ({
      type: b.type, params: b.params,
      menuNames: ("menu_item_ids" in b ? b.menu_item_ids ?? [] : []).map((id) => menuById.get(id)?.name ?? "?"),
    })),
  };

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14">
      <div className="flex flex-col gap-10">
        {/* 1. Info dasar */}
        <Step n="01" title="Info dasar">
          <label className="field">
            <span className="label">Nama paket</span>
            <input className="field-input" value={name} maxLength={60} onChange={(e) => touch(setName)(e.target.value)} />
          </label>
          <label className="field">
            <span className="label">Deskripsi singkat <Opt /></span>
            <textarea className="field-input min-h-24 py-3" value={description} maxLength={300} onChange={(e) => touch(setDescription)(e.target.value)} />
          </label>
          <div className="grid gap-5 sm:grid-cols-2">
            <label className="field">
              <span className="label">Harga (Rp)</span>
              <input className="field-input font-mono" inputMode="numeric" value={price}
                onChange={(e) => touch(setPrice)(e.target.value.replace(/\D/g, ""))} />
              <span className="text-xs text-on-surface-variant">0 = gratis / diberikan tim Samsara.</span>
            </label>
            <label className="field">
              <span className="label">Masa berlaku (hari)</span>
              <input className="field-input font-mono" inputMode="numeric" value={duration} placeholder="Tanpa batas"
                onChange={(e) => touch(setDuration)(e.target.value.replace(/\D/g, ""))} />
              <span className="text-xs text-on-surface-variant">Kosongkan bila berlaku sampai diakhiri tim.</span>
            </label>
          </div>
          <fieldset className="field">
            <legend className="label mb-2">Berlaku di outlet</legend>
            <div className="flex flex-wrap gap-2">
              {outlets.map((o) => (
                <Chip key={o.id} on={outletIds.includes(o.id)} onClick={() =>
                  touch(setOutletIds)(outletIds.includes(o.id) ? outletIds.filter((x) => x !== o.id) : [...outletIds, o.id])}>
                  {o.name}{o.city ? ` · ${o.city}` : ""}
                </Chip>
              ))}
            </div>
          </fieldset>
        </Step>

        {/* 2. Benefit & menu */}
        <Step n="02" title="Benefit">
          {blocks.length === 0 && (
            <p className="border border-dashed border-outline-variant p-4 text-sm text-on-surface-variant">Belum ada blok. Tambahkan dari tombol di bawah.</p>
          )}
          <ol className="flex flex-col gap-4">
            {blocks.map((b, i) => (
              <li key={b.key} className="border border-outline-variant bg-white">
                <div className="flex items-center justify-between gap-3 border-b border-outline-variant px-4 py-2">
                  <span className="label label-accent">{String(i + 1).padStart(2, "0")} · {BLOCK_LABEL[b.type]}</span>
                  <span className="flex gap-1">
                    <IconBtn label="Naikkan" disabled={i === 0} onClick={() => move(b.key, -1)}>↑</IconBtn>
                    <IconBtn label="Turunkan" disabled={i === blocks.length - 1} onClick={() => move(b.key, 1)}>↓</IconBtn>
                    <IconBtn label={`Hapus blok ${BLOCK_LABEL[b.type]}`} onClick={() => { setBlocks((all) => all.filter((x) => x.key !== b.key)); setDirty(true); }}>✕</IconBtn>
                  </span>
                </div>
                <div className="flex flex-col gap-4 p-4">
                  {b.type === "discount" && <DiscountEditor b={b} categories={categories} setParam={setParam} />}
                  {b.type === "privilege" && <PrivilegeEditor b={b} setParam={setParam} />}
                  {b.type === "claim_quota" && (
                    <QuotaEditor b={b} setParam={setParam} menus={availableMenus} outlets={outlets} outletIds={outletIds}
                      setMenus={(ids) => updateBlock(b.key, { menu_item_ids: ids })}
                      onNewMenus={(created) => setExtraMenus((all) => [...all, ...created])} />
                  )}
                </div>
              </li>
            ))}
          </ol>
          <div className="grid gap-2 sm:grid-cols-3">
            {(["discount", "privilege", "claim_quota"] as const).map((t) => (
              <button key={t} type="button" className="flex flex-col items-start gap-1 border border-dashed border-outline-variant p-3 text-left hover:border-primary"
                onClick={() => { setBlocks((all) => [...all, { key: newKey(), type: t, params: { ...DEFAULTS[t] }, menu_item_ids: [] }]); setDirty(true); }}>
                <span className="label text-on-surface">+ {BLOCK_LABEL[t]}</span>
                <span className="text-xs text-on-surface-variant">{BLOCK_HINT[t]}</span>
              </button>
            ))}
          </div>
        </Step>

        {/* 3. Syarat */}
        <Step n="03" title="Syarat & ketentuan">
          <textarea className="field-input min-h-44 py-3 text-[15px] leading-relaxed" value={terms} maxLength={2000}
            onChange={(e) => touch(setTerms)(e.target.value)} aria-label="Syarat dan ketentuan" />
          <button type="button" className="text-link self-start" disabled={!check.success}
            onClick={() => check.success && touch(setTerms)(suggestTerms(check.data, (id) => menuById.get(id)?.name ?? "?"))}>
            Buat dari isi benefit
          </button>
        </Step>
      </div>

      {/* 4. Pratinjau + 5. Terbitkan */}
      <aside className="flex flex-col gap-6 lg:sticky lg:top-6 lg:self-start">
        <div className="flex flex-col gap-3">
          <p className="label"><b className="text-on-surface">04</b> · Pratinjau untuk member</p>
          <PackagePreview p={preview} />
        </div>
        <div className="flex flex-col gap-3 border-t-2 border-terracotta pt-5">
          <p className="label"><b className="text-on-surface">05</b> · {init.isNew ? "Terbitkan" : `Terbitkan versi ${init.versionNo}`}</p>
          {liveProblems.length > 0 && (
            <ul className="flex flex-col gap-1 text-sm text-on-surface-variant">
              {liveProblems.map((p) => <li key={p}>· {p}</li>)}
            </ul>
          )}
          {result.error && (
            <div role="alert" className="alert">
              {result.error}
              {result.problems && <ul className="mt-1 font-normal">{result.problems.map((p) => <li key={p}>· {p}</li>)}</ul>}
            </div>
          )}
          {!init.isNew && (
            <p className="text-sm text-on-surface-variant">Member yang sudah punya paket ini tetap memakai isi versi lama sampai masa berlakunya habis.</p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn btn-outline" disabled={pending} onClick={() => submit(false)}>
              {pending ? "Menyimpan..." : "Simpan draft"}
            </button>
            <button type="button" className="btn btn-dark" disabled={pending || liveProblems.length > 0} onClick={() => submit(true)}>
              Terbitkan
            </button>
          </div>
          <p className="label" aria-live="polite">
            {dirty ? "Ada perubahan yang belum disimpan" : result.savedAt
              ? `Tersimpan ${new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit" }).format(new Date(result.savedAt))}`
              : "Draft tersimpan"}
          </p>
        </div>
      </aside>
    </div>
  );
}

function Step({ n, title, children }: { n: string; title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-5" aria-label={title}>
      <h2 className="section-title flex items-baseline gap-3"><span className="font-mono text-sm text-terracotta-text">{n}</span>{title}</h2>
      {children}
    </section>
  );
}

const Opt = () => <span className="normal-case tracking-normal">(opsional)</span>;

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className="label min-h-11 border border-outline-variant bg-white px-4 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-white">
      {children}
    </button>
  );
}

function IconBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick}
      className="grid size-10 place-items-center font-mono text-on-surface-variant hover:text-on-surface disabled:opacity-30">
      {children}
    </button>
  );
}

type Edit = { b: EditBlock; setParam: (key: string, k: string, v: unknown) => void };

function DiscountEditor({ b, categories, setParam }: Edit & { categories: string[] }) {
  const p = b.params as { percent: number; applies_to: string; categories?: string[] };
  const chosen = p.categories ?? [];
  return (
    <>
      <label className="field max-w-40">
        <span className="label">Diskon (%)</span>
        <input className="field-input font-mono" inputMode="numeric" value={Number.isFinite(p.percent) ? p.percent : ""}
          onChange={(e) => setParam(b.key, "percent", int(e.target.value.replace(/\D/g, "")))} />
      </label>
      <div className="flex flex-wrap gap-2">
        <Chip on={p.applies_to === "all"} onClick={() => setParam(b.key, "applies_to", "all")}>Semua menu</Chip>
        <Chip on={p.applies_to === "categories"} onClick={() => setParam(b.key, "applies_to", "categories")}>Kategori tertentu</Chip>
      </div>
      {p.applies_to === "categories" && (
        categories.length ? (
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <Chip key={c} on={chosen.includes(c)} onClick={() =>
                setParam(b.key, "categories", chosen.includes(c) ? chosen.filter((x) => x !== c) : [...chosen, c])}>{c}</Chip>
            ))}
          </div>
        ) : <p className="text-sm text-on-surface-variant">Belum ada kategori menu di outlet terpilih. Tambahkan di halaman Menu.</p>
      )}
    </>
  );
}

function PrivilegeEditor({ b, setParam }: Edit) {
  const p = b.params as { text: string; area: string | null };
  return (
    <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
      <label className="field">
        <span className="label">Teks privilege</span>
        <input className="field-input" value={p.text} maxLength={120} placeholder="Bebas minimum charge"
          onChange={(e) => setParam(b.key, "text", e.target.value)} />
      </label>
      <label className="field">
        <span className="label">Area <Opt /></span>
        <input className="field-input" value={p.area ?? ""} maxLength={60} placeholder="Teras"
          onChange={(e) => setParam(b.key, "area", e.target.value.trim() === "" ? null : e.target.value)} />
      </label>
    </div>
  );
}

function QuotaEditor({ b, setParam, menus, outlets, outletIds, setMenus, onNewMenus }: Edit & {
  menus: Menu[]; outlets: Outlet[]; outletIds: string[]; setMenus: (ids: string[]) => void; onNewMenus: (created: Menu[]) => void;
}) {
  const [typed, setTyped] = useState("");
  const [menuError, setMenuError] = useState<string | null>(null);
  const [adding, startAdd] = useTransition();
  function addTyped() {
    if (adding || typed.trim() === "") return;
    startAdd(async () => {
      const res = await addMenuNames(outletIds, typed);
      if (res.error || !res.menus) { setMenuError(res.error ?? "Menu belum tersimpan."); return; }
      setMenuError(null);
      setTyped("");
      onNewMenus(res.menus);
      setMenus([...new Set([...b.menu_item_ids, ...res.menus.map((m) => m.id)])]);
    });
  }
  const p = b.params as { max_per_day: number; max_total: number | null; days: number[]; block_public_holidays: boolean; time_from: string | null; time_to: string | null };
  const hours = p.time_from !== null;
  const selected = b.menu_item_ids.filter((id) => menus.some((m) => m.id === id));
  const groups = new Map<string, Menu[]>();
  for (const m of menus) {
    const o = outlets.find((x) => x.id === m.outlet_id)?.name ?? "";
    const g = `${o}${m.category ? " · " + m.category : ""}`;
    groups.set(g, [...(groups.get(g) ?? []), m]);
  }
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field">
          <span className="label">Maks klaim per hari</span>
          <input className="field-input font-mono" inputMode="numeric" value={Number.isFinite(p.max_per_day) ? p.max_per_day : ""}
            onChange={(e) => setParam(b.key, "max_per_day", int(e.target.value.replace(/\D/g, "")))} />
        </label>
        <label className="field">
          <span className="label">Maks total selama masa berlaku</span>
          <input className="field-input font-mono" inputMode="numeric" value={p.max_total ?? ""} placeholder="Tanpa batas"
            onChange={(e) => setParam(b.key, "max_total", e.target.value === "" ? null : int(e.target.value.replace(/\D/g, "")))} />
        </label>
      </div>
      <fieldset className="field">
        <legend className="label mb-2">Hari klaim</legend>
        <div className="flex flex-wrap gap-2">
          {WEEK_ORDER.map((d) => (
            <Chip key={d} on={p.days.includes(d)} onClick={() =>
              setParam(b.key, "days", p.days.includes(d) ? p.days.filter((x) => x !== d) : [...p.days, d])}>{DAY_SHORT[d]}</Chip>
          ))}
        </div>
      </fieldset>
      <label className="flex min-h-11 items-center gap-3 text-[15px]">
        <input type="checkbox" className="size-5 accent-[var(--primary)]" checked={p.block_public_holidays}
          onChange={(e) => setParam(b.key, "block_public_holidays", e.target.checked)} />
        Tidak berlaku di libur nasional (cuti bersama tetap berlaku)
      </label>
      <div className="flex flex-col gap-3">
        <label className="flex min-h-11 items-center gap-3 text-[15px]">
          <input type="checkbox" className="size-5 accent-[var(--primary)]" checked={hours} onChange={(e) => {
            setParam(b.key, "time_from", e.target.checked ? "08:00" : null);
            setParam(b.key, "time_to", e.target.checked ? "16:00" : null);
          }} />
          Batasi jam klaim
        </label>
        {hours && (
          <div className="grid max-w-sm grid-cols-2 gap-4">
            <label className="field"><span className="label">Jam mulai</span>
              <input type="time" className="field-input font-mono" value={p.time_from ?? ""} onChange={(e) => setParam(b.key, "time_from", e.target.value || null)} />
            </label>
            <label className="field"><span className="label">Jam akhir</span>
              <input type="time" className="field-input font-mono" value={p.time_to ?? ""} onChange={(e) => setParam(b.key, "time_to", e.target.value || null)} />
            </label>
          </div>
        )}
      </div>
      <fieldset className="field">
        <legend className="label mb-2">Menu yang bisa diklaim · {selected.length} dipilih</legend>
        {menus.length === 0 ? (
          <p className="text-sm text-on-surface-variant">Belum ada menu aktif di outlet terpilih. Ketik menu di kolom bawah, atau kelola daftarnya di halaman Menu.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {[...groups].map(([g, items]) => {
              const all = items.every((m) => selected.includes(m.id));
              return (
                <div key={g} className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-3">
                    <span className="label">{g}</span>
                    <button type="button" className="text-link !min-h-8 text-[11px]" onClick={() =>
                      setMenus(all ? selected.filter((id) => !items.some((m) => m.id === id)) : [...new Set([...selected, ...items.map((m) => m.id)])])}>
                      {all ? "Lepas semua" : "Pilih semua"}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {items.map((m) => (
                      <Chip key={m.id} on={selected.includes(m.id)} onClick={() =>
                        setMenus(selected.includes(m.id) ? selected.filter((x) => x !== m.id) : [...selected, m.id])}>{m.name}</Chip>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div className="mt-4 flex flex-col gap-2">
          <label className="field">
            <span className="label">Tambah menu lain <Opt /></span>
            <div className="flex gap-2">
              <input className="field-input flex-1" value={typed} maxLength={600} placeholder="Ketik bebas, mis. Es Kopi Susu, Croissant"
                onChange={(e) => { setTyped(e.target.value); setMenuError(null); }}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTyped(); } }} />
              <button type="button" className="btn btn-outline md:!w-auto md:px-6" disabled={adding || typed.trim() === ""} onClick={addTyped}>
                {adding ? "..." : "Tambah"}
              </button>
            </div>
          </label>
          <p className="text-sm text-on-surface-variant">Pisahkan dengan koma untuk beberapa menu sekaligus. Jumlahnya tidak dibatasi. Menu baru langsung terpilih dan tersimpan di daftar menu outlet.</p>
          {menuError && <p role="alert" className="alert">{menuError}</p>}
        </div>
      </fieldset>
    </>
  );
}
