"use server";

import { redirect } from "next/navigation";
import { shiftActor } from "@/lib/actor";
import { checkinConfirmAs, checkinLookupAs, type CheckinDone, type CheckinLookup } from "@/lib/checkin";
import { currentDevice, currentShift, touchDevice } from "@/lib/device";
import { guardStatus, recordAttempt } from "@/lib/guard";
import { IP_BLOCKED_MSG, ipBlocked } from "@/lib/ratelimit";
import { EXPIRED, claimAs, lookupCodeAs, lookupQrAs, time, visitAs, type ClaimResult, type LookupResult } from "@/lib/scan-actions";
import { verifyStaffPin } from "@/lib/staff-pin";
import { adminClient } from "@/lib/supabase/admin";
import { createPairing, takePayload, type PairingLink } from "@/lib/scan-pairing";

export type ShiftState = { error?: string };

const LOCKED = "Layar kasir terkunci. Masuk lagi dengan PIN.";

// Mulai shift: pilih nama + PIN 6 angka. Shift lama di perangkat ini diakhiri.
export async function startShift(_: ShiftState, form: FormData): Promise<ShiftState> {
  const device = await currentDevice();
  if (!device) return { error: "Perangkat ini belum terdaftar." };
  if (await ipBlocked()) return { error: IP_BLOCKED_MSG };
  const staffId = String(form.get("staff") ?? "");
  const pin = String(form.get("pin") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(staffId)) return { error: "Pilih nama kamu." };
  if (!/^\d{6}$/.test(pin)) return { error: "PIN 6 angka." };

  const db = adminClient();
  const { data: staff } = await db.from("staff_accounts").select("id, role, switch_pin_hash")
    .eq("id", staffId).eq("outlet_id", device.outlet_id).eq("status", "active").maybeSingle();
  if (!staff) return { error: "Akun ini belum punya PIN kasir. Minta admin outlet atau superadmin mengaturnya di menu Tim." };
  // PIN staff diatur admin outlet atau superadmin; PIN admin outlet hanya oleh superadmin.
  const who = staff.role === "staff" ? "admin outlet atau superadmin" : "superadmin";
  if (!staff.switch_pin_hash) return { error: `Akun ini belum punya PIN kasir. Minta ${who} mengaturnya di menu Tim.` };

  const key = `pin:${staff.id}`;
  const status = await guardStatus("staff", key);
  if (status.locked) return { error: status.hard ? `PIN terkunci. Minta ${who} membuka kunci di menu Tim.` : `Terlalu banyak PIN salah. Coba lagi dalam ${status.minutes} menit.` };

  const ok = verifyStaffPin(pin, staff.switch_pin_hash);
  const result = await recordAttempt("staff", key, ok);
  if (!ok) {
    if ("locked" in result && result.locked) return { error: result.hard ? `PIN terkunci. Minta ${who} membuka kunci di menu Tim.` : `Terlalu banyak PIN salah. Coba lagi dalam ${result.minutes} menit.` };
    return { error: `PIN salah. Sisa ${"left" in result ? result.left : 0} percobaan.` };
  }

  const now = new Date().toISOString();
  await db.from("device_shifts").update({ ended_at: now }).eq("device_id", device.id).is("ended_at", null);
  const { error } = await db.from("device_shifts").insert({ device_id: device.id, staff_id: staff.id });
  if (error) { console.error("mulai shift gagal", error); return { error: "Shift belum bisa dimulai. Coba lagi." }; }
  await touchDevice(device.id);
  redirect("/kasir");
}

// Kunci layar / ganti pengguna / otomatis setelah IDLE_MINUTES (15 menit) tidak dipakai.
export async function endShift() {
  const state = await currentShift();
  if (state?.shift) await adminClient().from("device_shifts").update({ ended_at: new Date().toISOString() }).eq("id", state.shift.id);
  redirect("/kasir");
}

// Scan dari perangkat kasir: pelaku = pemegang shift, outlet = outlet perangkat.
export async function lookupQr(outletId: string, text: string): Promise<LookupResult> {
  const actor = await shiftActor();
  return actor ? lookupQrAs(actor, String(outletId), text) : { error: LOCKED };
}
export async function lookupCode(outletId: string, phone: string, code: string): Promise<LookupResult> {
  const actor = await shiftActor();
  return actor ? lookupCodeAs(actor, String(outletId), phone, code) : { error: LOCKED };
}
export async function claim(session: string, assignmentId: string, blockId: string, menuId: string): Promise<ClaimResult> {
  const actor = await shiftActor();
  return actor ? claimAs(actor, session, assignmentId, blockId, menuId) : { ...EXPIRED, detail: LOCKED, time: time() };
}
export async function visit(session: string, assignmentId: string, receipt: string, amount: string): Promise<ClaimResult> {
  const actor = await shiftActor();
  return actor ? visitAs(actor, session, assignmentId, receipt, amount) : { ...EXPIRED, detail: LOCKED, time: time() };
}

export async function checkinLookup(eventId: string, input: { qr?: string; phone?: string; code?: string }): Promise<CheckinLookup> {
  const actor = await shiftActor();
  return actor ? checkinLookupAs(actor, eventId, input) : { error: LOCKED };
}
export async function checkinConfirm(session: string, guests: number): Promise<CheckinDone> {
  const actor = await shiftActor();
  return actor ? checkinConfirmAs(actor, session, guests) : { ok: false, error: LOCKED };
}

// Pairing kamera HP dari layar kasir. HP hanya mengirim isi QR; klaim tetap
// dicatat atas nama pemegang shift di perangkat ini.
export async function startPairing(): Promise<{ pairing?: PairingLink; error?: string }> {
  const state = await currentShift();
  if (!state?.shift) return { error: LOCKED };
  try {
    return { pairing: await createPairing(state.shift.staff.id, state.device.outlet_id) };
  } catch {
    return { error: "QR scan HP belum bisa dibuat. Coba lagi." };
  }
}

export async function pollPairing(id: string): Promise<{ payload?: string }> {
  const state = await currentShift();
  if (!state?.shift) return {};
  const { data } = await adminClient().from("scan_pairings")
    .select("id, staff_id, expires_at, revoked_at").eq("id", id).maybeSingle();
  if (!data || data.staff_id !== state.shift.staff.id) return {};
  if (data.revoked_at || Date.parse(data.expires_at) <= Date.now()) return {};
  const payload = await takePayload(data.id);
  return payload ? { payload } : {};
}

export async function stopPairing(id: string) {
  const state = await currentShift();
  if (!state?.shift) return;
  await adminClient().from("scan_pairings").update({ revoked_at: new Date().toISOString() })
    .eq("id", id).eq("staff_id", state.shift.staff.id).is("revoked_at", null);
}
