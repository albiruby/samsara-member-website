import type { NextRequest } from "next/server";
import { runReport, readRange, toCsv, type ReportKind } from "@/lib/reports";
import { audit, requireStaff } from "@/lib/staff";

// Unduh laporan sebagai CSV (superadmin).
export async function GET(request: NextRequest) {
  const staff = await requireStaff(["superadmin"]);
  const sp = Object.fromEntries(request.nextUrl.searchParams);
  const kind = (["daily", "menu", "events", "packages"].includes(sp.kind) ? sp.kind : "daily") as ReportKind;
  const range = readRange(sp);
  const csv = toCsv(kind, await runReport(kind, range));
  await audit(staff, "report.export", "reports", null, { kind, ...range });
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="samsara-${kind}-${range.from}_${range.to}.csv"`,
      "cache-control": "no-store",
    },
  });
}
