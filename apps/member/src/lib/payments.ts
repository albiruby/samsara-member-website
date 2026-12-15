// Label cara bayar dan status pembayaran, dipakai halaman Pembayaran dan ekspor CSV.
export const PAYMENT_METHOD: Record<string, string> = { cash: "Tunai", qris: "QRIS", card: "Kartu", bank_transfer: "Transfer", complimentary: "Komplimen", gateway: "Online" };
export const PAYMENT_STATUS: Record<string, string> = { paid: "Lunas", awaiting_verification: "Menunggu verifikasi", verified: "Terverifikasi", rejected: "Ditolak", refunded: "Dikembalikan" };
