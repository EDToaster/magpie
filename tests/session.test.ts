import { describe, expect, it } from "vitest";
import { Session, initialSettings } from "../server/core/session";
import { actions, snapshot } from "../packages/protocol";
import { openStore } from "../server/core/store";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

describe("a visit", () => {
  it("adapts by period but yields to an explicit view until Home", () => {
    const session = new Session(),
      settings = initialSettings();
    expect(session.snapshot(settings).selected).toBe("agenda");
    session.update({ type: "period", value: "evening" }, settings);
    expect(session.snapshot(settings).selected).toBe("notice");
    session.update({ type: "view.select", value: "departures" }, settings);
    session.update({ type: "period", value: "morning" }, settings);
    expect(session.snapshot(settings).selected).toBe("departures");
    session.update({ type: "view.home" }, settings);
    expect(session.snapshot(settings).selected).toBe("agenda");
  });
  it("keeps pins across departure, not overrides; respects disabled features", () => {
    const session = new Session(),
      settings = initialSettings();
    settings.alex.pin = "departures";
    settings.alex.enabled = ["agenda", "departures"];
    session.update({ type: "view.next" }, settings);
    expect(session.snapshot(settings).selected).toBe("agenda");
    session.update({ type: "leave" }, settings);
    expect(session.snapshot(settings).selected).toBe("departures");
    expect(() => session.update({ type: "view.select", value: "notice" }, settings)).toThrow();
  });
  it.each(["guest", "shared"] as const)(
    "clears previous data and rejects personal actions for %s",
    (value) => {
      const session = new Session(),
        settings = initialSettings();
      session.update({ type: "view.select", value: "agenda" }, settings);
      session.update({ type: "audience", value }, settings);
      const view = snapshot.parse(session.snapshot(settings));
      expect(view.settings).toBeNull();
      expect(view.override).toBe(false);
      expect(view.tiles.map((t) => t.kind)).toEqual(
        value === "guest" ? ["clock", "weather"] : ["clock", "notice"],
      );
      expect(() => session.update({ type: "view.previous" }, settings)).toThrow();
      expect(() =>
        session.update(
          { type: "configure", resident: "alex", revision: 0, value: settings.alex },
          settings,
        ),
      ).toThrow();
    },
  );
  it("does not lose a concurrent edit or mutate the other resident", () => {
    const session = new Session(),
      settings = initialSettings();
    const action = {
      type: "configure",
      resident: "alex",
      revision: 0,
      value: { ...settings.alex, limit: 1 },
    } as const;
    const next = session.update(action, settings);
    expect(() => session.update(action, next)).toThrow(/elsewhere/);
    expect(next.sam).toEqual(settings.sam);
    expect(session.snapshot(next).tiles.find((t) => t.kind === "agenda")?.rows).toHaveLength(1);
  });
  it("rejects a pin on a disabled feature and a forged audience", () => {
    const value = { ...initialSettings().alex, enabled: ["agenda"], pin: "departures" };
    expect(
      actions.safeParse({ type: "configure", resident: "alex", revision: 0, value }).success,
    ).toBe(false);
    expect(actions.safeParse({ type: "audience", value: "unknown" }).success).toBe(false);
  });
  it("keeps preferences across restarts and separates households", () => {
    const dir = mkdtempSync(join(tmpdir(), "magpie-")),
      file = join(dir, "test.sqlite");
    try {
      const first = openStore(file),
        settings = first.load("one");
      settings.sam.pin = "notice";
      first.save("one", settings);
      first.close();
      const second = openStore(file);
      expect(second.load("one").sam.pin).toBe("notice");
      expect(second.load("two").sam.pin).toBeNull();
      second.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
