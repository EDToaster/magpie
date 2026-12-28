import { z } from "zod";
import { defineModule } from "../../packages/sdk/contract";

const city = z.enum(["Vancouver", "Seattle", "Toronto", "London", "Tokyo"]);
const config = z.object({
  location: city,
  units: z.enum(["celsius", "fahrenheit"]),
  view: z.enum(["current", "precipitation", "forecast"]),
});
const data = config.extend({
  live: z.boolean(),
  degrees: z.number().int(),
  conditions: z.string().min(1),
  icon: z.enum(["sun", "moon", "cloudSun", "cloudMoon", "cloud", "fog", "rain", "snow", "storm"]),
  hours: z
    .array(
      z.object({
        label: z.string(),
        degrees: z.number().int(),
        chance: z.number().int().min(0).max(100),
      }),
    )
    .max(3),
});
export type Settings = z.infer<typeof config>;
export type Weather = z.infer<typeof data>;

export const manifest = defineModule<Settings, Weather>({
  kind: "weather",
  title: "Weather",
  version: 1,
  public: true,
  role: "support",
  description: "Current conditions and the next three hours for a city.",
  variants: ["glance", "compact", "standard", "expanded", "focus"],
  defaults: { location: "Vancouver", units: "celsius", view: "current" },
  config,
  data,
  fields: [
    {
      key: "location",
      type: "select",
      label: "City",
      options: city.options.map((value) => ({ label: value, value })),
    },
    {
      key: "units",
      type: "select",
      label: "Temperature",
      options: [
        { label: "Celsius", value: "celsius" },
        { label: "Fahrenheit", value: "fahrenheit" },
      ],
    },
    {
      key: "view",
      type: "select",
      label: "Show",
      options: [
        { label: "Current conditions", value: "current" },
        { label: "Precipitation chance", value: "precipitation" },
        { label: "Three-hour forecast", value: "forecast" },
      ],
    },
  ],
});
