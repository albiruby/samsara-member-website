// CSV dengan BOM supaya Excel membaca UTF-8. Sel diawali = + - @ diberi ' (cegah formula injection).
export type Column = [key: string, label: string];

export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n;\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function csvFile(cols: Column[], rows: Record<string, unknown>[]): string {
  return "\uFEFF" + [cols.map(([, l]) => csvCell(l)).join(","), ...rows.map((r) => cols.map(([k]) => csvCell(r[k])).join(","))].join("\r\n");
}
