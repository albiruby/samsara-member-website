import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { checkinConfirm, checkinLookup, claim, endShift, lookupCode, lookupQr, pollPairing, startPairing, stopPairing, visit } from "./actions";
import { IdleLock } from "./idle-lock";
import { ShiftLogin } from "./shift-login";
import { CheckIn } from "../admin/(panel)/checkin/check-in";
import { Scanner } from "../admin/(panel)/scan/scanner";
import { openEvents } from "@/lib/checkin";
import { currentShift, IDLE_MINUTES, touchDevice } from "@/lib/device";
import { outletLabel } from "@/lib/outlets";
import { ROLE_LABEL, type StaffRole } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Kasir · Samsara", robots: { index: false, follow: false } };

export default function KasirPage({ searchParams }: PageProps<"/kasir">) {
  return (
    <div className="kasir-shell">
      <Suspense fallback={<div className="wrap py-10"><div className="h-40 animate-pulse rounded-2xl bg-surface-container" aria-busy="true" /></div>}>
        <Kasir searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Kasir({ searchParams }: { searchParams: PageProps<"/kasir">["searchParams"] }) {
  const state = await currentShift();
  if (!state) {
    return (
      <div className="wrap flex min-h-[calc(100dvh-var(--header-h))] !max-w-xl flex-col justify-center gap-4 py-10">
        <div className="m-card flex flex-col gap-4">
        <p className="label label-accent">Perangkat kasir</p>
        <h1 className="page-title">Perangkat belum terdaftar</h1>
        <p className="lead">
          Layar kasir hanya bisa dibuka di tablet outlet yang sudah didaftarkan. Minta admin outlet login di perangkat ini,
          buka menu Perangkat, lalu pilih &quot;Daftarkan perangkat ini&quot;.
        </p>
        <Link href="/admin/perangkat" className="btn btn-dark md:!w-auto md:self-start md:px-8">Buka menu Perangkat</Link>
        </div>
      </div>
    );
  }

  const { device, shift } = state;
  const place = outletLabel(device.outlets);

  if (!shift) {
    const { data } = await adminClient().from("staff_accounts").select("id, name, role, switch_pin_hash")
      .eq("outlet_id", device.outlet_id).eq("status", "active").in("role", ["staff", "admin"]).order("name");
    const people = (data ?? []).map((p) => ({ id: p.id, name: p.name, role: ROLE_LABEL[p.role as StaffRole], hasPin: !!p.switch_pin_hash }));
    return (
      <div className="wrap flex min-h-[calc(100dvh-var(--header-h))] !max-w-[960px] flex-col gap-8 py-8 md:py-12">
        <header className="flex flex-col gap-2">
          <p className="label label-accent">{place} · {device.label}</p>
          <h1 className="page-title">Layar kasir terkunci</h1>
        </header>
        <div className="m-card"><ShiftLogin people={people} /></div>
      </div>
    );
  }

  await touchDevice(device.id);
  const mode = (await searchParams).mode === "checkin" ? "checkin" : "scan";
  return (
    <>
      <IdleLock minutes={IDLE_MINUTES} />
      <div className="kasir-bar">
        <div className="wrap flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
          <p className="text-sm">
            <b className="font-semibold">{shift.staff.name}</b>
            <span className="label ml-2">Kasir · {place}</span>
          </p>
          <form action={endShift}>
            <button className="btn btn-outline !min-h-10 !w-auto px-5">Kunci / ganti pengguna</button>
          </form>
        </div>
        <nav aria-label="Mode kasir" className="wrap flex gap-6">
          {[["scan", "Scan member"], ["checkin", "Check-in event"]].map(([key, label]) => (
            <Link key={key} href={key === "scan" ? "/kasir" : "/kasir?mode=checkin"} aria-current={mode === key ? "page" : undefined}
              className="-mb-px flex h-12 items-center border-b-2 border-transparent font-mono text-[12px] uppercase tracking-[.06em] text-on-surface-variant aria-[current=page]:border-terracotta aria-[current=page]:text-on-surface">
              {label}
            </Link>
          ))}
        </nav>
      </div>
      <div className="wrap max-w-[1200px] pb-16 pt-6 md:pt-10">
        {mode === "scan"
          ? <Scanner outletId={device.outlet_id} outletName={device.outlets.name}
              api={{ lookupQr, lookupCode, claim, visit, startPairing, pollPairing, stopPairing }} />
          : <CheckIn events={await openEvents([device.outlet_id])} api={{ lookup: checkinLookup, confirm: checkinConfirm }} />}
      </div>
    </>
  );
}
