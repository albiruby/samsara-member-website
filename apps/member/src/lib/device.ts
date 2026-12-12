import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { cache } from "react";
import type { Staff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";

// Perangkat kasir (tablet outlet). Didaftarkan admin; identitasnya cookie
// httpOnly "<deviceId>.<secret>", database hanya menyimpan sha256(secret).
export const DEVICE_COOKIE = "samsara_kasir";
export const SHIFT_HOURS = 12;
export const IDLE_MINUTES = 5;

export type Device = { id: string; outlet_id: string; label: string; outlets: { name: string; city: string | null } };
export type Shift = { id: string; startedAt: string; staff: Staff };

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export function newDeviceSecret() {
  const secret = randomBytes(32).toString("base64url");
  return { secret, hash: sha(secret) };
}

export async function setDeviceCookie(id: string, secret: string) {
  (await cookies()).set(DEVICE_COOKIE, `${id}.${secret}`, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/",
    maxAge: 400 * 86400, // batas maksimum browser; daftar ulang kalau cookie hilang
  });
}

export async function clearDeviceCookie() {
  (await cookies()).delete(DEVICE_COOKIE);
}

// Perangkat yang terdaftar di browser ini (atau null).
export const currentDevice = cache(async (): Promise<Device | null> => {
  const raw = (await cookies()).get(DEVICE_COOKIE)?.value ?? "";
  const [id, secret] = raw.split(".");
  if (!id || !secret || !/^[0-9a-f-]{36}$/.test(id)) return null;
  const { data } = await adminClient().from("outlet_devices")
    .select("id, outlet_id, label, device_secret_hash, revoked_at, outlets(name, city, status)").eq("id", id).maybeSingle();
  if (!data || data.revoked_at) return null;
  const a = Buffer.from(sha(secret)), b = Buffer.from(data.device_secret_hash);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const outlet = data.outlets as unknown as { name: string; city: string | null; status: string } | null;
  if (!outlet || outlet.status === "inactive") return null;
  return { id: data.id, outlet_id: data.outlet_id, label: data.label, outlets: { name: outlet.name, city: outlet.city } };
});

// Shift yang sedang berjalan di perangkat ini. Shift lewat 12 jam atau milik
// akun yang sudah dinonaktifkan otomatis diakhiri.
export const currentShift = cache(async (): Promise<{ device: Device; shift: Shift | null } | null> => {
  const device = await currentDevice();
  if (!device) return null;
  const db = adminClient();
  const { data } = await db.from("device_shifts")
    .select("id, started_at, staff_accounts(id, name, email, role, outlet_id, mfa_required, status, outlets(name, city))")
    .eq("device_id", device.id).is("ended_at", null).maybeSingle();
  if (!data) return { device, shift: null };
  const staff = data.staff_accounts as unknown as (Staff & { status: string }) | null;
  const stale = Date.parse(data.started_at) < Date.now() - SHIFT_HOURS * 3600e3;
  if (!staff || staff.status !== "active" || stale || staff.outlet_id !== device.outlet_id) {
    await db.from("device_shifts").update({ ended_at: new Date().toISOString() }).eq("id", data.id);
    return { device, shift: null };
  }
  return { device, shift: { id: data.id, startedAt: data.started_at, staff } };
});

export async function touchDevice(id: string) {
  await adminClient().from("outlet_devices").update({ last_seen_at: new Date().toISOString() }).eq("id", id);
}

// Shift yang dimulai sebelum waktu ini sudah dianggap berakhir.
export const shiftCutoff = () => new Date(Date.now() - SHIFT_HOURS * 3600e3).toISOString();
