// Aturan akses admin ke data member (dipakai halaman dan server action).
// Member adalah akun global: semua admin boleh mencari, melihat, meng-assign
// paket outletnya sendiri, dan mengirim ulang undangan yang belum diaktivasi.
// Tindakan sensitif (reset PIN, ekspor) tetap hanya untuk outlet yang
// mengundang, atau superadmin.

type Actor = { role: "superadmin" | "admin" | "staff"; outlet_id: string | null };

export function canViewMember(actor: Actor) {
  return actor.role === "superadmin" || (actor.role === "admin" && !!actor.outlet_id);
}

export function canManageMember(actor: Actor, invitedOutletId: string) {
  return actor.role === "superadmin" || (actor.role === "admin" && !!actor.outlet_id && actor.outlet_id === invitedOutletId);
}

// Rincian pembayaran sebuah paket hanya untuk outlet yang meng-assign-nya.
export function canSeePayment(actor: Actor, assignedOutletId: string | null) {
  return actor.role === "superadmin" || (!!actor.outlet_id && actor.outlet_id === assignedOutletId);
}
