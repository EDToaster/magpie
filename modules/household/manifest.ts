import { z } from "zod";
import { defineModule } from "../../packages/sdk/contract";

// Two small fixture modules exercise the SDK alongside the live integrations.
export const departures = defineModule({
  kind: "departures",
  title: "Commute",
  role: "feature",
  public: false,
  version: 1,
  description: "Sample departures for a morning or evening trip.",
  variants: ["glance", "compact", "standard", "expanded", "focus"],
  config: z.strictObject({ limit: z.int().min(1).max(3) }),
  defaults: { limit: 3 },
  fields: [{ key: "limit", label: "Departures", type: "number", min: 1, max: 3 }],
  data: z.strictObject({
    title: z.string(),
    rows: z.array(z.tuple([z.string(), z.string()])).max(3),
  }),
});
export const notice = defineModule({
  kind: "notice",
  title: "Household",
  role: "feature",
  public: true,
  version: 1,
  description: "A short message for your household. Leave it blank for sample notices.",
  variants: ["glance", "compact", "standard", "expanded", "focus"],
  config: z.strictObject({ message: z.string().trim().max(100) }),
  defaults: { message: "" },
  fields: [
    {
      key: "message",
      label: "Message",
      type: "text",
      placeholder: "Use sample notice",
      help: "Up to 100 characters",
    },
  ],
  data: z.strictObject({ title: z.string(), body: z.string().max(100) }),
});
