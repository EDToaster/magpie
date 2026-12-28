// Server-only module entry points. All observations are synthetic.
import type { Providers } from "../packages/sdk";

export const providers: Providers = {
  clock: ({ period, preferences }) => {
    const am = period === "morning",
      twelve = preferences.hourCycle === 12;
    return {
      kind: "clock",
      date: "Tuesday, May 12",
      time: twelve ? (am ? "8:42" : "6:12") : am ? "08:42" : "18:12",
      suffix: twelve ? (am ? "AM" : "PM") : "",
    };
  },
  weather: ({ period, preferences }) => {
    const am = period === "morning",
      rain = preferences.weather === "precipitation";
    return {
      kind: "weather",
      degrees: am ? "14°" : "12°",
      conditions: rain ? (am ? "20% rain" : "60% rain") : am ? "Partly cloudy" : "Light rain",
      rain: rain || !am,
    };
  },
  agenda: ({ period, audience, name, preferences }) => {
    const am = period === "morning";
    const events: [number, string][] = !am
      ? [
          [1125, "Dinner with Jo"],
          [1200, "Evening walk"],
          [1290, "Read"],
        ]
      : audience === "alex"
        ? [
            [540, "Design review"],
            [750, "Lunch with Jo"],
            [1080, "Climbing"],
          ]
        : [
            [570, "Pilates"],
            [660, "Team meeting"],
            [1140, "Dinner at Kissa"],
          ];
    const rows = events.slice(0, preferences.limit).map(([minutes, label]): [string, string] => {
      const h = Math.floor(minutes / 60),
        m = String(minutes % 60).padStart(2, "0");
      const time =
        preferences.hourCycle === 12
          ? (h % 12 || 12) + ":" + m + (h < 12 ? " AM" : " PM")
          : String(h).padStart(2, "0") + ":" + m;
      return [time, label];
    });
    return { kind: "agenda", title: (am ? "Good morning, " : "Good evening, ") + name, rows };
  },
  departures: ({ period, preferences }) => {
    const am = period === "morning";
    const rows: [string, string][] = am
      ? [
          ["4 min", "99  ·  Broadway"],
          ["9 min", "14  ·  Downtown"],
          ["15 min", "99  ·  Broadway"],
        ]
      : [
          ["3 min", "14  ·  UBC"],
          ["8 min", "99  ·  UBC"],
          ["17 min", "14  ·  UBC"],
        ];
    return {
      kind: "departures",
      title: am ? "Next departures" : "Heading home",
      rows: rows.slice(0, preferences.limit),
    };
  },
  notice: ({ period }) => ({
    kind: "notice",
    title: "At home",
    body:
      period === "morning"
        ? "The grocery delivery arrives between 10 and 11."
        : "Recycling goes out tonight. Pickup is at 7 tomorrow.",
  }),
};
