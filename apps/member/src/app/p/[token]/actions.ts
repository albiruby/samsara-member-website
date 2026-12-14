"use server";

import { pairingByToken, submitScan } from "@/lib/scan-pairing";

// Dipanggil dari HP tanpa login. Token pairing hanya boleh mengirim isi QR;
// tidak ada data member yang dikembalikan ke HP.
export async function sendScan(token: string, text: string): Promise<{ ok: boolean; error?: string }> {
  const pairing = await pairingByToken(String(token));
  if (!pairing) {
    return { ok: false, error: "Tautan scan sudah berakhir. Minta admin menampilkan QR baru di desktop." };
  }
  return submitScan(pairing, String(text));
}
