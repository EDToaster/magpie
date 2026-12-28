import household from "../../examples/household.json";
import { select, step } from "../../packages/layout/select";
import { type Action, type Snapshot } from "../../packages/protocol";
import {
  catalog,
  preferences,
  type Audience,
  type Feature,
  type Period,
  type Preferences,
  type ProviderContext,
  type Tile,
} from "../../packages/sdk";
import { providers } from "../../modules/fixtures";
import { z } from "zod";

export const saved = z.strictObject({
  revision: z.int().nonnegative(),
  alex: preferences,
  sam: preferences,
});
export type Settings = z.infer<typeof saved>;

// Import fixture options explicitly. Primary sets the initial preference, never a pin.
export function initialSettings(): Settings {
  function resident(id: "alex" | "sam") {
    const { primary, supporting } = household.residents[id];
    const enabled = [primary.kind, primary.kind === "agenda" ? "departures" : "agenda", "notice"];
    return preferences.parse({
      enabled,
      pin: null,
      limit: primary.limit,
      hourCycle: supporting.find((s) => s.kind === "clock")?.hourCycle,
      weather: supporting.find((s) => s.kind === "weather")?.view,
    });
  }
  return { revision: 0, alex: resident("alex"), sam: resident("sam") };
}

export class Session {
  audience: Audience = "alex";
  period: Period = "morning";
  manual: Feature | null = null;
  private revision = 0;

  update(action: Action, settings: Settings): Settings {
    switch (action.type) {
      case "configure":
        if (action.resident !== this.audience) throw Error("Choose a resident before editing.");
        if (settings.revision !== action.revision)
          throw Error("Settings changed elsewhere. Review the latest version.");
        return { ...settings, revision: settings.revision + 1, [action.resident]: action.value };
      case "period":
        this.period = action.value;
        break;
      case "audience":
        this.audience = action.value;
        this.manual = null;
        break;
      case "leave":
      case "view.home":
        this.manual = null;
        break;
      default: {
        if (this.audience === "shared" || this.audience === "guest")
          throw Error("This view is unavailable.");
        const prefs = settings[this.audience];
        if (action.type === "view.select") {
          if (!prefs.enabled.includes(action.value)) throw Error("Enable this view first.");
          this.manual = action.value;
        } else
          this.manual = step(
            prefs.enabled,
            select(prefs, this.period, this.manual),
            action.type === "view.next" ? 1 : -1,
          );
      }
    }
    return settings;
  }

  snapshot(settings: Settings): Snapshot {
    const { audience, period } = this;
    const resident = audience === "alex" || audience === "sam" ? audience : null;
    const prefs = resident ? settings[resident] : null;
    if (this.manual && !prefs?.enabled.includes(this.manual)) this.manual = null;
    const selected = prefs
      ? select(prefs, period, this.manual)
      : audience === "shared"
        ? "notice"
        : null;
    const publicSettings: Preferences = {
      hourCycle: 24,
      weather: audience === "guest" ? "current" : "hidden",
      enabled: ["notice"],
      pin: null,
      limit: 1,
    };
    const context: ProviderContext = {
      audience,
      period,
      preferences: prefs ?? publicSettings,
      name: resident ? household.residents[resident].displayName : "",
    };
    const tiles: Tile[] = [providers.clock(context)];
    if (context.preferences.weather !== "hidden") tiles.push(providers.weather(context));
    if (selected && (resident || catalog[selected].public))
      tiles.push(providers[selected](context));
    return {
      type: "snapshot",
      revision: ++this.revision,
      audience,
      period,
      selected,
      override: !!this.manual,
      settingsRevision: settings.revision,
      settings: prefs,
      tiles,
    };
  }
}
