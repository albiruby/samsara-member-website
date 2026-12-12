import "server-only";
import { headers } from "next/headers";
import { adminClient } from "@/lib/supabase/admin";

// Batas per IP: maks. 20 percobaan GAGAL per jam (login member, login tim,
// nomor HP di link undangan/reset, PIN staff di perangkat kasir). Yang
// berhasil tidak dihitung, supaya banyak member di Wi-Fi outlet tidak terblokir.
export const IP_FAILS_PER_HOUR = 20;
export const IP_BLOCKED_MSG = "Terlalu banyak percobaan gagal dari jaringan ini. Coba lagi dalam 1 jam.";

export async function clientIp(): Promise<string | null> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
}

export async function ipBlocked(): Promise<boolean> {
  const ip = await clientIp();
  if (!ip) return false;
  const { count } = await adminClient().from("login_attempts")
    .select("id", { count: "exact", head: true })
    .eq("ip", ip).eq("success", false)
    .gte("created_at", new Date(Date.now() - 3600e3).toISOString());
  return (count ?? 0) >= IP_FAILS_PER_HOUR;
}

// Untuk percobaan yang tidak lewat login_guards (nomor HP di link undangan, dsb.).
export async function logAttempt(kind: string, identifier: string, success: boolean) {
  await adminClient().from("login_attempts").insert({ subject_kind: kind, identifier, ip: await clientIp(), success });
}
