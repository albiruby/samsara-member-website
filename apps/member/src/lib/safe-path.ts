// Link di notifikasi (inbox & push) hanya boleh path internal aplikasi ini.
// Browser membaca "//host" dan "/\host" sebagai alamat luar, jadi keduanya ditolak,
// begitu juga spasi dan karakter kontrol.
export function isSafeInternalPath(path: string | null | undefined): path is string {
  return typeof path === "string" && path.length <= 500 && /^\/(?![/\\])[^\s\x00-\x1f\\]*$/.test(path);
}

export const safeInternalPath = (path: string | null | undefined, fallback: string) =>
  isSafeInternalPath(path) ? path : fallback;
