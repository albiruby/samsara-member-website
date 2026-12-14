import "server-only";

// Fungsi purge_* di database menolak penghapusan dengan RAISE EXCEPTION
// berawalan "PURGE: ". Teruskan kalimatnya ke admin supaya jelas kenapa data
// harus diarsipkan/dinonaktifkan, bukan dihapus.
export function purgeError(error: { message: string } | null, fallback: string): string | null {
  if (!error) return null;
  const m = error.message.match(/PURGE:\s*(.+)/);
  if (m) return m[1];
  console.error(fallback, error);
  return fallback;
}
