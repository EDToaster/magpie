import { describe, expect, it, vi } from "vitest";
import { Session } from "../server/core/session";
import { initialSettings } from "../server/core/profiles";
import { actions, snapshot } from "../packages/protocol";
import { Runtime } from "../packages/sdk/runtime";
import { registry } from "../modules/registry";
import { providers } from "../modules/providers";
import { openStore } from "../server/core/store";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function visit() {
  const runtime = new Runtime({ registry, providers, onChange() {} });
  const session = new Session(runtime, "house", true);
  const settings = initialSettings();
  const read = () => snapshot.parse(session.snapshot(settings));
  const kinds = () => read().tiles.map((t) => t.kind);
  return { session, settings, read, kinds };
}

describe("a visit", () => {
  it("accepts existing profiles, validates theme IDs and keeps the choice resident-specific", () => {
    const { session, settings } = visit();
    const command = (theme: string) => ({
      type: "configure",
      resident: "alex",
      revision: settings.revision,
      value: { ...settings.alex, theme },
    });
    expect(actions.safeParse(command("missing")).success).toBe(false);
    const updated = session.update(actions.parse(command("soundings")), settings);
    expect(updated.alex).toEqual({ ...settings.alex, theme: "soundings" });
    expect(snapshot.parse(session.snapshot(updated)).settings?.theme).toBe("soundings");
    session.selectAudience("sam");
    expect(snapshot.parse(session.snapshot(updated)).settings?.theme).toBeUndefined();
    session.selectAudience("guest");
    expect(session.snapshot(updated).settings).toBeNull();
  });

  it("adapts Home but keeps a manual choice through period changes and focus", () => {
    const { session, settings, kinds, read } = visit();
    expect(kinds()).toEqual(["clock", "weather", "gcal"]);
    session.update({ type: "period", value: "evening" }, settings);
    expect(kinds()).toEqual(["clock", "weather", "notice"]);
    session.update({ type: "view.select", value: "commute" }, settings);
    session.update({ type: "period", value: "morning" }, settings);
    expect(kinds()).toEqual(["clock", "weather", "departures"]);
    session.update({ type: "module.focus", value: "today" }, settings);
    expect(read().focus).toBe("today");
    session.update({ type: "navigation.back" }, settings);
    expect(read()).toMatchObject({ focus: null, selected: "commute" });
    expect(kinds()).not.toContain("gcal");
    session.update({ type: "view.home" }, settings);
    expect(kinds()).toContain("gcal");
  });

  it("keeps Home pins out of named views and respects the view's own order", () => {
    const { session, settings, kinds, read } = visit();
    settings.alex.modules.find((m) => m.id === "commute")!.pinned = true;
    expect(kinds()).toContain("departures");
    settings.alex.views[0].modules = ["today", "time"];
    session.update({ type: "view.next" }, settings);
    expect(read().selected).toBe("today");
    expect(kinds()).not.toContain("departures");
    expect(
      read()
        .candidates.sort((a, b) => b.priority - a.priority)
        .map((c) => c.id),
    ).toEqual(["today", "time"]);
    session.update({ type: "view.previous" }, settings);
    expect(read().selected).toBe("message");
  });

  it("removes personal data on departure, preserving pins but not dismissals", () => {
    const { session, settings, kinds, read } = visit();
    settings.alex.modules.find((m) => m.id === "commute")!.pinned = true;
    session.update({ type: "module.dismiss", value: "commute" }, settings);
    expect(kinds()).not.toContain("departures");
    session.update({ type: "leave" }, settings);
    expect(read()).toMatchObject({ audience: "guest", settings: null, dismissed: [] });
    expect(kinds()).toEqual(["clock", "weather"]);
    session.update({ type: "audience", value: "alex" }, settings);
    expect(kinds()).toContain("departures");
  });

  it.each(["guest", "shared"] as const)(
    "clears prior focus and rejects personal actions as %s",
    (value) => {
      const { session, settings, kinds, read } = visit();
      session.update({ type: "view.select", value: "today" }, settings);
      session.update({ type: "module.focus", value: "today" }, settings);
      session.update({ type: "audience", value }, settings);
      expect(read()).toMatchObject({ selected: null, focus: null, settings: null });
      expect(kinds()).toEqual(value === "guest" ? ["clock", "weather"] : ["clock", "notice"]);
      expect(() => session.update({ type: "module.focus", value: "today" }, settings)).toThrow();
      expect(() =>
        session.update(
          { type: "configure", resident: "alex", revision: 0, value: settings.alex },
          settings,
        ),
      ).toThrow();
    },
  );

  it("rejects stale edits and clears focus when another editor disables its module", () => {
    const { session, settings } = visit();
    session.update({ type: "module.focus", value: "today" }, settings);
    const value = structuredClone(settings.alex);
    value.modules.find((m) => m.id === "today")!.enabled = false;
    const action = actions.parse({ type: "configure", resident: "alex", revision: 0, value });
    const next = session.update(action, settings);
    expect(() => session.update(action, next)).toThrow(/elsewhere/);
    expect(next.sam).toEqual(settings.sam);
    const revised = session.snapshot(next);
    expect(revised.focus).toBeNull();
    expect(revised.tiles.some((t) => t.kind === "gcal")).toBe(false);
    expect(actions.safeParse({ type: "audience", value: "unknown" }).success).toBe(false);
  });

  it("does not send a late private provider result to the next audience", async () => {
    let resolve!: (payload: unknown) => void;
    const response = new Promise((r) => {
      resolve = r;
    });
    const onChange = vi.fn();
    const runtime = new Runtime({
      registry,
      providers: { ...providers, gcal: { ...providers.gcal, load: () => response } },
      onChange,
    });
    const session = new Session(runtime, "house");
    const settings = initialSettings();
    expect(session.snapshot(settings).tiles.find((t) => t.kind === "gcal")?.status).toBe("loading");
    session.update({ type: "audience", value: "guest" }, settings);
    onChange.mockClear();
    resolve({ title: "Private title", rows: [] });
    await new Promise<void>((r) => setImmediate(r));
    expect(onChange).toHaveBeenCalledWith("house");
    expect(JSON.stringify(session.snapshot(settings))).not.toMatch(/Private title|gcal/);
    runtime.close();
  });
});

it("upgrades existing SQLite profiles without resetting the revision or mixing households", () => {
  const dir = mkdtempSync(join(tmpdir(), "magpie-")),
    file = join(dir, "test.sqlite");
  try {
    openStore(file).close();
    const db = new DatabaseSync(file);
    const alex = {
      hourCycle: 12,
      weather: "hidden",
      enabled: ["agenda", "departures"],
      limit: 1,
      pin: "agenda",
    };
    db.prepare("INSERT INTO preferences VALUES (?,?)").run(
      "one",
      JSON.stringify({ revision: 9, alex, sam: { ...alex, pin: "departures" } }),
    );
    db.close();
    const store = openStore(file);
    const settings = store.load("one");
    expect(settings.revision).toBe(9);
    expect(settings.alex.modules.find((m) => m.kind === "gcal")).toMatchObject({
      pinned: true,
      options: { limit: 1, hourCycle: 12 },
    });
    expect(settings.alex.modules.find((m) => m.kind === "weather")?.enabled).toBe(false);
    expect(settings.alex.views.map((v) => v.name)).toEqual(["Today", "Commute"]);
    expect(settings.sam.modules.find((m) => m.kind === "departures")?.pinned).toBe(true);
    store.save("one", settings);
    store.close();
    const next = openStore(file);
    expect(next.load("one")).toEqual(settings);
    expect(next.load("two")).toEqual(initialSettings());
    next.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
