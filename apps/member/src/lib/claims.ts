// Kode alasan dari claim_benefit / pemeriksaan QR, dengan kalimat untuk staff.
export const REJECT_MESSAGE: Record<string, string> = {
  QR_INVALID: "QR tidak dikenal. Pastikan member membuka QR dari aplikasi Samsara.",
  QR_EXPIRED: "QR kedaluwarsa. Minta member menunjukkan QR langsung dari aplikasi, bukan tangkapan layar.",
  QR_REUSED: "QR ini sudah dipakai. Tunggu QR di HP member berganti, lalu scan lagi.",
  CODE_WRONG: "Nomor HP atau kode tidak cocok. Kode berganti tiap 30 detik.",
  CODE_LOCKED: "Terlalu banyak kode salah untuk nomor ini. Tunggu 10 menit atau scan QR.",
  MEMBER_BLOCKED: "Akun member diblokir. Hubungi admin outlet.",
  MEMBERSHIP_EXPIRED: "Keanggotaan member sudah berakhir.",
  NOT_COVERED: "Benefit ini bukan bagian paket member.",
  OUTLET_NOT_COVERED: "Paket ini tidak berlaku di outlet ini.",
  NOT_STARTED: "Paket belum mulai berlaku.",
  EXPIRED: "Masa paket sudah habis.",
  CANCELLED: "Paket ini sudah dibatalkan.",
  ENDED: "Paket ini sudah diakhiri admin.",
  MENU_NOT_INCLUDED: "Menu ini tidak termasuk paket.",
  NOT_ALLOWED_DAY: "Paket tidak bisa diklaim hari ini.",
  HOLIDAY: "Paket tidak berlaku di hari libur nasional.",
  OUTSIDE_HOURS: "Di luar jam klaim paket.",
  DAILY_LIMIT: "Kuota hari ini sudah habis.",
  TOTAL_LIMIT: "Kuota paket sudah habis.",
};

// Kalimat batas harian menyebut jam klaim sebelumnya, kalau diketahui ("09.12").
export const dailyLimitMessage = (claimedAt: string | null | undefined) =>
  claimedAt ? `Sudah klaim hari ini pukul ${claimedAt}.` : REJECT_MESSAGE.DAILY_LIMIT;

export const rejectMessage = (code: string | null | undefined) =>
  (code && REJECT_MESSAGE[code]) || "Klaim ditolak.";
