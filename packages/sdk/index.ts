import { z } from "zod";

// Keep the catalog serializable. Neither providers nor renderers belong in it.
export const audience = z.enum(["alex", "sam", "guest", "shared"]);
export const period = z.enum(["morning", "evening"]);
export const feature = z.enum(["agenda", "departures", "notice"]);
export type Audience = z.infer<typeof audience>;
export type Period = z.infer<typeof period>;
export type Feature = z.infer<typeof feature>;

export const catalog = {
  clock: { title: "Clock", slot: "time", public: true },
  weather: { title: "Weather", slot: "conditions", public: true },
  agenda: { title: "Agenda", slot: "feature", public: false },
  departures: { title: "Commute", slot: "feature", public: false },
  notice: { title: "Household", slot: "feature", public: true },
} as const;
export type Kind = keyof typeof catalog;

export const preferences = z
  .strictObject({
    hourCycle: z.union([z.literal(12), z.literal(24)]),
    weather: z.enum(["current", "precipitation", "hidden"]),
    limit: z.int().min(1).max(3),
    enabled: z.array(feature).min(1).max(3),
    pin: feature.nullable(),
  })
  .refine(
    (p) => new Set(p.enabled).size === p.enabled.length && (!p.pin || p.enabled.includes(p.pin)),
    "Enable each view only once and pin an enabled view.",
  );
export type Preferences = z.infer<typeof preferences>;
export const fields = [
  {
    key: "hourCycle",
    label: "Clock",
    options: [
      [12, "12 h"],
      [24, "24 h"],
    ],
  },
  {
    key: "weather",
    label: "Weather",
    options: [
      ["current", "Now"],
      ["precipitation", "Rain"],
      ["hidden", "Off"],
    ],
  },
  {
    key: "limit",
    label: "Agenda & transit rows",
    options: [
      [1, "1"],
      [2, "2"],
      [3, "3"],
    ],
  },
] as const;

const row = z.tuple([z.string(), z.string()]);
export const tile = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("clock"), date: z.string(), time: z.string(), suffix: z.string() }),
  z.object({
    kind: z.literal("weather"),
    degrees: z.string(),
    conditions: z.string(),
    rain: z.boolean(),
  }),
  z.object({ kind: z.literal("agenda"), title: z.string(), rows: z.array(row) }),
  z.object({ kind: z.literal("departures"), title: z.string(), rows: z.array(row) }),
  z.object({ kind: z.literal("notice"), title: z.string(), body: z.string() }),
]);
export type Tile = z.infer<typeof tile>;
export type ProviderContext = {
  audience: Audience;
  period: Period;
  preferences: Preferences;
  name: string;
};
export type Providers = { [K in Kind]: (ctx: ProviderContext) => Extract<Tile, { kind: K }> };
