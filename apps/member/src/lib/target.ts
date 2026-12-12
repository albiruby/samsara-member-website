import "server-only";
import { normalizePhone } from "@/lib/phone";
import { adminClient } from "@/lib/supabase/admin";

// Target segmen untuk pengumuman & event (dibaca DB lewat target_members()):
// {"all":true} atau gabungan outlet / paket / member tertentu.
export type Target = { all?: boolean; outlet_ids?: string[]; package_ids?: string[]; member_ids?: string[] };

const UUID = /^[0-9a-f-]{36}$/;

export async function readTarget(form: FormData): Promise<Target | string> {
  if (form.get("target_mode") !== "segment") return { all: true };
  const outlet_ids = form.getAll("target_outlet").map(String).filter((v) => UUID.test(v));
  const package_ids = form.getAll("target_package").map(String).filter((v) => UUID.test(v));
  const phones = String(form.get("target_phones") ?? "").split(/[\s,;]+/).filter(Boolean);
  const normalized = phones.map(normalizePhone);
  const bad = phones.filter((_, i) => !normalized[i]);
  if (bad.length) return `Nomor tidak valid: ${bad.slice(0, 3).join(", ")}`;
  let member_ids: string[] = [];
  if (normalized.length) {
    const { data } = await adminClient().from("members").select("id, phone").in("phone", normalized as string[]);
    const found = new Set((data ?? []).map((m) => m.phone));
    const missing = phones.filter((_, i) => !found.has(normalized[i]!));
    if (missing.length) return `Nomor belum terdaftar sebagai member: ${missing.slice(0, 3).join(", ")}`;
    member_ids = (data ?? []).map((m) => m.id);
  }
  if (!outlet_ids.length && !package_ids.length && !member_ids.length) return "Pilih minimal satu outlet, paket, atau nomor member.";
  return { outlet_ids, package_ids, member_ids };
}

// Jumlah member yang menerima (member aktif yang sudah aktivasi).
export async function targetCount(target: Target): Promise<number> {
  const { data } = await adminClient().rpc("target_members", { p_target: target });
  return Array.isArray(data) ? data.length : 0;
}

export type TargetOptions = { outlets: { id: string; label: string }[]; packages: { id: string; name: string }[] };

export async function targetOptions(): Promise<TargetOptions> {
  const db = adminClient();
  const [{ data: outlets }, { data: packages }] = await Promise.all([
    db.from("outlets").select("id, name, city").eq("status", "active").order("name"),
    db.from("packages").select("id, name").eq("status", "active").order("name"),
  ]);
  return {
    outlets: (outlets ?? []).map((o) => ({ id: o.id, label: o.city ? `${o.name} ${o.city}` : o.name })),
    packages: (packages ?? []).map((p) => ({ id: p.id, name: p.name })),
  };
}

// Ringkasan target untuk daftar admin.
export function targetLabel(t: Target, opts: TargetOptions): string {
  if (t.all) return "Semua member";
  const parts = [
    ...(t.outlet_ids ?? []).map((id) => opts.outlets.find((o) => o.id === id)?.label ?? "outlet"),
    ...(t.package_ids ?? []).map((id) => `paket ${opts.packages.find((p) => p.id === id)?.name ?? ""}`.trim()),
    ...((t.member_ids ?? []).length ? [`${t.member_ids!.length} member tertentu`] : []),
  ];
  return parts.join(" + ") || "-";
}
