"use server";

import { redirect } from "next/navigation";
import { hashToken } from "@/lib/tokens";
import { adminClient } from "@/lib/supabase/admin";
import { sessionClient } from "@/lib/supabase/server";

export type SetupState = { error?: string };

const INVALID = "Link aktivasi ini sudah tidak berlaku. Minta superadmin membuat link baru.";

function passwordProblem(pw: string, repeat: string, email: string): string | null {
  if (pw.length < 12) return "Password minimal 12 karakter.";
  if (pw.toLowerCase().includes(email.split("@")[0])) return "Password jangan memuat nama email.";
  if (pw !== repeat) return "Password yang diulang tidak sama.";
  return null;
}

// Pemilik akun membuat password sendiri. Token habis di sini (bukan saat link dibuka).
export async function activateStaff(_: SetupState, form: FormData): Promise<SetupState> {
  const token = String(form.get("token") ?? "");
  const password = String(form.get("password") ?? "");
  const db = adminClient();

  const { data: row } = await db
    .from("staff_tokens")
    .select("id, staff_id, staff_accounts!staff_tokens_staff_id_fkey!inner(email, role, mfa_required, auth_user_id, status)")
    .eq("token_hash", hashToken(token))
    .eq("purpose", "setup")
    .is("used_at", null)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  const staff = (row as unknown as { id: string; staff_id: string; staff_accounts: { email: string | null; mfa_required: boolean; auth_user_id: string | null; status: string } } | null);
  if (!staff || !staff.staff_accounts.email || staff.staff_accounts.auth_user_id || staff.staff_accounts.status !== "active") {
    return { error: INVALID };
  }
  const email = staff.staff_accounts.email;
  const problem = passwordProblem(password, String(form.get("password2") ?? ""), email);
  if (problem) return { error: problem };

  const { data: consumed } = await db.from("staff_tokens")
    .update({ used_at: new Date().toISOString() })
    .eq("id", staff.id).is("used_at", null).is("revoked_at", null)
    .select("id");
  if (!consumed?.length) return { error: INVALID };

  const { data: created, error } = await db.auth.admin.createUser({
    email, password, email_confirm: true,
    app_metadata: { kind: "staff", staff_id: staff.staff_id },
  });
  if (error || !created.user) {
    await db.from("staff_tokens").update({ used_at: null }).eq("id", staff.id);
    console.error("createUser staff gagal", error);
    return { error: "Akun belum bisa dibuat. Coba lagi sebentar." };
  }
  await db.from("staff_accounts").update({ auth_user_id: created.user.id }).eq("id", staff.staff_id);
  await db.from("audit_logs").insert({ actor_id: staff.staff_id, action: "staff.activate", entity: "staff_accounts", entity_id: staff.staff_id });

  const supabase = await sessionClient();
  await supabase.auth.signInWithPassword({ email, password });
  redirect(staff.staff_accounts.mfa_required ? "/admin/2fa" : "/admin");
}
