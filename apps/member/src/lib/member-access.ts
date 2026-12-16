// Aturan akses admin ke data member (dipakai halaman dan server action).
// Member adalah akun global: semua admin boleh mencari, melihat, meng-assign
// paket outletnya sendiri, dan mengirim ulang undangan yang belum diaktivasi.
// Reset PIN boleh oleh outlet pengundang dan outlet yang sedang memberi paket
// aktif ke member itu (member sering datang ke outlet tempat paketnya). Ekspor
// tetap hanya untuk outlet pengundang atau superadmin.

type Actor = { role: "superadmin" | "admin" | "staff"; outlet_id: string | null };

export function canViewMember(actor: Actor) {
  return actor.role === "superadmin" || (actor.role === "admin" && !!actor.outlet_id);
}

export function canManageMember(actor: Actor, invitedOutletId: string) {
  return actor.role === "superadmin" || (actor.role === "admin" && !!actor.outlet_id && actor.outlet_id === invitedOutletId);
}

// activeOutletIds: assigned_outlet_id dari paket berstatus "active" milik member.
export function canResetPin(actor: Actor, invitedOutletId: string, activeOutletIds: (string | null)[]) {
  if (canManageMember(actor, invitedOutletId)) return true;
  return actor.role === "admin" && !!actor.outlet_id && activeOutletIds.includes(actor.outlet_id);
}

// Rincian pembayaran sebuah paket hanya untuk outlet yang meng-assign-nya.
export function canSeePayment(actor: Actor, assignedOutletId: string | null) {
  return actor.role === "superadmin" || (!!actor.outlet_id && actor.outlet_id === assignedOutletId);
}
