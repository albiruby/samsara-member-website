"use client";

import { useActionState, useRef, useState } from "react";
import type { FormResult } from "@/components/action-form";
import { Icon } from "../admin-icons";
import { PhonePreview } from "./phone-preview";

const MAX = 500;

// Editor teks sambutan dan teks undangan, dengan pratinjau ponsel yang ikut berubah saat mengetik.
export function TeksEditor({ action, welcome, invite, savedLabel }: {
  action: (prev: FormResult, form: FormData) => Promise<FormResult>;
  welcome: string; invite: string; savedLabel: string;
}) {
  const [state, run, pending] = useActionState<FormResult, FormData>(action, {});
  const [w, setW] = useState(welcome);
  const [inv, setInv] = useState(invite);
  const invRef = useRef<HTMLTextAreaElement>(null);

  const insert = (token: string) => {
    const el = invRef.current;
    if (!el) return;
    const [a, b] = [el.selectionStart, el.selectionEnd];
    const next = `${inv.slice(0, a)}${token}${inv.slice(b)}`;
    if (next.length > MAX) return;
    setInv(next);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + token.length, a + token.length); });
  };

  return (
    <div className="grid gap-6 min-[1360px]:grid-cols-[minmax(0,1fr)_340px] min-[1360px]:items-start">
      <form action={run} noValidate className="card overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-black/8 p-5 md:p-6">
          <div className="min-w-0">
            <h2 className="section-title">Teks untuk member</h2>
            <p className="mt-1 max-w-sm text-[15px] leading-snug text-on-surface-variant">Konfigurasi teks sambutan dan pesan undangan member.</p>
          </div>
          <button className="btn btn-dark !w-auto gap-2 px-5" disabled={pending}>
            <Icon name="simpan" size={18} />{pending ? "Menyimpan..." : "Simpan teks"}
          </button>
        </div>

        <div className="flex flex-col gap-6 p-5 md:p-6">
          {state.error && <p role="alert" className="alert">{state.error}</p>}
          {state.message && <p role="status" className="border-l-2 border-[#2f5a34] bg-white px-4 py-3 text-sm font-semibold">{state.message}</p>}
          <label className="field">
            <span className="label">Sambutan setelah aktivasi</span>
            <textarea name="welcome_message" rows={4} maxLength={MAX} value={w} onChange={(e) => setW(e.target.value)} className="field-input !h-auto py-3" />
            <span className="text-sm text-on-surface-variant tabular-nums">{w.length} / {MAX} karakter</span>
          </label>
          <div className="field">
            <label htmlFor="invite_message" className="label">Teks pendamping link undangan</label>
            <textarea id="invite_message" ref={invRef} name="invite_message" rows={4} maxLength={MAX} value={inv} onChange={(e) => setInv(e.target.value)} className="field-input !h-auto py-3" />
            <div className="flex flex-wrap gap-2">
              {["{nama}", "{link}"].map((t) => (
                <button key={t} type="button" onClick={() => insert(t)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-outline-variant bg-white px-3 font-mono text-[13px]">
                  <Icon name="tambah" size={13} />{t}
                </button>
              ))}
            </div>
            <span className="text-sm leading-snug text-on-surface-variant">
              Ikut tersalin bersama link undangan. {"{nama}"} diganti nama member, {"{link}"} diganti link.
              {!inv.includes("{link}") && " Tanpa {link}, link tidak ikut di pesan."}
              {inv.split("{link}").length > 2 && " {link} muncul lebih dari sekali, jadi link akan tampil ganda."}
            </span>
          </div>
        </div>
        <p className="border-t border-black/8 px-5 py-4 text-sm text-on-surface-variant md:px-6">{savedLabel}</p>
      </form>

      <PhonePreview welcome={w} invite={inv} />
    </div>
  );
}
