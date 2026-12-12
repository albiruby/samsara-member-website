const SEQUENCES = ["0123456789", "9876543210"];

// Bentuk 6 angka dari tanggal lahir yang sering dipakai sebagai PIN.
function birthPins(birth: string | null | undefined): string[] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birth ?? "");
  if (!m) return [];
  const [, y, mo, d] = m;
  const yy = y.slice(2);
  return [d + mo + yy, yy + mo + d, mo + d + yy];
}

// PIN 6 digit. Tolak angka kembar, urutan (123456, 654321, ...), dan tanggal lahir.
export function pinProblem(pin: string, repeat: string, birthDate?: string | null): string | null {
  if (!/^\d{6}$/.test(pin)) return "PIN harus 6 angka.";
  if (/^(\d)\1{5}$/.test(pin) || SEQUENCES.some((s) => s.includes(pin))) {
    return "PIN terlalu mudah ditebak. Pilih kombinasi lain.";
  }
  if (birthPins(birthDate).includes(pin)) return "Jangan pakai tanggal lahir sebagai PIN.";
  if (pin !== repeat) return "PIN yang diulang tidak sama.";
  return null;
}
