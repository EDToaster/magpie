import { z } from "zod";
import { defineModule } from "../../packages/sdk/contract";

const config = z.strictObject({
  limit: z.number().int().min(1).max(6),
  hourCycle: z.union([z.literal(12), z.literal(24)]),
});
const data = z.strictObject({
  title: z.string().max(64),
  partial: z.boolean().optional(),
  state: z.enum(["preview", "disconnected"]).optional(),
  rows: z
    .array(
      z.strictObject({
        when: z.string().max(32),
        dateTime: z.string().max(40),
        label: z.string().max(80),
        source: z.enum(["Personal", "Work"]).optional(),
      }),
    )
    .max(6),
});
export type Agenda = z.infer<typeof data>;
export type Config = z.infer<typeof config>;
export const manifest = defineModule<Config, Agenda>({
  kind: "gcal",
  role: "feature",
  title: "Calendar",
  description: "Ongoing and upcoming events from iCal and Google Calendar.",
  public: false,
  version: 1,
  variants: ["glance", "compact", "standard", "expanded", "focus"],
  defaults: { limit: 3, hourCycle: 12 },
  fields: [
    { key: "limit", label: "Events", type: "number", min: 1, max: 6, step: 1 },
    {
      key: "hourCycle",
      label: "Time format",
      type: "select",
      options: [
        { label: "12-hour", value: 12 },
        { label: "24-hour", value: 24 },
      ],
    },
  ],
  config,
  data,
});
