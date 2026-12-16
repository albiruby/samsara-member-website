import type { Event } from "@sentry/nextjs";

// Token sekali pakai ada di path (/u/<token>, /p/<token>, /admin/aktivasi/<token>, /e/<slug>): disamarkan sebelum dikirim.
const TOKEN_PATH = /\/(u|p|aktivasi|e)\/[^/?#\s"]+/g;
export const scrubText = (s: string | undefined) => s?.replace(TOKEN_PATH, "/$1/[token]");

export function scrubEvent<T extends Event>(event: T): T {
  if (event.request?.url) event.request.url = scrubText(event.request.url);
  if (event.transaction) event.transaction = scrubText(event.transaction);
  const headers = event.request?.headers;
  if (headers) for (const k of Object.keys(headers)) if (k.toLowerCase() === "referer") headers[k] = scrubText(headers[k]) ?? "";
  for (const b of event.breadcrumbs ?? []) {
    if (typeof b.data?.url === "string") b.data.url = scrubText(b.data.url);
    if (typeof b.data?.to === "string") b.data.to = scrubText(b.data.to);
    if (typeof b.data?.from === "string") b.data.from = scrubText(b.data.from);
  }
  return event;
}
