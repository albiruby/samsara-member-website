"use server";

import { adminActor } from "@/lib/actor";
import { checkinConfirmAs, checkinLookupAs, type CheckinDone, type CheckinLookup } from "@/lib/checkin";

export async function checkinLookup(eventId: string, input: { qr?: string; phone?: string; code?: string }): Promise<CheckinLookup> {
  return checkinLookupAs(await adminActor(), eventId, input);
}
export async function checkinConfirm(session: string, guests: number): Promise<CheckinDone> {
  return checkinConfirmAs(await adminActor(), session, guests);
}
