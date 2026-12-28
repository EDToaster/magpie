import { expect, it } from "vitest";
import type { Candidate } from "../packages/sdk/contract";
import { layout } from "../packages/layout/engine";

const wide = { width: 1440, height: 900 };
const phone = { width: 330, height: 700 };
function item(id: string, overrides: Partial<Candidate> = {}): Candidate {
  return {
    id,
    kind: id,
    role: "feature",
    variants: ["glance", "compact", "standard", "expanded", "focus"],
    pinned: false,
    priority: 0,
    score: 1,
    ...overrides,
  };
}
const clock = item("clock", { role: "anchor" });
const weather = item("weather", { role: "support" });
const agenda = item("agenda");

it("honors a named view with two clocks even alongside weather and an agenda", () => {
  const tokyo = { ...clock, id: "tokyo" };
  const slots = layout([clock, tokyo, weather, agenda], wide, null, true);
  expect(slots.map((p) => p.id)).toEqual(["clock", "tokyo", "weather", "agenda"]);
});

it("keeps the anchor above support next to the agenda, collapsing absent groups", () => {
  expect(layout([weather, clock, agenda], wide, null)).toEqual([
    { id: "weather", column: 1, row: 2, variant: "standard" },
    { id: "clock", column: 1, row: 1, variant: "standard" },
    { id: "agenda", column: 2, row: 1, variant: "standard" },
  ]);
  expect(layout([agenda], wide, null)).toEqual([
    { id: "agenda", column: 1, row: 1, variant: "expanded" },
  ]);
  expect(layout([clock], { width: 0, height: 300 }, null)).toEqual([]);
});

it("reserves three feature pins before higher-ranked modules without collisions", () => {
  const pins = ["a", "b", "c"].map((id) => item(id, { pinned: true, score: 0 }));
  const pool = [clock, weather, item("high", { score: 100 }), ...pins];
  for (const size of [wide, phone]) {
    const result = layout(pool, size, null);
    expect(result.map((p) => p.id)).toEqual(["a", "b", "c", "clock"]);
    expect(new Set(result.map((p) => p.column + ":" + p.row)).size).toBe(4);
  }
});

it("combines preference and relevance with stable ties and excludes idle modules", () => {
  const pool = [
    item("idle", { priority: 100, score: 0 }),
    agenda,
    item("first", { score: 5 }),
    item("second", { priority: 4 }),
    item("third", { score: 5 }),
    clock,
    weather,
  ];
  const initial = [...pool];
  expect(layout(pool, wide, null).map((p) => p.id)).toEqual([
    "first",
    "second",
    "clock",
    "weather",
  ]);
  expect(pool).toEqual(initial);
});

it("stacks compact variants in portrait and uses only declared sizes", () => {
  const limited = item("limited", { variants: ["glance", "standard", "focus"] });
  expect(layout([clock, limited], phone, null)).toEqual([
    { id: "clock", column: 1, row: 1, variant: "compact" },
    { id: "limited", column: 1, row: 2, variant: "glance" },
  ]);
  expect(layout([item("modal", { variants: ["focus"] })], wide, null)).toEqual([]);
});

it("focus supersedes pins but cannot restore a removed candidate", () => {
  const pin = item("pinned", { pinned: true, variants: ["standard"] });
  expect(layout([pin, { ...agenda, score: 0 }], phone, "agenda")).toEqual([
    { id: "agenda", column: 1, row: 1, variant: "focus" },
  ]);
  expect(layout([pin], wide, "agenda")).toEqual([
    { id: "pinned", column: 1, row: 1, variant: "standard" },
  ]);
  expect(layout([pin, agenda], wide, "pinned")).toEqual(layout([pin], wide, null));
});
