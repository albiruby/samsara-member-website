import type { NextRequest } from "next/server";
import { csvFile } from "@/lib/csv";
import { EXPORTS } from "@/lib/exports";
import { wibToday } from "@/lib/dates";
import { audit, requireStaff } from "@/lib/staff";

// Unduh daftar admin sebagai CSV. Peran dan batas outlet ditentukan di lib/exports.ts.
export async function GET(request: NextRequest, ctx: RouteContext<"/admin/ekspor/[name]">) {
  const staff = await requireStaff();
  const { name } = await ctx.params;
  const set = Object.hasOwn(EXPORTS, name) ? EXPORTS[name] : null;
  if (!set) return new Response("Tidak ditemukan", { status: 404 });
  if (!set.roles.includes(staff.role as "admin" | "superadmin")) return new Response("Tidak diizinkan", { status: 403 });

  const params = Object.fromEntries(request.nextUrl.searchParams) as Record<string, string | undefined>;
  const rows = await set.rows(staff, params);
  await audit(staff, "export.csv", "export", null, { name, rows: rows.length, ...params });
  return new Response(csvFile(set.columns, rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="samsara-${set.title}-${wibToday()}.csv"`,
      "cache-control": "no-store",
    },
  });
}
