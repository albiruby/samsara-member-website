import "server-only";
import { adminClient } from "@/lib/supabase/admin";

export type NotifCategory = "package" | "event" | "announcement" | "account" | "feedback";

// Satu baris inbox member. dedupe_key mencegah notifikasi ganda untuk kejadian
// yang sama. want_push disiapkan untuk Web Push (fase 2).
export async function notifyMember(memberId: string, n: {
  category: NotifCategory; title: string; body: string; link?: string | null;
  source?: { type: string; id: string }; dedupe?: string;
}) {
  const { error } = await adminClient().from("notifications").upsert({
    member_id: memberId, category: n.category, title: n.title, body: n.body, link_path: n.link ?? null,
    source_type: n.source?.type ?? null, source_id: n.source?.id ?? null,
    dedupe_key: n.dedupe ?? null, want_push: n.category !== "account", push_after: new Date().toISOString(),
  }, { onConflict: "member_id,dedupe_key", ignoreDuplicates: true });
  if (error) console.error("notifikasi gagal", error);
}
