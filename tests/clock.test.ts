import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { manifest } from "../modules/clock/manifest";
import { provider } from "../modules/clock/provider";
import { Renderer, startClock } from "../modules/clock/renderer";
import type { Mode, Variant } from "../packages/sdk/contract";

async function display(mode: Mode, options = {}, variant: Variant = "standard") {
  const data = await provider.load(manifest.config.parse(options), {
    mode,
    now: new Date("2026-01-01T08:05:09Z"),
    timeZone: "America/Vancouver",
    audience: "shared",
    name: "Home",
    signal: new AbortController().signal,
    preview: false,
  });
  return renderToStaticMarkup(
    createElement(Renderer, { data: manifest.data.parse(data), variant }),
  );
}

it("renders the local day and hour at midnight without a 24:xx hour", async () => {
  const local = await display("live");
  expect(local).toContain("Thursday, January 1");
  expect(local).toContain(">00:05<");
  const tokyo = await display("live", {
    timeZone: "Asia/Tokyo",
    showSeconds: true,
    showDate: false,
    showZone: true,
  });
  expect(tokyo).toContain(">Tokyo<");
  expect(tokyo).toContain(">17:05:09<");
  expect(tokyo).not.toContain('class="date"');
});

it("keeps morning and evening previews fixed even in a different zone", async () => {
  const morning = await display("morning", { timeZone: "Asia/Tokyo", hourCycle: 12 });
  expect(morning).toContain("Tuesday, May 12");
  expect(morning).toContain("8:42<small>AM</small>");
  const evening = await display("evening", { hourCycle: 12, showSeconds: true }, "compact");
  expect(evening).toContain("Tue, May 12");
  expect(evening).toContain("6:12:00<small>PM</small>");
  expect(await display("evening")).toContain(">18:12<");
});

afterEach(() => {
  vi.useRealTimers();
});
it.each([1000, 60000])("aligns %i ms ticks and cancels the next update", (interval) => {
  vi.useFakeTimers();
  vi.setSystemTime(987);
  const updates: number[] = [];
  const stop = startClock(interval, (now) => updates.push(now));
  vi.advanceTimersByTime(2 * interval - 987);
  stop();
  vi.advanceTimersByTime(interval);
  expect(updates).toEqual([987, interval, 2 * interval]);
});
