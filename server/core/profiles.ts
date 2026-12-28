import { z } from "zod";
import household from "../../examples/household.json";
import { registry } from "../../modules/registry";
import type { Instance, Options, Profile } from "../../packages/sdk";

const feature = z.enum(["agenda", "departures", "notice"]);
const legacy = z.strictObject({
  hourCycle: z.union([z.literal(12), z.literal(24)]),
  weather: z.enum(["current", "precipitation", "hidden"]),
  limit: z.int().min(1).max(3),
  enabled: z.array(feature).min(1).max(3),
  pin: feature.nullable(),
});
const revision = z.int().nonnegative();
export const saved = z.strictObject({
  version: z.literal(2),
  revision,
  alex: registry.profile,
  sam: registry.profile,
});
export type Settings = z.infer<typeof saved>;

function instance(id: string, kind: string, options: Options = {}, priority = 50): Instance {
  return {
    id,
    kind,
    options: { ...registry.get(kind).defaults, ...options },
    priority,
    enabled: true,
    pinned: false,
  };
}
const kinds = {
  agenda: { id: "today", kind: "gcal", name: "Today" },
  departures: { id: "commute", kind: "departures", name: "Commute" },
  notice: { id: "message", kind: "notice", name: "Household" },
};
function upgrade({ hourCycle, weather, limit, enabled, pin }: z.infer<typeof legacy>): Profile {
  const clock = instance("time", "clock", { hourCycle }, 80);
  const outside = instance("outside", "weather", weather === "hidden" ? {} : { view: weather }, 60);
  outside.enabled = weather !== "hidden";
  const modules = [clock, outside];
  const views = [];
  for (const key of new Set([...enabled, ...feature.options])) {
    const { id, kind, name } = kinds[key];
    const options: Options =
      key === "agenda" ? { hourCycle, limit } : key === "departures" ? { limit } : {};
    const item = instance(id, kind, options, enabled[0] === key ? 55 : 45);
    item.enabled = enabled.includes(key);
    item.pinned = key === pin;
    modules.push(item);
    if (item.enabled) views.push({ id, name, modules: [clock.id, outside.id, id] });
  }
  return registry.profile.parse({ modules, views });
}
const oldSettings = z.strictObject({ revision, alex: legacy, sam: legacy });
export function decodeSettings(raw: unknown): Settings {
  if (typeof raw === "object" && raw !== null && "version" in raw) return saved.parse(raw);
  const old = oldSettings.parse(raw);
  return { version: 2, revision: old.revision, alex: upgrade(old.alex), sam: upgrade(old.sam) };
}

export function initialSettings(): Settings {
  function resident(id: "alex" | "sam") {
    const { primary, supporting } = household.residents[id];
    return upgrade(
      legacy.parse({
        hourCycle: supporting.find((m) => m.kind === "clock")?.hourCycle,
        weather: supporting.find((m) => m.kind === "weather")?.view,
        limit: primary.limit,
        pin: null,
        enabled: [primary.kind, primary.kind === "agenda" ? "departures" : "agenda", "notice"],
      }),
    );
  }
  return { version: 2, revision: 0, alex: resident("alex"), sam: resident("sam") };
}

// Public encounters never borrow a resident's module settings or data.
export const publicProfiles = {
  guest: [instance("time", "clock"), instance("outside", "weather")],
  shared: [instance("time", "clock"), instance("message", "notice")],
};
