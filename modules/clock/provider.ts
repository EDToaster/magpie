import type { Provider } from "../../packages/sdk/contract";
import type { ClockConfig, ClockData } from "./manifest";

export const provider: Provider<ClockConfig, ClockData> = {
  refreshMs: 3_600_000,
  expireMs: 86_400_000,
  load(config, { mode, now }) {
    const live = mode === "live";
    // Preview wall times are fixed across zones; format them in UTC on the display.
    const timestamp = live
      ? now.getTime()
      : mode === "morning"
        ? Date.UTC(2026, 4, 12, 8, 42)
        : Date.UTC(2026, 4, 12, 18, 12);
    return { ...config, live, timestamp };
  },
};
