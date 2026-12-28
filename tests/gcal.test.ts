import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Context, Variant } from "../packages/sdk/contract";
import { manifest, type Agenda } from "../modules/gcal/manifest";
import { provider, gcalConfigured } from "../modules/gcal/provider";
import { Renderer } from "../modules/gcal/renderer";

const network = vi.fn<typeof fetch>();
const load = (overrides: Partial<Context> = {}) =>
  provider.load(manifest.defaults, {
    audience: "alex",
    name: "Alex",
    mode: "live",
    preview: false,
    now: new Date("2026-05-13T01:00:00Z"),
    timeZone: "America/Vancouver",
    signal: new AbortController().signal,
    ...overrides,
  });
const render = (data: Agenda, variant: Variant = "standard") =>
  renderToStaticMarkup(createElement(Renderer, { data, variant }));

beforeEach(() => {
  vi.stubGlobal("fetch", network.mockReset());
  vi.stubEnv("MAGPIE_GCAL_CLIENT_ID", "client");
  vi.stubEnv("MAGPIE_GCAL_CLIENT_SECRET", "secret");
  vi.stubEnv("MAGPIE_GCAL_ALEX_REFRESH_TOKEN", "alex-only");
  vi.stubEnv("MAGPIE_GCAL_ALEX_CALENDAR_ID", "work@example.test");
  vi.stubEnv("MAGPIE_GCAL_SAM_REFRESH_TOKEN", undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("never crosses resident boundaries, including via configuration", async () => {
  expect(manifest.config.safeParse({ ...manifest.defaults, calendarId: "other" }).success).toBe(
    false,
  );
  expect(gcalConfigured("sam")).toBe(false);
  expect(render(await load({ audience: "sam" }))).toContain("Calendar not connected");
  for (const audience of ["guest", "shared"] as const) {
    await expect(load({ audience })).rejects.toThrow("Resident required");
  }
  expect(network).not.toHaveBeenCalled();
});

it("keeps previews offline and limits timeline variants", async () => {
  expect(render(await load({ preview: true }))).toContain("hidden in preview");
  const sample = await load({ mode: "morning" });
  expect(render(sample, "glance")).toContain("Design review");
  expect(render(sample, "glance")).not.toContain("Lunch");
  expect(render(sample, "focus")).toContain("Climbing");
  expect(render(await load({ mode: "evening" }))).toContain("6:45 PM");
  expect(network).not.toHaveBeenCalled();
});

it("requests only calendar fields needed and preserves local days across UTC midnight", async () => {
  network.mockResolvedValueOnce(Response.json({ access_token: "access" })).mockResolvedValueOnce(
    Response.json({
      items: [
        { start: { date: "2026-05-12" }, description: "sensitive" },
        { start: { dateTime: "2026-05-13T02:30:00Z" }, summary: "<img>" + "a".repeat(100) },
        { start: { date: "2026-05-13" }, summary: "Holiday" },
      ],
    }),
  );
  const result = manifest.data.parse(await load());
  const [[tokenUrl, post], [url, get]] = network.mock.calls;
  expect(tokenUrl).toBe("https://oauth2.googleapis.com/token");
  expect((post?.body as URLSearchParams).get("refresh_token")).toBe("alex-only");
  expect(get?.headers).toEqual({ Authorization: "Bearer access" });
  expect(String(url)).toContain("/work%40example.test/events?");
  expect((url as URL).searchParams.get("fields")).toBe(
    "items(status,summary,start(date,dateTime),iCalUID,visibility)",
  );
  expect(result.rows.map((row) => row.when)).toEqual(["All day", "7:30 PM", "05-13 · All day"]);
  expect(result.rows[0].label).toBe("Busy");
  expect(render(result)).toContain("&lt;img&gt;");
  expect(JSON.stringify(result)).not.toMatch(/sensitive|alex-only|access|example.test/);
});

it("distinguishes no upcoming events from a failed response and hides upstream errors", async () => {
  network
    .mockResolvedValueOnce(Response.json({ access_token: "access" }))
    .mockResolvedValueOnce(Response.json({ items: [] }))
    .mockResolvedValueOnce(Response.json({ access_token: "access" }))
    .mockRejectedValueOnce(new Error("private calendar id"));
  expect(render(await load())).toContain("No upcoming events");
  await expect(load()).rejects.toThrow(/^Google Calendar events unavailable$/);
});

it("propagates cancellation during the refresh without querying the calendar", async () => {
  const controller = new AbortController();
  network.mockImplementationOnce(
    (_, init) =>
      new Promise((_, reject) => {
        init!.signal!.addEventListener("abort", () => reject(new Error("abort")));
      }),
  );
  const pending = load({ signal: controller.signal });
  controller.abort();
  await expect(pending).rejects.toThrow("interrupted");
  expect(network).toHaveBeenCalledTimes(1);
});
