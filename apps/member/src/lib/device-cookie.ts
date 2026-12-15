// Nama dan opsi cookie perangkat kasir. Dipisah dari lib/device supaya proxy
// bisa memperpanjang cookie tanpa ikut memuat kode server.
export const DEVICE_COOKIE = "samsara_kasir";

export const deviceCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: 400 * 86400, // batas maksimum browser; diperpanjang setiap layar kasir dibuka
});
