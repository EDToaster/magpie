import { z } from "zod";
import { defineModule } from "../../packages/sdk/contract";

const zones = [
  "America/Vancouver",
  "America/Los_Angeles",
  "America/Denver",
  "America/Chicago",
  "America/Toronto",
  "America/New_York",
  "America/Sao_Paulo",
  "UTC",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "Africa/Johannesburg",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Shanghai",
  "Asia/Tokyo",
  "Australia/Sydney",
  "Pacific/Auckland",
] as const;
const config = z.strictObject({
  timeZone: z.enum(zones).default("America/Vancouver"),
  hourCycle: z.union([z.literal(12), z.literal(24)]).default(24),
  showDate: z.boolean().default(true),
  showSeconds: z.boolean().default(false),
  showZone: z.boolean().default(false),
});
const data = config.extend({ live: z.boolean(), timestamp: z.number().int() });
export type ClockConfig = z.infer<typeof config>;
export type ClockData = z.infer<typeof data>;

export const manifest = defineModule<ClockConfig, ClockData>({
  kind: "clock",
  title: "Clock",
  description: "Local time and date in your chosen time zone.",
  version: 1,
  public: true,
  role: "anchor",
  variants: ["glance", "compact", "standard", "expanded", "focus"],
  fields: [
    {
      key: "timeZone",
      label: "Time zone",
      type: "select",
      options: zones.map((value) => ({
        value,
        label: value.split("/").pop()!.replaceAll("_", " "),
      })),
    },
    {
      key: "hourCycle",
      label: "Time format",
      type: "select",
      options: [12, 24].map((value) => ({ value, label: value + "-hour" })),
    },
    { key: "showDate", label: "Show date", type: "boolean" },
    { key: "showSeconds", label: "Show seconds", type: "boolean" },
    { key: "showZone", label: "Show city or zone", type: "boolean" },
  ],
  defaults: config.parse({}),
  config,
  data,
});
