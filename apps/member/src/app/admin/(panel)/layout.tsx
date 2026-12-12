import { ROLE_LABEL, requireStaff } from "@/lib/staff";
import { staffLogout } from "../(auth)/masuk/actions";
import { AdminNav } from "./admin-nav";

export const instant = false;

// Bingkai panel admin. Setiap halaman dan server action tetap memanggil
// requireStaff() sendiri; layout ini hanya untuk tampilan.
export default async function AdminPanelLayout({ children }: LayoutProps<"/admin">) {
  const staff = await requireStaff();
  return (
    <>
      <div className="border-b border-outline-variant bg-surface-low">
        <div className="wrap flex flex-col gap-1 pt-4 md:flex-row md:items-end md:gap-10 md:pt-0">
          <div className="flex items-center justify-between gap-4 md:order-last md:ml-auto md:min-h-14">
            <p className="text-sm">
              <b className="font-semibold">{staff.name}</b>
              <span className="label ml-2">{ROLE_LABEL[staff.role]}{staff.outlets ? ` · ${staff.outlets.name}` : ""}</span>
            </p>
            <form action={staffLogout}>
              <button className="text-link !min-h-10">Keluar</button>
            </form>
          </div>
          <AdminNav superadmin={staff.role === "superadmin"} />
        </div>
      </div>
      <div className="wrap max-w-[1200px] pb-16 pt-8 md:pt-12">{children}</div>
    </>
  );
}
