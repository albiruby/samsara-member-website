import { Suspense } from "react";
import { SwRegister } from "@/components/sw-register";
import { currentMember } from "@/lib/member";
import { adminClient } from "@/lib/supabase/admin";
import { MemberBottomNav, MemberTopBar } from "./member-nav";

// Bingkai halaman member. Setiap halaman tetap memanggil requireMember() sendiri.
export default function MemberLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="m-app member-shell">
      <SwRegister />
      <MemberTopBar badge={<Suspense fallback={null}><UnreadBadge /></Suspense>} />
      <div className="pb-[calc(104px+var(--safe-bottom))] md:pb-14">{children}</div>
      <MemberBottomNav />
    </div>
  );
}

async function UnreadBadge() {
  const member = await currentMember();
  if (!member) return null;
  const { count } = await adminClient().from("notifications")
    .select("id", { count: "exact", head: true }).eq("member_id", member.id).is("read_at", null);
  if (!count) return null;
  return (
    <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-pine px-1 font-mono text-[10px] font-medium leading-none text-white">
      {count > 9 ? "9+" : count}
      <span className="sr-only"> belum dibaca</span>
    </span>
  );
}
