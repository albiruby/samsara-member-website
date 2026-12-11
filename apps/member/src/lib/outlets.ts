import "server-only";
import type { Staff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";

export type Outlet = { id: string; name: string; city: string | null; status: string };

export const outletLabel = (o: Pick<Outlet, "name" | "city">) => (o.city ? `${o.name} · ${o.city}` : o.name);

// Outlet yang boleh dikelola: superadmin semua outlet (kecuali nonaktif), admin hanya outletnya.
export async function manageableOutlets(staff: Staff): Promise<Outlet[]> {
  let q = adminClient().from("outlets").select("id, name, city, status").neq("status", "inactive").order("name");
  if (staff.role !== "superadmin") q = q.eq("id", staff.outlet_id!);
  const { data } = await q;
  return (data ?? []) as Outlet[];
}

// Outlet terpilih dari ?outlet=..., jatuh ke outlet pertama yang boleh.
export function pickOutlet(outlets: Outlet[], wanted: unknown): Outlet | undefined {
  return outlets.find((o) => o.id === wanted) ?? outlets[0];
}
