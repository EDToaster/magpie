import { z } from "zod";
import type { ComponentType } from "react";

export type Variant = "glance" | "compact" | "standard" | "expanded" | "focus";
export type Mode = "morning" | "evening" | "live";
export type Audience = "alex" | "sam" | "guest" | "shared";
export type Value = string | boolean | number;
export type Options = Record<string, Value>;
export type Field = { key: string; label: string; help?: string } & (
  | { type: "select"; options: { label: string; value: Value }[] }
  | { type: "text"; placeholder?: string }
  | { type: "number"; min: number; max: number; step?: number }
  | { type: "boolean" }
);
export interface Manifest<C extends Options = Options, D = unknown> {
  kind: string;
  title: string;
  description: string;
  version: number;
  public: boolean;
  variants: Variant[];
  fields: Field[];
  defaults: C;
  config: z.ZodType<C>;
  data: z.ZodType<D>;
  role: "anchor" | "support" | "feature";
}
export function defineModule<C extends Options, D>(manifest: Manifest<C, D>) {
  return manifest;
}
export interface Context {
  audience: Audience;
  name: string;
  mode: Mode;
  now: Date;
  timeZone: string;
  signal: AbortSignal;
  preview: boolean;
}
export interface Provider<C extends Options, D> {
  load: (config: C, ctx: Context) => Promise<D> | D;
  refreshMs: number;
  expireMs: number;
}
export type Renderer<D> = ComponentType<{ data: D; variant: Variant }>;
export type Instance = {
  id: string;
  kind: string;
  options: Options;
  enabled: boolean;
  pinned: boolean;
  priority: number;
};
export type View = { id: string; name: string; modules: string[] };
export const themes = [
  "original",
  "river-stones",
  "soundings",
  "daybreak",
  "silk",
  "afterglow",
] as const;
export type Theme = (typeof themes)[number];
export type Profile = { modules: Instance[]; views: View[]; theme?: Theme };
export type Candidate = {
  id: string;
  kind: string;
  role: Manifest["role"];
  variants: Variant[];
  pinned: boolean;
  priority: number;
  score: number;
};
export type Placement = { id: string; variant: Variant; column: number; row: number };
export type Tile = {
  id: string;
  kind: string;
  data: unknown;
  status: "ready" | "loading" | "stale" | "error";
  message?: string;
};
