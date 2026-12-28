import { z } from "zod";
import { registry } from "../../modules/registry";
import type { Candidate, Tile } from "../sdk/contract";
import { identifier as id } from "../sdk";

const audience = z.enum(["alex", "sam", "guest", "shared"]);
const period = z.enum(["morning", "evening", "live"]);
const variant = z.enum(["glance", "compact", "standard", "expanded", "focus"]);
const tile: z.ZodType<Tile> = z.object({
  id,
  kind: id,
  status: z.enum(["ready", "loading", "stale", "error"]),
  data: z.unknown(),
  message: z.string().optional(),
});
const candidate: z.ZodType<Candidate> = z.object({
  id,
  kind: id,
  role: z.enum(["anchor", "support", "feature"]),
  variants: z.array(variant),
  pinned: z.boolean(),
  priority: z.number(),
  score: z.number(),
});

export const actions = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("audience"), value: audience }),
  z.strictObject({ type: z.literal("period"), value: period }),
  z.strictObject({ type: z.literal("view.select"), value: id }),
  z.strictObject({ type: z.literal("view.next") }),
  z.strictObject({ type: z.literal("view.previous") }),
  z.strictObject({ type: z.literal("view.home") }),
  z.strictObject({ type: z.literal("module.focus"), value: id }),
  z.strictObject({ type: z.literal("module.dismiss"), value: id }),
  z.strictObject({ type: z.literal("navigation.back") }),
  z.strictObject({ type: z.literal("leave") }),
  z.strictObject({
    type: z.literal("configure"),
    resident: z.enum(["alex", "sam"]),
    revision: z.int().nonnegative(),
    value: registry.profile,
  }),
]);
export type Action = z.infer<typeof actions>;

export const snapshot = z.object({
  type: z.literal("snapshot"),
  residentLabels: z.strictObject({ alex: z.string().max(40), sam: z.string().max(40) }).optional(),
  calendarSetup: z.boolean().optional(),
  revision: z.int().positive(),
  audience,
  period,
  selected: id.nullable(),
  focus: id.nullable(),
  dismissed: z.array(id).max(12),
  settingsRevision: z.int().nonnegative(),
  settings: registry.profile.nullable(),
  candidates: z.array(candidate).max(12),
  tiles: z.array(tile).max(12),
});
export const message = z.discriminatedUnion("type", [
  snapshot,
  z.object({ type: z.literal("error"), message: z.string() }),
  z.object({ type: z.literal("heartbeat") }),
]);
export type Snapshot = z.infer<typeof snapshot>;
