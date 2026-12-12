import "server-only";
import { adminClient } from "@/lib/supabase/admin";

export type EventStatus = "draft" | "published" | "cancelled" | "finished";
export type RsvpResponse = "going" | "not_going" | "waitlisted";
export type Question = { id: string; type: "rating" | "text" | "choice"; label: string; options: string[] | null; sort_order: number };

export type EventRow = {
  id: string; title: string; description: string; image_path: string | null; outlet_id: string;
  starts_at: string; ends_at: string; seat_quota: number; rsvp_deadline: string; guests_allowed: number;
  waitlist_cutoff_hours: number; target: Record<string, unknown>; status: EventStatus; share_slug: string | null;
  published_at: string | null; outlets: { name: string; city: string | null } | null;
};

export const EVENT_SELECT = "id, title, description, image_path, outlet_id, starts_at, ends_at, seat_quota, rsvp_deadline, guests_allowed, waitlist_cutoff_hours, target, status, share_slug, published_at, outlets(name, city)";

export const placeLabel = (o: { name: string; city: string | null } | null) => (o ? (o.city ? `${o.name} ${o.city}` : o.name) : "");

export const fmtEventTime = (start: string, end: string) => {
  const d = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Jakarta" }).format(new Date(start));
  const t = (iso: string) => new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(new Date(iso));
  return `${d} · ${t(start)}–${t(end)} WIB`;
};

// Hitungan RSVP sebuah event (kursi terpakai termasuk tamu).
export async function rsvpStats(eventId: string) {
  const { data } = await adminClient().from("event_rsvps").select("response, guests").eq("event_id", eventId);
  const rows = data ?? [];
  const going = rows.filter((r) => r.response === "going");
  return {
    seatsUsed: going.reduce((n, r) => n + 1 + r.guests, 0),
    going: going.length,
    waitlisted: rows.filter((r) => r.response === "waitlisted").length,
    notGoing: rows.filter((r) => r.response === "not_going").length,
  };
}

export async function eventQuestions(eventId: string): Promise<Question[]> {
  const { data } = await adminClient().from("event_questions").select("id, type, label, options, sort_order").eq("event_id", eventId).order("sort_order");
  return (data ?? []) as Question[];
}

export const newSlug = () => crypto.randomUUID().replace(/-/g, "").slice(0, 12);
export const MAX_QUESTIONS = 5;
export const EVENT_STATUS_LABEL: Record<string, string> = { draft: "Draf", published: "Dipublikasikan", cancelled: "Dibatalkan", finished: "Selesai" };
