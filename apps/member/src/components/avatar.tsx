// Foto member bulat; tanpa foto, tampil inisial.
export function Avatar({ name, url, size = 64, onDark = false }: { name: string; url?: string | null; size?: number; onDark?: boolean }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
  const box = { width: size, height: size };
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt={`Foto ${name}`} style={box} className="shrink-0 rounded-full object-cover" />;
  }
  return (
    <span aria-hidden="true" style={{ ...box, fontSize: size * 0.38 }}
      className={`grid shrink-0 place-items-center rounded-full font-bold ${onDark ? "bg-white/15 text-white" : "bg-surface-container text-on-surface-variant"}`}>{initials || "?"}</span>
  );
}
