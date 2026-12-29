import { afterEach, expect, it, vi } from "vitest";
import { readFeed, Subscriptions, feedURL, interval } from "../server/calendar/subscriptions";
import { calendarProvider } from "../modules/gcal/provider";
import { manifest } from "../modules/gcal/manifest";

const url =
  "https://calendar.google.com/calendar/ical/example%40example.test/private-sample/basic.ics";
const feed = { url, id: "sample", slot: "Work" as const };
const now = new Date("2026-03-07T17:30:00Z");
const zone = "America/Vancouver";
const ics = (content: string) =>
  "BEGIN:VCALENDAR\r\nVERSION:2.0\r\n" +
  content.trim().replaceAll("\n", "\r\n") +
  "\r\nEND:VCALENDAR\r\n";
const network = vi.fn<typeof fetch>();
function setup() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  vi.stubGlobal("fetch", network);
}
const read = () => readFeed(url, zone, new AbortController().signal);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  network.mockReset();
});

it("expands in the calendar time zone through DST, including exceptions and all-day events", async () => {
  setup();
  network.mockResolvedValueOnce(
    new Response(
      ics(`BEGIN:VEVENT
UID:series
SUMMARY:Standup
DTSTART;TZID=America/Vancouver:20260307T090000
DTEND;TZID=America/Vancouver:20260307T100000
RRULE:FREQ=DAILY;COUNT=4
EXDATE;TZID=America/Vancouver:20260309T090000
END:VEVENT
BEGIN:VEVENT
UID:series
RECURRENCE-ID;TZID=America/Vancouver:20260310T090000
DTSTART;TZID=America/Vancouver:20260310T110000
DTEND;TZID=America/Vancouver:20260310T120000
SUMMARY:Changed
END:VEVENT
BEGIN:VEVENT
UID:holiday
DTSTART;VALUE=DATE:20260308
DTEND;VALUE=DATE:20260309
SUMMARY:Holiday
END:VEVENT
BEGIN:VEVENT
UID:cancel
DTSTART:20260308T140000Z
STATUS:CANCELLED
END:VEVENT
BEGIN:VEVENT
UID:private
CLASS:PRIVATE
SUMMARY:Confidential details
DESCRIPTION:Not needed
DTSTART:20260308T210000Z
DTEND:20260308T220000Z
END:VEVENT
BEGIN:VEVENT
UID:ended
DTSTART:20260307T090000Z
DTEND:20260307T100000Z
END:VEVENT`),
    ),
  );
  const { items } = await read();
  expect(items.map((i) => [i.start, i.summary])).toEqual([
    [{ dateTime: "2026-03-07T17:00:00.000Z" }, "Standup"],
    [{ date: "2026-03-08" }, "Holiday"],
    [{ dateTime: "2026-03-08T16:00:00.000Z" }, "Standup"],
    [{ dateTime: "2026-03-08T21:00:00.000Z" }, "Busy"],
    [{ dateTime: "2026-03-10T18:00:00.000Z" }, "Changed"],
  ]);
  expect(JSON.stringify(items)).not.toMatch(/Confidential details|Not needed/);
});

it("combines OAuth and iCal occurrences and uses the stricter privacy setting", async () => {
  setup();
  const provider = calendarProvider(
    () => [
      {
        client_id: "test",
        client_secret: "test",
        refresh_token: "fixture",
        ids: ["primary"],
        source: "Personal",
      },
    ],
    () => [
      {
        items: [
          {
            source: "Work",
            iCalUID: "event",
            start: { dateTime: "2026-03-07T18:00:00Z" },
            visibility: "private",
            summary: "Busy",
          },
          {
            source: "Work",
            iCalUID: "later",
            start: { dateTime: "2026-03-07T19:00:00Z" },
            summary: "Lunch",
          },
        ],
        failed: false,
      },
    ],
  );
  network
    .mockResolvedValueOnce(Response.json({ access_token: "sample" }))
    .mockResolvedValueOnce(
      Response.json({
        items: [
          {
            iCalUID: "event",
            start: { dateTime: "2026-03-07T10:00:00-08:00" },
            summary: "Sensitive",
          },
        ],
      }),
    );
  const agenda = await provider.load(manifest.defaults, {
    mode: "live",
    audience: "alex",
    name: "Test",
    timeZone: zone,
    now,
    signal: new AbortController().signal,
    preview: false,
  });
  expect(agenda.rows.map((r) => r.label)).toEqual(["Busy", "Lunch"]);
});
it("accepts only approved HTTPS destinations, rejects non-calendar data and does not reflect errors", async () => {
  setup();
  expect(feedURL(url.replace("https", "webcal")).href).toBe(url);
  expect(() => feedURL("https://unlisted.example.test/events.ics")).toThrow();
  vi.stubEnv("MAGPIE_ICAL_HOSTS", "approved.example.test");
  expect(feedURL("https://approved.example.test/path").hostname).toBe("approved.example.test");
  expect(() => feedURL("http://approved.example.test/path")).toThrow();
  network
    .mockResolvedValueOnce(new Response("<html>sign in</html>"))
    .mockRejectedValueOnce(Error(url));
  await expect(read()).rejects.toThrow(/^Could not read calendar feed$/);
  await expect(read()).rejects.toThrow(/^Could not read calendar feed$/);
  expect(network.mock.calls[0][1]).toMatchObject({ redirect: "error", credentials: "omit" });
});
it("refreshes every ten minutes and drops removed feeds immediately", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.setSystemTime(now);
  vi.stubGlobal("fetch", network);
  network.mockRejectedValue(new Error("offline"));
  const notify = vi.fn();
  const manager = new Subscriptions(zone, notify);
  try {
    manager.watch(feed, { synced: +now, items: [] });
    await vi.advanceTimersByTimeAsync(599999);
    expect(network).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(notify).toHaveBeenCalledOnce();
    expect(manager.status(feed).failed).toBe(true);
    manager.remove(feed.id);
    await vi.advanceTimersByTimeAsync(2 * interval);
    expect(network).toHaveBeenCalledOnce();
  } finally {
    manager.close();
  }
});
