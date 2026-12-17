import type { Metadata } from "next";
import { openEvents } from "@/lib/checkin";
import { manageableOutlets } from "@/lib/outlets";
import { requireStaff } from "@/lib/staff";
import { checkinConfirm, checkinLookup } from "./actions";
import { CheckIn } from "./check-in";

export const metadata: Metadata = { title: "Check-in event · Admin Samsara", robots: { index: false } };
export const instant = false;

export default async function CheckinPage() {
  const staff = await requireStaff(["superadmin"]);
  const outletIds = staff.role === "superadmin" ? null : (await manageableOutlets(staff)).map((o) => o.id);
  return <CheckIn events={await openEvents(outletIds)} api={{ lookup: checkinLookup, confirm: checkinConfirm }} />;
}
