import { CSP_REPORT_MAX_BYTES, parseCspReports } from "@/lib/csp-report";

// Tempat browser mengirim laporan pelanggaran CSP (Report-Only). Laporan diringkas dan
// dicatat ke log server; tidak ada yang disimpan ke database dan tidak ada data member.
export async function POST(request: Request) {
  const type = request.headers.get("content-type") ?? "";
  if (!/application\/(csp-report|reports\+json|json)/.test(type)) return new Response(null, { status: 415 });
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > CSP_REPORT_MAX_BYTES) return new Response(null, { status: 413 });

  const text = await request.text();
  if (text.length > CSP_REPORT_MAX_BYTES) return new Response(null, { status: 413 });
  let body: unknown;
  try { body = JSON.parse(text); } catch { return new Response(null, { status: 400 }); }

  for (const v of parseCspReports(body)) console.warn("csp-violation", JSON.stringify(v));
  return new Response(null, { status: 204 });
}
