import { timingSafeEqual } from "node:crypto";
import { sendDuePush } from "@/lib/push";

// Dipanggil pg_cron Supabase tiap 5 menit lewat push_tick() (Authorization: Bearer CRON_SECRET).
// Bukan Vercel Cron: paket Hobby hanya mengizinkan cron harian.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const got = Buffer.from(request.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret ?? ""}`);
  if (!secret || got.length !== want.length || !timingSafeEqual(got, want)) return new Response("Unauthorized", { status: 401 });
  return Response.json(await sendDuePush());
}
