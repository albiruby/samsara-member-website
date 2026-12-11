"use client";

import { useActionState } from "react";
import { createPackage, type CreateState } from "../actions";

type Template = { code: string; name: string; description: string };
type Outlet = { id: string; name: string; city: string | null };

export function NewPackageForm({ templates, outlets }: { templates: Template[]; outlets: Outlet[] }) {
  const [state, action, pending] = useActionState<CreateState, FormData>(createPackage, {});
  const v = state.values;
  return (
    <form key={JSON.stringify(v ?? {})} action={action} className="flex flex-col gap-8" noValidate>
      <label className="field">
        <span className="label">Nama paket</span>
        <input name="name" className="field-input" defaultValue={v?.name} maxLength={60} placeholder="Work Booster" required />
      </label>

      <fieldset className="flex flex-col gap-3">
        <legend className="label mb-3">Titik awal</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {[...templates, { code: "", name: "Kosong", description: "Mulai tanpa blok, rakit sendiri dari awal." }].map((t) => (
            <label key={t.code || "blank"} className="flex cursor-pointer gap-3 border border-outline-variant bg-white p-4 has-checked:border-primary has-checked:shadow-[inset_0_0_0_1px_var(--primary)]">
              <input type="radio" name="template" value={t.code} defaultChecked={(v?.template ?? "daily_subscription") === t.code}
                className="mt-1 size-4 shrink-0 accent-[var(--primary)]" />
              <span className="flex flex-col gap-1">
                <b className="font-bold uppercase">{t.name}</b>
                <span className="text-sm text-on-surface-variant">{t.description}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="label mb-3">Berlaku di outlet</legend>
        <div className="flex flex-wrap gap-2">
          {outlets.map((o) => (
            <label key={o.id} className="label flex min-h-11 cursor-pointer items-center gap-2 border border-outline-variant bg-white px-4 has-checked:border-primary has-checked:bg-primary has-checked:text-white">
              <input type="checkbox" name="outlets" value={o.id} defaultChecked={v?.outlets.includes(o.id)} className="sr-only" />
              {o.name}{o.city ? ` · ${o.city}` : ""}
            </label>
          ))}
        </div>
      </fieldset>

      {state.error && <p role="alert" className="alert">{state.error}</p>}
      <button className="btn btn-dark sm:w-auto sm:self-start sm:px-10" disabled={pending}>{pending ? "Membuat..." : "Lanjut ke pembuat paket"}</button>
    </form>
  );
}
