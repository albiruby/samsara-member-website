"use client";

import { startTransition, useActionState, type FormEvent } from "react";
import type { FormResult } from "@/components/action-form";
import { Icon } from "../admin-icons";
import { removeOutletPhoto } from "./actions";

// Tombol X di pojok foto untuk menghapus satu foto outlet (dengan konfirmasi).
export function DeletePhoto({ outletId, path, label }: { outletId: string; path: string; label: string }) {
  const [state, run, pending] = useActionState<FormResult, FormData>(removeOutletPhoto, {});

  function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!window.confirm("Hapus foto ini?")) return;
    const data = new FormData(e.currentTarget);
    startTransition(() => run(data));
  }

  return (
    <form action={run} onSubmit={send} className="absolute right-2 top-2">
      <input type="hidden" name="id" value={outletId} />
      <input type="hidden" name="path" value={path} />
      <button type="submit" disabled={pending} aria-label={`Hapus ${label}`} title="Hapus foto"
        className="grid size-9 place-items-center rounded-full bg-black/65 text-white shadow transition hover:bg-black/80 disabled:opacity-50">
        <Icon name="tutup" size={18} />
      </button>
      {state.error && <p role="alert" className="alert absolute right-0 top-11 z-10 w-48 text-xs">{state.error}</p>}
    </form>
  );
}
