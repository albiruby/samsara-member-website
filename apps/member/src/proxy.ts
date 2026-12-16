import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { DEVICE_COOKIE, deviceCookieOptions } from "@/lib/device-cookie";

// Cookie perangkat kasir diperpanjang setiap layar kasir dibuka, supaya tablet
// yang rutin dipakai tidak pernah kedaluwarsa. Cookie yang sudah dicabut di
// database tetap ditolak; memperpanjangnya tidak membuatnya berlaku lagi.
function renewDevice(request: NextRequest, response: NextResponse) {
  const device = request.cookies.get(DEVICE_COOKIE)?.value;
  if (device && request.nextUrl.pathname.startsWith("/kasir")) response.cookies.set(DEVICE_COOKIE, device, deviceCookieOptions());
  return response;
}

// Menyegarkan sesi Supabase di setiap request halaman.
// Pengunjung tanpa cookie sesi (halaman masuk) dilewatkan tanpa memanggil Supabase.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  if (!request.cookies.getAll().some((c) => c.name.startsWith("sb-"))) return renewDevice(request, response);
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(toSet) {
          toSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );
  await supabase.auth.getUser().then(({ error }) => {
    // Cookie sesi yang refresh token-nya sudah tidak berlaku membuat Supabase
    // menjawab 400 di setiap request. Bersihkan cookie basi supaya browser
    // berhenti mengirimnya dan halaman tidak ikut gagal.
    if (!error) return;
    for (const c of request.cookies.getAll()) {
      if (c.name.startsWith("sb-")) response.cookies.delete(c.name);
    }
  }).catch((error) => {
    console.error("segarkan sesi gagal", error);
  });
  return renewDevice(request, response);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/csp-report|.*\\.(?:png|jpg|jpeg|svg|webp|ico|html|css|js|woff2?|txt|xml|webmanifest)$).*)"],
};
