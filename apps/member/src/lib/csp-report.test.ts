import { describe, expect, it } from "vitest";
import { parseCspReports } from "./csp-report";

describe("laporan CSP", () => {
  it("membaca format lama dan membuang query serta token", () => {
    const [v] = parseCspReports({ "csp-report": {
      "document-uri": "https://app.test/u/rahasia123?next=/x#frag",
      "blocked-uri": "https://cdn.evil.test/a.js?k=secret",
      "violated-directive": "script-src-elem", "source-file": "https://app.test/p/token9/page.js", "line-number": 12,
    } });
    expect(v).toEqual({ document: "https://app.test/u/[token]", blocked: "https://cdn.evil.test/a.js", directive: "script-src-elem",
      source: "https://app.test/p/[token]/page.js", line: 12, disposition: null });
    expect(JSON.stringify(v)).not.toMatch(/rahasia|secret|token9|frag/);
  });

  it("membaca Reporting API dan mengabaikan jenis laporan lain", () => {
    const out = parseCspReports([
      { type: "csp-violation", body: { documentURL: "https://app.test/beranda", blockedURL: "inline", effectiveDirective: "script-src", disposition: "report" } },
      { type: "deprecation", body: { message: "x" } },
    ]);
    expect(out).toEqual([{ document: "https://app.test/beranda", blocked: "inline", directive: "script-src", source: null, line: null, disposition: "report" }]);
  });

  it("menolak isi yang bukan laporan", () => {
    expect(parseCspReports(null)).toEqual([]);
    expect(parseCspReports({ foo: 1 })).toEqual([]);
    expect(parseCspReports({ "csp-report": { "document-uri": "https://a.test/" } })).toEqual([]);
  });
});
