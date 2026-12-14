import "server-only";
import { parseQr } from "@/lib/qr";
import { qrDataUrl, siteOrigin } from "@/lib/links";
import { adminClient } from "@/lib/supabase/admin";
import { hashToken, newToken } from "@/lib/tokens";

// Pairing kamera HP: desktop menampilkan QR, HP memindai QR member lalu
// mengirim isinya. Token hanya berlaku singkat dan tidak memberi akses data.
export const PAIRING_MINUTES = 10;
const MAX_PENDING = 5;
const MAX_PER_MINUTE = 20;

export type PairingLink = { id: string; url: string; qr: string; expiresAt: string };
export type PairingRow = {
  id: string;
  outlet_id: string;
  expires_at: string;
  revoked_at: string | null;
  outlet_name: string | null;
};

export async function createPairing(staffId: string, outletId: string): Promise<PairingLink> {
  const db = adminClient();
  // Satu pairing aktif per akun; QR lama di dialog lain langsung mati.
  await db.from("scan_pairings").update({ revoked_at: new Date().toISOString() })
    .eq("staff_id", staffId).is("revoked_at", null);

  const { token, hash } = newToken();
  const expiresAt = new Date(Date.now() + PAIRING_MINUTES * 60_000).toISOString();
  const { data, error } = await db.from("scan_pairings")
    .insert({ staff_id: staffId, outlet_id: outletId, token_hash: hash, expires_at: expiresAt })
    .select("id").single();
  if (error || !data) {
    console.error("buat pairing scan gagal", error);
    throw new Error("pairing gagal dibuat");
  }
  const url = `${await siteOrigin()}/p/${token}`;
  return { id: data.id, url, qr: await qrDataUrl(url), expiresAt };
}

export async function pairingByToken(token: string): Promise<PairingRow | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const { data } = await adminClient().from("scan_pairings")
    .select("id, outlet_id, expires_at, revoked_at, outlets(name)")
    .eq("token_hash", hashToken(token))
    .maybeSingle();
  if (!data || data.revoked_at || Date.parse(data.expires_at) <= Date.now()) return null;
  const outlet = data.outlets as unknown as { name: string } | null;
  return { ...data, outlet_name: outlet?.name ?? null };
}

export async function submitScan(pairing: PairingRow, text: string): Promise<{ ok: boolean; error?: string }> {
  const raw = text.trim();
  if (!raw || raw.length > 1024 || !parseQr(raw)) {
    return { ok: false, error: "QR ini bukan kartu member Samsara. Coba QR di halaman kartu member." };
  }

  const db = adminClient();
  const { data: outlet } = await db.from("outlets").select("status").eq("id", pairing.outlet_id).maybeSingle();
  if (outlet?.status !== "active") return { ok: false, error: "Outlet sedang tidak aktif." };

  // Desktop memproses satu per satu; antrean panjang hanya menunda QR basi.
  const { count: pending } = await db.from("scan_pairing_payloads")
    .select("id", { count: "exact", head: true })
    .eq("pairing_id", pairing.id).is("consumed_at", null);
  if ((pending ?? 0) >= MAX_PENDING) {
    return { ok: false, error: "Desktop belum memproses scan sebelumnya. Tunggu sebentar." };
  }

  const since = new Date(Date.now() - 60_000).toISOString();
  const { count: recent } = await db.from("scan_pairing_payloads")
    .select("id", { count: "exact", head: true })
    .eq("pairing_id", pairing.id).gte("created_at", since);
  if ((recent ?? 0) >= MAX_PER_MINUTE) return { ok: false, error: "Terlalu banyak scan. Tunggu sebentar." };

  const { error } = await db.from("scan_pairing_payloads").insert({ pairing_id: pairing.id, payload: raw });
  if (error) {
    console.error("simpan payload scan gagal", error);
    return { ok: false, error: "Scan belum terkirim. Coba lagi." };
  }
  return { ok: true };
}

export async function takePayload(pairingId: string): Promise<string | null> {
  const { data, error } = await adminClient().rpc("take_scan_payload", { p_pairing: pairingId });
  if (error) {
    console.error("ambil payload scan gagal", error);
    return null;
  }
  return typeof data === "string" && data ? data : null;
}
