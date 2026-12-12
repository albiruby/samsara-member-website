import { ROLE_LABEL, requireStaff } from "@/lib/staff";
import { staffLogout } from "../(auth)/masuk/actions";
import { AdminSidebar } from "./admin-nav";

export const instant = false;

// Bingkai panel admin: sidebar gelap + area isi. Setiap halaman dan server action tetap
// memanggil requireStaff() sendiri; layout ini hanya untuk tampilan.
export default async function AdminPanelLayout({ children }: LayoutProps<"/admin">) {
  const staff = await requireStaff();
  return (
    <div className="admin-shell">
      <AdminSidebar superadmin={staff.role === "superadmin"} name={staff.name} roleLabel={ROLE_LABEL[staff.role]}
        outletName={staff.outlets?.name ?? null} logout={staffLogout} />
      <div className="admin-main">
        <div className="admin-content">{children}</div>
      </div>
    </div>
  );
}
