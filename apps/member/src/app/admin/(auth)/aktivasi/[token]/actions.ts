"use server";

import { redirect } from "next/navigation";
import { clearGuard } from "@/lib/guard";
import { hashToken } from "@/lib/tokens";
import { adminClient } from "@/lib/supabase/admin";
import { sessionClient } from "@/lib/supabase/server";

export type SetupState = { error?: string };

const INVALID = "Link ini sudah tidak berlaku. Minta superadmin membuat link baru.";

function passwordProblem(pw: string, repeat: string, email: string): string | null {
  if (pw.length < 12) return "Password minimal 12 karakter.";
  if (pw.toLowerCase().includes(email.split("@")[0])) return "Password jangan memuat nama email.";
  if (pw !== repeat) return "Password yang diulang tidak sama.";
  return null;
}

type TokenRow = { id: string; staff_id: string; purpose: "setup" | "password_reset";
  staff_accounts: { email: string | null; mfa_required: boolean; auth_user_id: string | null; status: string } };

// Pemilik akun membuat password sendiri (aktivasi) atau password baru (reset).
// Token habis di sini, bukan saat link dibuka.
export async function activateStaff(_: SetupState, form: FormData): Promise<SetupState> {
  const token = String(form.get("token") ?? "");
  const password = String(form.get("password") ?? "");
  const db = adminClient();

  const { data } = await db
    .from("staff_tokens")
    .select("id, staff_id, purpose, staff_accounts!staff_tokens_staff_id_fkey!inner(email, role, mfa_required, auth_user_id, status)")
    .eq("token_hash", hashToken(token))
    .in("purpose", ["setup", "password_reset"])
    .is("used_at", null)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  const row = data as unknown as TokenRow | null;
  const acc = row?.staff_accounts;
  const usable = !!row && !!acc?.email && acc.status === "active"
    && (row.purpose === "setup" ? !acc.auth_user_id : !!acc.auth_user_id);
  if (!row || !acc?.email || !usable) return { error: INVALID };
  const email = acc.email;
  const problem = passwordProblem(password, String(form.get("password2") ?? ""), email);
  if (problem) return { error: problem };

  const { data: consumed } = await db.from("staff_tokens")
    .update({ used_at: new Date().toISOString() })
    .eq("id", row.id).is("used_at", null).is("revoked_at", null)
    .select("id");
  if (!consumed?.length) return { error: INVALID };
  const undo = () => db.from("staff_tokens").update({ used_at: null }).eq("id", row.id);

  if (row.purpose === "setup") {
    const { data: created, error } = await db.auth.admin.createUser({
      email, password, email_confirm: true,
      app_metadata: { kind: "staff", staff_id: row.staff_id },
    });
    if (error || !created.user) {
      await undo();
      console.error("createUser staff gagal", error);
      return { error: "Akun belum bisa dibuat. Coba lagi sebentar." };
    }
    const { data: linked, error: linkError } = await db.from("staff_accounts")
      .update({ auth_user_id: created.user.id }).eq("id", row.staff_id).is("auth_user_id", null).select("id");
    // Sama dengan aktivasi member: jangan tinggalkan akun login yang tidak tersambung.
    if (linkError || !linked?.length) {
      console.error("sambung akun staf gagal", linkError);
      const { error: delError } = await db.auth.admin.deleteUser(created.user.id);
      if (delError) console.error("hapus akun yatim gagal", delError);
      await undo();
      return { error: "Akun belum bisa dibuat. Coba lagi sebentar." };
    }
    await db.from("audit_logs").insert({ actor_id: row.staff_id, action: "staff.activate", entity: "staff_accounts", entity_id: row.staff_id });
  } else {
    const { error } = await db.auth.admin.updateUserById(acc.auth_user_id!, { password });
    if (error) {
      await undo();
      console.error("reset password staff gagal", error);
      return { error: "Password belum bisa diganti. Coba lagi sebentar." };
    }
    // Sesi lama keluar semua, kunci login dibuka.
    await db.rpc("revoke_auth_sessions", { p_user: acc.auth_user_id });
    await clearGuard("staff", email);
    await db.from("audit_logs").insert({ actor_id: row.staff_id, action: "staff.password_reset", entity: "staff_accounts", entity_id: row.staff_id });
  }

  const supabase = await sessionClient();
  await supabase.auth.signInWithPassword({ email, password });
  redirect(acc.mfa_required ? "/admin/2fa" : "/admin");
}
