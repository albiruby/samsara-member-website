import { Suspense } from "react";
import { SwRegister } from "@/components/sw-register";
import { currentMember } from "@/lib/member";
import { adminClient } from "@/lib/supabase/admin";
import { MemberNav } from "./member-nav";

// Bingkai halaman member. Setiap halaman tetap memanggil requireMember() sendiri.
export default function MemberLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <SwRegister />
      <MemberNav badge={<Suspense fallback={null}><UnreadBadge /></Suspense>} />
      <div className="member-shell pb-[calc(60px+var(--safe-bottom))] md:pb-0">{children}</div>
    </>
  );
}

async function UnreadBadge() {
  const member = await currentMember();
  if (!member) return null;
  const { count } = await adminClient().from("notifications")
    .select("id", { count: "exact", head: true }).eq("member_id", member.id).is("read_at", null);
  if (!count) return null;
  return (
    <span className="absolute -right-4 -top-2 grid min-w-[18px] place-items-center rounded-full bg-terracotta px-1 font-mono text-[10px] leading-[18px] text-white">
      {count > 9 ? "9+" : count}
      <span className="sr-only"> belum dibaca</span>
    </span>
  );
}
