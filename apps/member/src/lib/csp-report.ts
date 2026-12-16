import { scrubText } from "@/lib/sentry-scrub";

// Laporan pelanggaran CSP dari browser (format lama "csp-report" dan Reporting API).
// Hanya kolom yang perlu dibaca yang disimpan; query string, fragmen, dan token di path dibuang
// supaya link undangan, reset PIN, atau data member tidak ikut tercatat di log.
export type CspViolation = {
  document: string; blocked: string; directive: string; source: string | null; line: number | null; disposition: string | null;
};

export const CSP_REPORT_MAX_BYTES = 16 * 1024;
const MAX_REPORTS = 20;

function cleanUrl(v: unknown): string {
  if (typeof v !== "string" || !v) return "";
  // Nilai seperti "inline", "eval", "data", "blob" bukan URL.
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) return v.slice(0, 40);
  try {
    const u = new URL(v);
    return (scrubText(`${u.origin}${u.pathname}`) ?? "").slice(0, 300);
  } catch {
    return "";
  }
}

const str = (v: unknown, max = 120) => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

function one(r: Record<string, unknown>): CspViolation | null {
  const directive = str(r["effective-directive"] ?? r.effectiveDirective ?? r["violated-directive"] ?? r.violatedDirective);
  if (!directive) return null;
  return {
    document: cleanUrl(r["document-uri"] ?? r.documentURL),
    blocked: cleanUrl(r["blocked-uri"] ?? r.blockedURL),
    directive,
    source: cleanUrl(r["source-file"] ?? r.sourceFile) || null,
    line: num(r["line-number"] ?? r.lineNumber),
    disposition: str(r.disposition, 20) || null,
  };
}

export function parseCspReports(body: unknown): CspViolation[] {
  const items: Record<string, unknown>[] = [];
  if (Array.isArray(body)) {
    for (const r of body.slice(0, MAX_REPORTS)) {
      const rec = r as { type?: unknown; body?: unknown };
      if (rec && rec.type === "csp-violation" && rec.body && typeof rec.body === "object") items.push(rec.body as Record<string, unknown>);
    }
  } else if (body && typeof body === "object" && "csp-report" in body) {
    const r = (body as Record<string, unknown>)["csp-report"];
    if (r && typeof r === "object") items.push(r as Record<string, unknown>);
  }
  return items.map(one).filter((v): v is CspViolation => !!v);
}
