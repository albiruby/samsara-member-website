const SEQUENCES = ["0123456789", "9876543210"];

// PIN 6 digit. Tolak angka kembar dan urutan (123456, 654321, ...).
export function pinProblem(pin: string, repeat: string): string | null {
  if (!/^\d{6}$/.test(pin)) return "PIN harus 6 angka.";
  if (/^(\d)\1{5}$/.test(pin) || SEQUENCES.some((s) => s.includes(pin))) {
    return "PIN terlalu mudah ditebak. Pilih kombinasi lain.";
  }
  if (pin !== repeat) return "PIN yang diulang tidak sama.";
  return null;
}
