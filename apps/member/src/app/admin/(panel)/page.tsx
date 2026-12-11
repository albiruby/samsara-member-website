import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/staff";

export const instant = false;

export default async function AdminHome() {
  await requireStaff();
  redirect("/admin/member");
}
