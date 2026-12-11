"use server";

import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { b64url } from "@/lib/qr";
import { adminClient } from "@/lib/supabase/admin";
import { sessionClient } from "@/lib/supabase/server";

const MAX_DEVICES = 3;
const UUID = /^[0-9a-f-]{36}$/;

export type QrDevice = { deviceId: string; secret?: string } | { error: string };

async function sessionMember() {
  const { data } = await (await sessionClient()).auth.getUser();
  if (!data.user) return null;
  const { data: m } = await adminClient().from("members")
    .select("id, account_status").eq("auth_user_id", data.user.id).maybeSingle();
  return m?.account_status === "active" ? m : null;
}

// Perangkat QR untuk HP ini. Bila perangkat yang tersimpan di HP masih sah milik
// member ini, dipakai lagi (secret tidak dikirim ulang). Bila tidak, dibuat baru;
// paling banyak 3 HP aktif per member, yang paling lama dicabut.
export async function ensureQrDevice(existing: string | null): Promise<QrDevice> {
  const member = await sessionMember();
  if (!member) return { error: "Sesi berakhir. Masuk lagi untuk menampilkan QR." };
  const db = adminClient();

  if (existing && UUID.test(existing)) {
    const { data } = await db.from("member_devices").select("id")
      .eq("id", existing).eq("member_id", member.id).is("revoked_at", null).maybeSingle();
    if (data) return { deviceId: data.id };
  }

  const secret = randomBytes(32);
  const label = ((await headers()).get("user-agent") ?? "").slice(0, 120) || null;
  const { data: created, error } = await db.from("member_devices")
    .insert({ member_id: member.id, qr_secret: "\\x" + secret.toString("hex"), label })
    .select("id").single();
  if (error || !created) { console.error("perangkat QR gagal dibuat", error); return { error: "QR belum bisa dibuat. Coba muat ulang." }; }

  const { data: active } = await db.from("member_devices").select("id")
    .eq("member_id", member.id).is("revoked_at", null).order("created_at", { ascending: false });
  const stale = (active ?? []).slice(MAX_DEVICES).map((d) => d.id);
  if (stale.length) await db.from("member_devices").update({ revoked_at: new Date().toISOString() }).in("id", stale);

  return { deviceId: created.id, secret: b64url(new Uint8Array(secret)) };
}
