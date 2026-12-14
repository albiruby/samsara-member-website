import "server-only";
import { cookies } from "next/headers";
import { hashRecoveryCode, newRecoveryCodes } from "@/lib/member-auth";
import { MFA_COOKIE, SEAL_TTL_MS, seal, unseal } from "@/lib/sealed";
import { adminClient } from "@/lib/supabase/admin";

// Kode pemulihan: set lama (yang belum terpakai) dihapus, 10 kode baru dibuat.
// Kode asli hanya dikembalikan sekali untuk ditampilkan ke pemilik akun.
export async function issueRecoveryCodes(staffId: string): Promise<string[]> {
  const { codes, hashes } = newRecoveryCodes();
  const db = adminClient();
  await db.from("staff_recovery_codes").delete().eq("staff_id", staffId).is("used_at", null);
  const { error } = await db
    .from("staff_recovery_codes")
    .insert(hashes.map((code_hash) => ({ staff_id: staffId, code_hash })));
  if (error) throw error;
  return codes;
}

// Sekali pakai. Dua permintaan bersamaan hanya satu yang berhasil menandai.
export async function consumeRecoveryCode(staffId: string, raw: string): Promise<boolean> {
  const db = adminClient();
  const { data } = await db.from("staff_recovery_codes")
    .select("id").eq("staff_id", staffId).eq("code_hash", hashRecoveryCode(raw)).is("used_at", null).maybeSingle();
  if (!data) return false;
  const { data: used } = await db.from("staff_recovery_codes")
    .update({ used_at: new Date().toISOString() }).eq("id", data.id).is("used_at", null).select("id");
  return !!used?.length;
}

export async function unusedRecoveryCodes(staffId: string): Promise<number> {
  const { count } = await adminClient().from("staff_recovery_codes")
    .select("id", { count: "exact", head: true }).eq("staff_id", staffId).is("used_at", null);
  return count ?? 0;
}

type Kind = keyof typeof MFA_COOKIE;

export async function setSealedCookie(kind: Kind, data: Record<string, unknown>) {
  const jar = await cookies();
  jar.set(MFA_COOKIE[kind].name, seal({ ...data, exp: Date.now() + SEAL_TTL_MS }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: MFA_COOKIE[kind].path,
    maxAge: SEAL_TTL_MS / 1000,
  });
}

export async function readSealedCookie<T>(kind: Kind) {
  const jar = await cookies();
  return unseal<T>(jar.get(MFA_COOKIE[kind].name)?.value);
}

export async function clearSealedCookie(kind: Kind) {
  const jar = await cookies();
  jar.set(MFA_COOKIE[kind].name, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: MFA_COOKIE[kind].path,
    maxAge: 0,
  });
}
