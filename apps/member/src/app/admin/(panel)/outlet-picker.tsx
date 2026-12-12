"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Icon } from "./admin-icons";

// Pilih cakupan dasbor: semua outlet atau satu outlet (superadmin).
export function OutletPicker({ outlets, value }: { outlets: { id: string; name: string }[]; value: string }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  return (
    <label className="relative inline-flex items-center">
      <span className="sr-only">Cakupan outlet</span>
      <select value={value} className="admin-chip appearance-none pr-9"
        onChange={(e) => {
          const next = new URLSearchParams(params.toString());
          if (e.target.value) next.set("outlet", e.target.value); else next.delete("outlet");
          const qs = next.toString();
          router.push(qs ? `${path}?${qs}` : path);
        }}>
        <option value="">Semua outlet</option>
        {outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
      <Icon name="turun" size={16} className="pointer-events-none absolute right-3" />
    </label>
  );
}
