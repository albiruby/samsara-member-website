"use server";

import { redirect } from "next/navigation";
import { guardStatus, recordAttempt } from "@/lib/guard";
import { IP_BLOCKED_MSG, ipBlocked } from "@/lib/ratelimit";
import { adminClient } from "@/lib/supabase/admin";
import { sessionClient } from "@/lib/supabase/server";

export type StaffLoginState = { error?: string; email?: string };

const WRONG = "Email atau password salah.";
const lockedMsg = (hard: boolean, minutes: number) => hard
  ? "Akun terkunci karena terlalu banyak password salah. Hubungi superadmin untuk reset."
  : `Terlalu banyak percobaan salah. Coba lagi dalam ${minutes} menit.`;

export async function staffLogin(_: StaffLoginState, form: FormData): Promise<StaffLoginState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!email || !password) return { error: WRONG, email };
  if (await ipBlocked()) return { error: IP_BLOCKED_MSG, email };

  const status = await guardStatus("staff", email);
  if (status.locked) return { error: lockedMsg(status.hard, status.minutes), email };

  // Hanya akun tim aktif yang sudah diaktivasi yang boleh mencoba.
  const { data: staff } = await adminClient()
    .from("staff_accounts")
    .select("id, mfa_required, auth_user_id")
    .eq("email", email)
    .eq("status", "active")
    .not("auth_user_id", "is", null)
    .maybeSingle();

  let ok = false;
  if (staff) {
    const supabase = await sessionClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    ok = !error && data.user?.id === staff.auth_user_id;
    if (!ok && !error) await supabase.auth.signOut();
  }

  const result = await recordAttempt("staff", email, ok);
  if (ok) redirect(staff!.mfa_required ? "/admin/2fa" : "/admin");
  if ("locked" in result && result.locked) return { error: lockedMsg(result.hard, result.minutes), email };
  return { error: `${WRONG} Sisa ${"left" in result ? result.left : 0} percobaan sebelum dikunci.`, email };
}

export async function staffLogout() {
  const supabase = await sessionClient();
  // Hanya sesi di browser ini. Satu akun boleh dipakai di desktop dan HP
  // bersamaan; logout di salah satunya tidak boleh menendang yang lain.
  await supabase.auth.signOut({ scope: "local" });
  redirect("/admin/masuk");
}
