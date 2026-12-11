import "server-only";
import { createClient } from "@supabase/supabase-js";

// Klien server dengan secret key: melewati RLS. Hanya dipakai di server
// action / server component, dan setiap query wajib memeriksa peran sendiri.
export function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    throw new Error("SUPABASE_SECRET_KEY belum diisi di .env.local");
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
