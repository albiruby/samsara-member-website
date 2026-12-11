/** true hanya saat `pnpm dev`. Dipakai halaman server untuk memutuskan apakah tombol akun uji dirender. */
export const IS_DEV = process.env.NODE_ENV === "development";
