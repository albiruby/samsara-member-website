// Bahasa manusia untuk kode aksi di log audit (contoh: "package.create" jadi "Membuat paket baru").
export const AUDIT_GROUPS: Record<string, string> = {
  member: "Member", assignment: "Paket member", payment: "Pembayaran", staff: "Tim", package: "Paket",
  event: "Event", announcement: "Pengumuman", device: "Perangkat", outlet: "Outlet", settings: "Pengaturan",
  holiday: "Libur", feedback: "Masukan", export: "Ekspor", report: "Ekspor laporan", pin: "Reset PIN", menu: "Menu", usage: "Klaim",
};

const LABELS: Record<string, string> = {
  "export.csv": "Mengunduh daftar CSV",
  "assignment.create": "Meng-assign paket ke member", "assignment.end": "Mengakhiri paket member", "assignment.cancel": "Membatalkan paket member",
  "package.create": "Membuat paket baru", "package.publish": "Menerbitkan paket", "package.discard_draft": "Membuang draf paket",
  "package.delete_draft": "Menghapus draf paket", "package.archive": "Mengarsipkan paket", "package.unarchive": "Mengaktifkan kembali paket",
  "package.image": "Mengubah gambar paket", "package.duplicate": "Menduplikat paket",
  "member.invite": "Mengundang member", "member.invite_reissue": "Membuat ulang link undangan",
  "staff.activate": "Mengaktifkan akun tim", "staff.mfa_enroll": "Mendaftarkan verifikasi dua langkah",
  "menu.create": "Menambah menu baru", "menu.update": "Mengubah menu", "menu.activate": "Mengaktifkan menu", "menu.deactivate": "Menonaktifkan menu",
  "settings.notif_templates": "Memperbarui template notifikasi", "settings.texts": "Memperbarui teks member", "settings.privacy": "Memperbarui kebijakan privasi",
  "payment.verify": "Memverifikasi pembayaran", "usage.cancel": "Membatalkan klaim",
  "announcement.create": "Membuat pengumuman", "announcement.publish": "Menerbitkan pengumuman",
  "holiday.add": "Menambah hari libur", "holiday.remove": "Menghapus hari libur",
};

const VERBS: Record<string, string> = {
  create: "Membuat", update: "Memperbarui", delete: "Menghapus", publish: "Menerbitkan", activate: "Mengaktifkan", deactivate: "Menonaktifkan",
  cancel: "Membatalkan", archive: "Mengarsipkan", verify: "Memverifikasi", invite: "Mengundang", add: "Menambah", remove: "Menghapus", end: "Mengakhiri", reset: "Mengatur ulang",
};

export const group = (action: string) => action.split(".")[0] ?? action;

export function actionLabel(action: string) {
  if (LABELS[action]) return LABELS[action];
  const [g, ...rest] = action.split(".");
  const verb = VERBS[rest.join(".").split("_")[0] ?? ""];
  const what = (AUDIT_GROUPS[g] ?? g).toLowerCase();
  return verb ? `${verb} ${what}` : action;
}

// Hijau = menambah/menerbitkan, merah = menghapus/membatalkan, abu-abu = lainnya.
export function actionTone(action: string): "good" | "bad" | "plain" {
  const verb = action.split(".").slice(1).join(".");
  if (/(^|_)(delete|discard|cancel|deactivate|remove|revoke|end)(_|$)/.test(verb) || (/archive/.test(verb) && !/unarchive/.test(verb))) return "bad";
  if (/(^|_)(create|publish|activate|verify|invite|enroll|unarchive|duplicate|add)(_|$)|^mfa_enroll$/.test(verb)) return "good";
  return "plain";
}

// Aksi sensitif: menghapus, membatalkan, mengarsipkan, mengunduh data, memverifikasi uang, atau mengubah akses.
export const SENSITIVE_SUFFIXES = ["delete", "delete_draft", "discard_draft", "cancel", "archive", "csv", "verify", "reset", "revoke", "end", "invite_reissue", "deactivate", "remove"];

const humanKey = (k: string) => { const t = k.replace(/_/g, " "); return t.charAt(0).toUpperCase() + t.slice(1); };

// Ringkasan isi perubahan (maks. 8 isian) untuk panel detail.
export function summarize(data: unknown): [string, string][] {
  if (!data || typeof data !== "object" || Array.isArray(data)) return [];
  return Object.entries(data as Record<string, unknown>).slice(0, 8).map(([k, v]) => {
    const text = v === null ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v);
    return [humanKey(k), text.length > 70 ? `${text.slice(0, 70)}…` : text];
  });
}

// Pencarian memakai bahasa manusia: "paket" menemukan "package.create" lewat labelnya.
export function matchActions(q: string): { exact: string[]; groups: string[] } {
  const t = q.toLowerCase();
  return {
    exact: Object.entries(LABELS).filter(([, label]) => label.toLowerCase().includes(t)).map(([a]) => a),
    groups: Object.entries(AUDIT_GROUPS).filter(([, label]) => label.toLowerCase().includes(t)).map(([k]) => k),
  };
}
