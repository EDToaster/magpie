import { z } from "zod";
import { audience, period, feature, preferences, tile } from "../sdk";

export const actions = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("audience"), value: audience }),
  z.strictObject({ type: z.literal("period"), value: period }),
  z.strictObject({ type: z.literal("view.select"), value: feature }),
  z.strictObject({ type: z.literal("view.next") }),
  z.strictObject({ type: z.literal("view.previous") }),
  z.strictObject({ type: z.literal("view.home") }),
  z.strictObject({ type: z.literal("leave") }),
  z.strictObject({
    type: z.literal("configure"),
    resident: z.enum(["alex", "sam"]),
    revision: z.int().nonnegative(),
    value: preferences,
  }),
]);
export type Action = z.infer<typeof actions>;

export const snapshot = z.object({
  type: z.literal("snapshot"),
  revision: z.int().positive(),
  audience,
  period,
  selected: feature.nullable(),
  override: z.boolean(),
  settingsRevision: z.int().nonnegative(),
  settings: preferences.nullable(),
  tiles: z.array(tile).min(1).max(3),
});
export const message = z.discriminatedUnion("type", [
  snapshot,
  z.object({ type: z.literal("error"), message: z.string() }),
  z.object({ type: z.literal("heartbeat") }),
]);
export type Snapshot = z.infer<typeof snapshot>;
