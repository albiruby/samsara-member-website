// Membaca isi QR / link undangan yang discan di halaman masuk.
// Hanya token yang diambil dari URL, jadi QR yang berisi domain lain tetap
// dibuka lewat situs ini (bukan dialihkan ke domain asing).

const TOKEN = "[A-Za-z0-9_-]{20,64}";

function pathFromUrlPath(pathname: string): string | null {
  const m = new RegExp(`^/u/(${TOKEN})/?$`).exec(pathname);
  return m ? `/u/${m[1]}` : null;
}

export function invitePathFromScan(text: string): string | null {
  const raw = text.trim();
  if (!raw) return null;

  try {
    const url = new URL(raw);
    if (url.protocol === "http:" || url.protocol === "https:") return pathFromUrlPath(url.pathname);
  } catch {
    // Bukan URL utuh — mungkin pesan yang disalin dari WhatsApp.
  }

  const m = new RegExp(`/u/(${TOKEN})(?![A-Za-z0-9_-])(?!/[A-Za-z0-9_-])`).exec(raw);
  return m ? `/u/${m[1]}` : null;
}
