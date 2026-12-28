import { expect, it } from "vitest";
import { homeConfig, readHome } from "../server/core/home";
import { Session } from "../server/core/session";
import { openStore } from "../server/core/store";
import { initialSettings } from "../server/core/profiles";
import { snapshot } from "../packages/protocol";
import type { Runtime } from "../packages/sdk/runtime";

const seed = initialSettings();
const profile = (kind: string) => ({
  modules: seed.alex.modules.filter((m) => m.kind === kind),
  views: [],
});
const home = homeConfig.parse({
  labels: { alex: "Avery", sam: "Jules" },
  defaultResident: "sam",
  timeZone: "America/Toronto",
  profiles: { alex: profile("clock"), sam: profile("weather") },
});
const runtime: Pick<Runtime, "read"> = {
  read: (_, m, ctx) => ({ id: m.id, kind: m.kind, data: ctx.name, status: "ready" }),
};

it("starts with the configured resident in live mode and routes manual and automatic selection identically", () => {
  const session = new Session(runtime, "home", false, home);
  const settings = { ...seed, ...home.profiles };
  const read = () => snapshot.parse(session.snapshot(settings));
  expect(read()).toMatchObject({
    audience: "sam",
    period: "live",
    residentLabels: home.labels,
    tiles: [{ kind: "weather", data: "Jules" }],
  });
  expect(() => session.update({ type: "period", value: "morning" }, settings)).toThrow();
  session.update({ type: "module.focus", value: "outside" }, settings);
  session.selectAudience("alex");
  expect(read()).toMatchObject({ focus: null, tiles: [{ kind: "clock", data: "Avery" }] });
  session.update({ type: "audience", value: "sam" }, settings);
  expect(read().tiles.map((t) => t.kind)).toEqual(["weather"]);
  session.selectAudience("shared");
  expect(read().settings).toBeNull();
  expect(read().tiles.some((t) => t.kind === "notice")).toBe(false);
});
it("uses the home file only for initial module preferences and rejects it in previews", () => {
  const store = openStore(":memory:", home.profiles);
  try {
    const first = store.load("home");
    expect(first.sam).toEqual(home.profiles.sam);
    first.sam.modules[0].pinned = true;
    store.save("home", first);
    expect(store.load("home").sam.modules[0].pinned).toBe(true);
    expect(() => readHome("private.json", true)).toThrow(/preview/);
  } finally {
    store.close();
  }
});
