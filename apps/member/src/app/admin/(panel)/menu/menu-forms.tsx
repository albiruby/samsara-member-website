"use client";

import { useActionState, useState } from "react";
import { addMenuItem, deleteMenuItem, toggleMenuItem, updateMenuItem, type MenuFormState } from "./actions";

export type MenuItem = { id: string; name: string; category: string | null; esb_menu_code: string | null; is_active: boolean };

function Fields({ values, categories, autoFocus }: { values?: Partial<Record<"name" | "category" | "esb", string>>; categories: string[]; autoFocus?: boolean }) {
  return (
    <>
      <label className="field">
        <span className="label">Nama menu</span>
        <input name="name" className="field-input" defaultValue={values?.name} required maxLength={80} autoFocus={autoFocus} />
      </label>
      <label className="field">
        <span className="label">Kategori</span>
        <input name="category" className="field-input" defaultValue={values?.category} list="menu-categories" maxLength={40} placeholder="Kopi, Teh, Makanan..." />
        <datalist id="menu-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
      </label>
      <label className="field">
        <span className="label">Kode menu ESB <span className="normal-case tracking-normal">(opsional)</span></span>
        <input name="esb" className="field-input font-mono" defaultValue={values?.esb} maxLength={40} />
      </label>
    </>
  );
}

export function AddMenuForm({ outletId, categories }: { outletId: string; categories: string[] }) {
  const [state, action, pending] = useActionState<MenuFormState, FormData>(addMenuItem, {});
  return (
    // key: form kosong lagi setelah berhasil, isian tetap ada setelah gagal.
    <form key={state.ok ?? 0} action={action} className="grid gap-4 md:grid-cols-[2fr_1.2fr_1fr_auto] md:items-end" noValidate>
      <input type="hidden" name="outlet" value={outletId} />
      <Fields values={state.values} categories={categories} />
      <button className="btn btn-dark md:!w-auto md:px-8" disabled={pending}>{pending ? "Menyimpan..." : "Tambah"}</button>
      {state.error && <p role="alert" className="alert md:col-span-4">{state.error}</p>}
    </form>
  );
}

export function MenuRow({ item, categories, canDelete }: { item: MenuItem; categories: string[]; canDelete: boolean }) {
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState<MenuFormState, FormData>(async (prev, form) => {
    const next = await updateMenuItem(prev, form);
    if (next.ok) setEditing(false);
    return next;
  }, {});
  const [delState, deleteAction, deleting] = useActionState<MenuFormState, FormData>(deleteMenuItem, {});

  if (editing) {
    return (
      <form action={action} className="grid gap-4 py-4 md:grid-cols-[2fr_1.2fr_1fr_auto] md:items-end" noValidate>
        <input type="hidden" name="id" value={item.id} />
        <Fields values={state.values ?? { name: item.name, category: item.category ?? "", esb: item.esb_menu_code ?? "" }} categories={categories} autoFocus />
        <div className="flex gap-2">
          <button className="btn btn-dark md:!w-auto md:px-6" disabled={pending}>{pending ? "..." : "Simpan"}</button>
          <button type="button" className="btn btn-outline md:!w-auto md:px-6" onClick={() => setEditing(false)}>Batal</button>
        </div>
        {state.error && <p role="alert" className="alert md:col-span-4">{state.error}</p>}
      </form>
    );
  }

  return (
    <div className={`grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-3 ${item.is_active ? "" : "text-on-surface-variant"}`}>
      <p>
        <span className={item.is_active ? "font-semibold" : "line-through"}>{item.name}</span>
        {item.esb_menu_code && <span className="label ml-3">ESB {item.esb_menu_code}</span>}
        {!item.is_active && <span className="label ml-3">Nonaktif</span>}
      </p>
      <div className="flex gap-4">
        <button type="button" className="text-link !min-h-10" onClick={() => setEditing(true)}>Ubah</button>
        <form action={toggleMenuItem}>
          <input type="hidden" name="id" value={item.id} />
          <button className="text-link !min-h-10">{item.is_active ? "Nonaktifkan" : "Aktifkan"}</button>
        </form>
        {canDelete && (
          <form action={deleteAction} onSubmit={(e) => {
            if (!window.confirm(`Hapus menu "${item.name}" permanen? Menu yang sudah dipakai paket atau klaim tidak bisa dihapus.`)) e.preventDefault();
          }}>
            <input type="hidden" name="id" value={item.id} />
            <button className="text-link !min-h-10 text-error" disabled={deleting}>{deleting ? "..." : "Hapus"}</button>
          </form>
        )}
      </div>
      {delState.error && <p role="alert" className="alert col-span-2 mt-2">{delState.error}</p>}
    </div>
  );
}
