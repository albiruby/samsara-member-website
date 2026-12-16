// Aturan akses admin ke data member (dipakai halaman dan server action).
// Member adalah akun global (lintas outlet), tapi admin outlet hanya melihat daftar member
// outletnya: yang diundang outlet itu atau pernah mendapat paket darinya. Member outlet
// lain hanya bisa ditemukan dengan nomor HP lengkap, lalu bisa di-assign paket outlet
// sendiri. Reset PIN boleh oleh outlet pengundang dan outlet pemberi paket aktif.

type Actor = { role: "superadmin" | "admin" | "staff"; outlet_id: string | null };

export function canViewMember(actor: Actor) {
  return actor.role === "superadmin" || (actor.role === "admin" && !!actor.outlet_id);
}

export function canManageMember(actor: Actor, invitedOutletId: string) {
  return actor.role === "superadmin" || (actor.role === "admin" && !!actor.outlet_id && actor.outlet_id === invitedOutletId);
}

// Member "milik" outlet admin: diundang outlet itu atau pernah dapat paket darinya.
export function isOwnMember(actor: Actor, invitedOutletId: string, assignedOutletIds: (string | null)[]) {
  if (canManageMember(actor, invitedOutletId)) return true;
  return actor.role === "admin" && !!actor.outlet_id && assignedOutletIds.includes(actor.outlet_id);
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
