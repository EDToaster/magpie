import { type Preferences, type Feature, type Period } from "../sdk";

// One feature slot for the first renderer. Stable preference order breaks ties.
// Pins affect adaptive Home, never an explicit navigation command.
export function select(settings: Preferences, period: Period, manual: Feature | null) {
  const { enabled, pin } = settings;
  if (manual && enabled.includes(manual)) return manual;
  if (pin && enabled.includes(pin)) return pin;
  if (period === "evening" && enabled.includes("notice")) return "notice";
  return enabled[0];
}

export function step(choices: Feature[], active: Feature, delta: 1 | -1) {
  return choices[(choices.indexOf(active) + delta + choices.length) % choices.length];
}
