// Nomor HP Indonesia disimpan dalam format E.164: +628xxxxxxxxx.
// Menerima "0812...", "62812...", "+62 812-...", "812...".
export function normalizePhone(input: string): string | null {
  let digits = String(input ?? "").replace(/\D/g, "");
  if (digits.startsWith("0")) digits = "62" + digits.slice(1);
  else if (digits.startsWith("8")) digits = "62" + digits;
  if (!/^628\d{7,11}$/.test(digits)) return null;
  return "+" + digits;
}

// "+6281234564410" -> "0812-3456-4410" untuk tampilan.
export function formatPhone(e164: string): string {
  const local = "0" + e164.replace(/^\+62/, "");
  return local.replace(/^(\d{4})(\d{4})(\d+)$/, "$1-$2-$3");
}
