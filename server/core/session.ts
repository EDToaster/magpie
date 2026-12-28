import household from "../../examples/household.json";
import { registry } from "../../modules/registry";
import type { Action, Snapshot } from "../../packages/protocol";
import type { Audience, Candidate, Instance, Mode } from "../../packages/sdk";
import type { Runtime } from "../../packages/sdk/runtime";
import { publicProfiles, type Settings } from "./profiles";
import type { HomeConfig } from "./home";

function recommend(pool: Instance[], mode: Mode) {
  // Prefer the resident's first choice in the morning, a notice in the evening,
  // and real sources over sample content in Live. Profile order breaks ties.
  let best: Instance | undefined;
  let high = -Infinity;
  for (const item of pool) {
    if (registry.get(item.kind).role !== "feature") continue;
    const bonus =
      mode === "evening" && item.kind === "notice"
        ? 35
        : mode === "live" && item.kind === "gcal"
          ? 30
          : 0;
    const rank = item.priority + bonus;
    if (rank > high) {
      best = item;
      high = rank;
    }
  }
  return best?.id;
}

export class Session {
  audience: Audience = "alex";
  period: Mode = "morning";
  private selected: string | null = null;
  private focus: string | null = null;
  private dismissed = new Set<string>();
  private revision = 0;
  constructor(
    private runtime: Pick<Runtime, "read">,
    private householdId: string,
    private preview = false,
    private home?: HomeConfig,
    private calendarAccess?: () => boolean,
  ) {
    if (home) {
      this.period = "live";
      this.selectAudience(home.defaultResident);
    }
  }

  // A future presence adapter can select an audience on its own display session.
  // This is a presentation choice, not authorization to use an external account.
  selectAudience(next: Audience) {
    this.audience = next;
    this.reset();
  }

  private reset() {
    this.selected = null;
    this.focus = null;
    this.dismissed.clear();
  }
  update(action: Action, settings: Settings): Settings {
    switch (action.type) {
      case "configure":
        if (action.resident !== this.audience) throw Error("Choose a resident before editing.");
        if (settings.revision !== action.revision)
          throw Error("Settings changed elsewhere. Review the latest version.");
        return { ...settings, revision: settings.revision + 1, [action.resident]: action.value };
      case "period":
        if (this.home && action.value !== "live") throw Error("This view is unavailable.");
        this.period = action.value;
        break;
      case "audience":
        this.selectAudience(action.value);
        break;
      case "leave":
        this.selectAudience("guest");
        break;
      case "view.home":
        this.reset();
        break;
      default: {
        if (this.audience === "shared" || this.audience === "guest")
          throw Error("This view is unavailable.");
        const { modules, views } = settings[this.audience];
        if (action.type === "navigation.back") {
          if (this.focus) this.focus = null;
          else this.selected = null;
          break;
        }
        if (action.type === "module.focus" || action.type === "module.dismiss") {
          if (!modules.some((m) => m.id === action.value && m.enabled))
            throw Error("Enable this module first.");
          if (action.type === "module.focus") {
            this.dismissed.delete(action.value);
            this.focus = action.value;
          } else {
            this.dismissed.add(action.value);
            if (this.focus === action.value) this.focus = null;
          }
          break;
        }
        if (!views.length) throw Error("Create a view first.");
        if (action.type === "view.select") {
          if (!views.some((v) => v.id === action.value)) throw Error("This view is unavailable.");
          this.selected = action.value;
        } else {
          const i = views.findIndex((v) => v.id === this.selected);
          const delta = action.type === "view.next" ? 1 : -1;
          this.selected =
            views[((i < 0 && delta < 0 ? 0 : i) + delta + views.length) % views.length].id;
        }
        this.focus = null;
      }
    }
    return settings;
  }

  snapshot(settings: Settings): Snapshot {
    const { audience, period } = this;
    const resident = audience === "alex" || audience === "sam" ? audience : null;
    const profile = resident ? settings[resident] : null;
    const modules =
      audience === "guest" || audience === "shared"
        ? publicProfiles[this.home ? "guest" : audience]
        : settings[audience].modules;
    const enabled = modules.filter(
      (m) =>
        m.enabled &&
        (resident || registry.get(m.kind).public) &&
        (m.kind !== "gcal" || !this.calendarAccess || this.calendarAccess()),
    );
    const view = profile?.views.find((v) => v.id === this.selected);
    if (!view) this.selected = null;
    if (!enabled.some((m) => m.id === this.focus)) this.focus = null;
    for (const id of this.dismissed)
      if (!enabled.some((m) => m.id === id)) this.dismissed.delete(id);
    const pool = enabled.filter(
      (m) =>
        !this.dismissed.has(m.id) && (!view || view.modules.includes(m.id) || m.id === this.focus),
    );
    const preferred = recommend(pool, period);
    const candidates: Candidate[] = pool.map(({ id, kind, pinned, priority }) => {
      const { role, variants } = registry.get(kind);
      return {
        id,
        kind,
        role,
        variants,
        pinned: !view && pinned,
        priority: view ? 100 - view.modules.indexOf(id) : priority,
        score: view || role !== "feature" || id === preferred ? 1 : 0,
      };
    });
    const now = new Date();
    const context = {
      audience,
      mode: period,
      now,
      timeZone: this.home?.timeZone ?? household.timeZone,
      preview: this.preview,
      name: resident
        ? (this.home?.labels[resident] ?? household.residents[resident].displayName)
        : "",
    };
    const tiles = pool
      .filter((m, i) => m.pinned || m.id === this.focus || candidates[i].score > 0)
      .map((m) => this.runtime.read(this.householdId, m, context));
    return {
      type: "snapshot",
      residentLabels: this.home?.labels,
      revision: ++this.revision,
      audience,
      period,
      selected: this.selected,
      focus: this.focus,
      dismissed: [...this.dismissed],
      settingsRevision: settings.revision,
      settings: profile,
      candidates,
      tiles,
    };
  }
}
