import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { mediaUrl } from "@/lib/upload";
import type { BlockType } from "@/lib/packages";
import type { PreviewData } from "./package-preview";

export type VersionRow = {
  id: string; version_no: number; description: string | null; terms: string; price_idr: number; duration_days: number | null;
  outlet_ids: string[]; published_at: string | null; image_path: string | null;
  benefit_blocks: { id: string; type: BlockType; params: Record<string, unknown>; sort_order: number; benefit_block_menu_items: { menu_item_id: string }[] }[];
};

export const VERSION_SELECT = `id, version_no, description, terms, price_idr, duration_days, outlet_ids, published_at, image_path,
  benefit_blocks(id, type, params, sort_order, benefit_block_menu_items(menu_item_id))`;

export async function loadVersion(id: string) {
  const { data } = await adminClient().from("package_versions").select(VERSION_SELECT).eq("id", id).maybeSingle();
  const v = data as unknown as VersionRow | null;
  v?.benefit_blocks.sort((a, b) => a.sort_order - b.sort_order);
  return v;
}

// Nama outlet dan menu untuk pratinjau.
export async function lookups() {
  const db = adminClient();
  const [{ data: outlets }, { data: menus }] = await Promise.all([
    db.from("outlets").select("id, name, city, status").neq("status", "inactive").order("name"),
    db.from("menu_items").select("id, outlet_id, name, category, is_active").order("category").order("name"),
  ]);
  return {
    outlets: (outlets ?? []) as { id: string; name: string; city: string | null; status: string }[],
    menus: (menus ?? []) as { id: string; outlet_id: string; name: string; category: string | null; is_active: boolean }[],
  };
}

export function toPreview(name: string, v: VersionRow, l: Awaited<ReturnType<typeof lookups>>): PreviewData {
  const menuName = new Map(l.menus.map((m) => [m.id, m.name]));
  return {
    name, image: mediaUrl(v.image_path), description: v.description, terms: v.terms, price_idr: v.price_idr, duration_days: v.duration_days,
    outlets: v.outlet_ids.map((id) => l.outlets.find((o) => o.id === id)?.name ?? "?"),
    blocks: v.benefit_blocks.map((b) => ({
      type: b.type, params: b.params,
      menuNames: b.benefit_block_menu_items.map((m) => menuName.get(m.menu_item_id) ?? "?"),
    })),
  };
}
