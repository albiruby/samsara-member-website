"use server";

import { canManageOutlet, requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { createPairing, takePayload, type PairingLink } from "@/lib/scan-pairing";

export type StartPairingResult = { pairing?: PairingLink; error?: string };

// Desktop menampilkan QR pairing; hanya akun tim yang boleh punya outlet itu.
export async function startPairing(outletId: string): Promise<StartPairingResult> {
  const staff = await requireStaff(["superadmin"]);
  if (!canManageOutlet(staff, outletId)) return { error: "Outlet tidak sesuai akunmu." };
  const { data: outlet } = await adminClient().from("outlets")
    .select("id").eq("id", outletId).eq("status", "active").maybeSingle();
  if (!outlet) return { error: "Outlet tidak aktif." };
  try {
    return { pairing: await createPairing(staff.id, outletId) };
  } catch {
    return { error: "QR scan HP belum bisa dibuat. Coba lagi." };
  }
}

// Dipanggil berkala selama dialog terbuka. Payload diambil atomik, jadi tidak
// ada QR yang diproses dua kali.
export async function pollPairing(id: string): Promise<{ payload?: string }> {
  const staff = await requireStaff(["superadmin"]);
  const { data } = await adminClient().from("scan_pairings")
    .select("id, staff_id, expires_at, revoked_at").eq("id", id).maybeSingle();
  if (!data || data.staff_id !== staff.id) return {};
  if (data.revoked_at || Date.parse(data.expires_at) <= Date.now()) return {};
  const payload = await takePayload(data.id);
  return payload ? { payload } : {};
}

export async function stopPairing(id: string) {
  const staff = await requireStaff(["superadmin"]);
  await adminClient().from("scan_pairings").update({ revoked_at: new Date().toISOString() })
    .eq("id", id).eq("staff_id", staff.id).is("revoked_at", null);
}
