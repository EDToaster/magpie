// One short-lived, memory-limited parser per download. No URLs or account credentials.
import ical from "node-ical";
import { readFileSync } from "node:fs";
const value = (v) => (typeof v === "string" ? v : typeof v?.val === "string" ? v.val : "");
const civil = new Intl.DateTimeFormat("sv-SE", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const isPrivate = (e) => /^(PRIVATE|CONFIDENTIAL)$/i.test(value(e.class));
const cancelled = (e) => /^CANCELLED$/i.test(value(e.status));
const from = new Date(Number(process.argv[2]));
const to = new Date(+from + 180 * 86400000);
const raw = readFileSync(0, "utf8").trim();
if (!/^BEGIN:VCALENDAR\r?\n/i.test(raw) || !/\r?\nEND:VCALENDAR$/i.test(raw)) throw Error();
const parsed = ical.sync.parseICS(raw);
if (parsed.vcalendar?.type !== "VCALENDAR") throw Error();
const rows = [];
let valid = 0;
for (const event of Object.values(parsed)) {
  if (event.type !== "VEVENT") continue;
  if (cancelled(event)) {
    valid++;
    continue;
  }
  if (!Number.isFinite(+event.start)) continue;
  valid++;
  // Ignore old non-recurring events before expanding the active window.
  if (!event.rrule && !event.rdate && !event.recurrences && event.end < from) continue;
  const instances = ical.expandRecurringEvent(event, {
    from,
    to,
    expandOngoing: true,
    includeOverrides: true,
    excludeExdates: true,
  });
  for (const item of instances) {
    if (cancelled(item.event) || (+item.end <= +from && +item.start < +from)) continue;
    const hidden = isPrivate(event) || isPrivate(item.event);
    const start = item.isFullDay
      ? { date: civil.format(item.start) }
      : { dateTime: item.start.toISOString() };
    rows.push({
      at: +item.start,
      until: Math.max(+item.end, +item.start + 1),
      start,
      summary: hidden ? "Busy" : value(item.summary).slice(0, 160),
      visibility: hidden ? "private" : "default",
      iCalUID: value(event.uid).slice(0, 512) || undefined,
    });
  }
}
if (!valid && /^BEGIN:VEVENT\r?$/im.test(raw)) throw Error();
rows.sort((a, b) => a.at - b.at);
process.stdout.write(JSON.stringify(rows.slice(0, 128)));
