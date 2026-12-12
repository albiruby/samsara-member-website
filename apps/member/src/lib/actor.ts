import "server-only";
import { currentShift } from "@/lib/device";
import { canManageOutlet, requireStaff, type Staff } from "@/lib/staff";

// Siapa yang melakukan scan / klaim / check-in:
// - admin & superadmin lewat login biasa (/admin), atau
// - siapa pun yang sedang memegang shift di perangkat kasir (/kasir).
export type Actor = { staff: Staff; deviceId: string | null; outletOk: (outletId: string) => boolean };

export async function adminActor(): Promise<Actor> {
  const staff = await requireStaff();
  return { staff, deviceId: null, outletOk: (id) => canManageOutlet(staff, id) };
}

// Null bila perangkat belum terdaftar atau tidak ada shift (layar kasir terkunci).
export async function shiftActor(): Promise<Actor | null> {
  const state = await currentShift();
  if (!state?.shift) return null;
  const { device, shift } = state;
  return { staff: shift.staff, deviceId: device.id, outletOk: (id) => id === device.outlet_id };
}
