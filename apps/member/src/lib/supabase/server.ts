import "server-only";
import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";

// Klien untuk sesi login member (cookie). Memakai publishable key.
export async function sessionClient() {
  const cookieStore = await cookies();
  // Klien Supabase membaca jam (Date.now) untuk sesi: tandai sebagai kerja request-time.
  await io();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(toSet) {
          try {
            toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Dipanggil dari Server Component: cookie disegarkan oleh proxy.
          }
        },
      },
    },
  );
}
