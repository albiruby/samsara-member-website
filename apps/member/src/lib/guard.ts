import "server-only";
import { clientIp } from "@/lib/ratelimit";
import { adminClient } from "@/lib/supabase/admin";

// Penguncian login bersama untuk member (nomor HP) dan akun tim (email):
// Sesuai brief: 5 salah -> dikunci sementara 15 menit, lalu boleh mencoba lagi.
// (Kunci permanen lama, hard_locked_at, tidak dibuat lagi; yang sudah ada tetap bisa dibuka admin.)
const MAX_FAILS = 5;
export const SOFT_LOCK_MINUTES = 15;

type Kind = "member" | "staff" | "totp";
export type GuardStatus = { locked: false } | { locked: true; hard: boolean; minutes: number };

export async function guardStatus(kind: Kind, identifier: string): Promise<GuardStatus> {
  const { data } = await adminClient()
    .from("login_guards")
    .select("locked_until, hard_locked_at")
    .eq("subject_kind", kind)
    .eq("identifier", identifier)
    .maybeSingle();
  if (data?.hard_locked_at) return { locked: true, hard: true, minutes: 0 };
  if (data?.locked_until && new Date(data.locked_until) > new Date()) {
    return { locked: true, hard: false, minutes: Math.ceil((new Date(data.locked_until).getTime() - Date.now()) / 60000) };
  }
  return { locked: false };
}

// Membuka kunci (setelah reset PIN / password oleh admin).
export async function clearGuard(kind: Kind, identifier: string) {
  await adminClient().from("login_guards").delete().eq("subject_kind", kind).eq("identifier", identifier);
}

// Mencatat hasil percobaan. Mengembalikan sisa percobaan, atau status kunci baru.
export async function recordAttempt(kind: Kind, identifier: string, success: boolean):
  Promise<{ left: number } | GuardStatus> {
  const db = adminClient();
  await db.from("login_attempts").insert({ subject_kind: kind, identifier, ip: await clientIp(), success });
  const now = new Date().toISOString();

  if (success) {
    await db.from("login_guards").upsert({ subject_kind: kind, identifier, failed_count: 0, locked_until: null, updated_at: now });
    return { left: MAX_FAILS };
  }

  const { data: g } = await db
    .from("login_guards")
    .select("failed_count")
    .eq("subject_kind", kind)
    .eq("identifier", identifier)
    .maybeSingle();
  const fails = (g?.failed_count ?? 0) + 1;
  if (fails < MAX_FAILS) {
    await db.from("login_guards").upsert({ subject_kind: kind, identifier, failed_count: fails, updated_at: now });
    return { left: MAX_FAILS - fails };
  }
  await db.from("login_guards").upsert({
    subject_kind: kind, identifier, failed_count: 0, updated_at: now,
    locked_until: new Date(Date.now() + SOFT_LOCK_MINUTES * 60000).toISOString(),
  });
  return { locked: true, hard: false, minutes: SOFT_LOCK_MINUTES };
}
