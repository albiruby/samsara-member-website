import "server-only";
import { adminClient } from "@/lib/supabase/admin";

// Member satu outlet: diundang outlet itu, digabung yang pernah mendapat paket darinya.
// Dua query supaya URL tidak membengkak oleh daftar id.
export async function outletMembers<T extends { id: string }>(
  columns: string, outletId: string, filter: { column: "name" | "phone"; pattern: string } | null, limit: number,
): Promise<{ rows: T[]; error: unknown }> {
  const db = adminClient();
  let invited = db.from("members").select(columns).eq("invited_outlet_id", outletId).order("created_at", { ascending: false }).limit(limit);
  let assigned = db.from("members").select(`${columns}, mine:assignments!inner(id)`).eq("mine.assigned_outlet_id", outletId)
    .order("created_at", { ascending: false }).limit(limit);
  if (filter) {
    invited = invited.ilike(filter.column, filter.pattern);
    assigned = assigned.ilike(filter.column, filter.pattern);
  }
  const [a, b] = await Promise.all([invited, assigned]);
  const rows = new Map<string, T>();
  for (const row of [...(a.data ?? []), ...(b.data ?? [])] as unknown as T[]) rows.set(row.id, row);
  return { rows: [...rows.values()], error: a.error ?? b.error };
}
