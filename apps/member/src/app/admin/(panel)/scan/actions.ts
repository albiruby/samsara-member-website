"use server";

import { adminActor } from "@/lib/actor";
import { claimAs, lookupCodeAs, lookupQrAs, visitAs, type ClaimResult, type LookupResult } from "@/lib/scan-actions";

// Scan dari panel admin (login admin / superadmin).
export async function lookupQr(outletId: string, text: string): Promise<LookupResult> {
  return lookupQrAs(await adminActor(), String(outletId), text);
}
export async function lookupCode(outletId: string, phone: string, code: string): Promise<LookupResult> {
  return lookupCodeAs(await adminActor(), String(outletId), phone, code);
}
export async function claim(session: string, assignmentId: string, blockId: string, menuId: string): Promise<ClaimResult> {
  return claimAs(await adminActor(), session, assignmentId, blockId, menuId);
}
export async function visit(session: string, assignmentId: string, receipt: string, amount: string): Promise<ClaimResult> {
  return visitAs(await adminActor(), session, assignmentId, receipt, amount);
}
