import { afterEach, expect, it, vi } from "vitest";
import { manifest } from "../modules/weather/manifest";
import { provider } from "../modules/weather/provider";
import type { Context } from "../packages/sdk/contract";

const ctx: Context = {
  mode: "live",
  preview: true,
  audience: "guest",
  name: "Visitor",
  timeZone: "UTC",
  now: new Date(0),
  signal: new AbortController().signal,
};
const current = { temperature_2m: 10.5, is_day: 0, weather_code: 2 };
const hourly = {
  time: ["2026-05-01T23:00", "2026-05-02T00:00", "2026-05-02T01:00", "2026-05-02T02:00"],
  temperature_2m: [11, 10, 9, 8],
  precipitation_probability: [80, 0, 25, 50],
};
afterEach(() => {
  vi.unstubAllGlobals();
});
it("uses deterministic examples offline and converts units", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  expect(await provider.load(manifest.defaults, { ...ctx, mode: "morning" })).toMatchObject({
    degrees: 14,
    conditions: "Partly cloudy",
    live: false,
  });
  expect(
    await provider.load(
      { ...manifest.defaults, units: "fahrenheit", view: "precipitation" },
      { ...ctx, mode: "evening" },
    ),
  ).toMatchObject({ degrees: 54, conditions: "60% rain" });
  expect(fetch).not.toHaveBeenCalled();
});
it("uses city-local hours across midnight, omitting the current slot in live previews", async () => {
  const fetch = vi.fn(async (url: URL) => Response.json({ current, hourly }));
  vi.stubGlobal("fetch", fetch);
  const data = manifest.data.parse(
    await provider.load({ ...manifest.defaults, view: "forecast", units: "fahrenheit" }, ctx),
  );
  expect(data).toMatchObject({
    live: true,
    icon: "cloudMoon",
    degrees: 51,
    hours: [
      { label: "00:00", degrees: 50, chance: 0 },
      { label: "01:00", degrees: 48, chance: 25 },
      { label: "02:00", degrees: 46, chance: 50 },
    ],
  });
  const url = fetch.mock.calls[0][0];
  expect(url.searchParams.get("latitude")).toBe("49.28");
  expect(url.href).not.toContain(ctx.name);
});
it("does not require hourly data for current conditions", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ current }));
  expect(await provider.load(manifest.defaults, ctx)).toMatchObject({
    conditions: "Partly cloudy",
    hours: [],
  });
});
it.each([
  Response.json({ current, hourly: { ...hourly, precipitation_probability: [80, null, 25, 50] } }),
  new Response(null, { status: 503 }),
])("rejects unusable forecasts rather than displaying fixture data", async (response) => {
  vi.stubGlobal("fetch", async () => response);
  await expect(
    provider.load({ ...manifest.defaults, view: "precipitation" }, ctx),
  ).rejects.toThrow();
});
it("propagates host cancellation to an in-flight request", async () => {
  const controller = new AbortController();
  vi.stubGlobal(
    "fetch",
    (_url: URL, { signal }: RequestInit) =>
      new Promise((_, reject) => signal!.addEventListener("abort", () => reject(signal!.reason))),
  );
  const loading = provider.load(manifest.defaults, { ...ctx, signal: controller.signal });
  controller.abort();
  await expect(loading).rejects.toMatchObject({ name: "AbortError" });
});
