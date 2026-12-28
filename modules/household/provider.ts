import type { Provider } from "../../packages/sdk/contract";
import type { z } from "zod";
import type { notice, departures } from "./manifest";

export const transit: Provider<
  z.infer<typeof departures.config>,
  z.infer<typeof departures.data>
> = {
  refreshMs: 60000,
  expireMs: 120000,
  load({ limit }, { mode }) {
    const morning = mode !== "evening";
    const rows: [string, string][] = morning
      ? [
          ["4 min", "99 · Broadway"],
          ["9 min", "14 · Downtown"],
          ["15 min", "99 · Broadway"],
        ]
      : [
          ["3 min", "14 · UBC"],
          ["8 min", "99 · UBC"],
          ["17 min", "14 · UBC"],
        ];
    return {
      title: mode === "live" ? "Sample departures" : morning ? "Next departures" : "Heading home",
      rows: rows.slice(0, limit),
    };
  },
};
export const board: Provider<z.infer<typeof notice.config>, z.infer<typeof notice.data>> = {
  refreshMs: 60000,
  expireMs: 120000,
  load({ message }, { mode }) {
    return {
      title: mode === "live" && !message ? "Sample notice" : "At home",
      body:
        message ||
        (mode === "evening"
          ? "Recycling goes out tonight. Pickup is at 7 tomorrow."
          : "The grocery delivery arrives between 10 and 11."),
    };
  },
};
