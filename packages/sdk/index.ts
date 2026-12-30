import { z } from "zod";
import type { Manifest, Profile } from "./contract";
import { themes } from "./contract";

export * from "./contract";

const id = z
  .string()
  .max(48)
  .regex(/^[a-z0-9][a-z0-9-]*$/);
export { id as identifier };
const label = z.string().trim().min(1);
const value = z.union([z.number(), z.boolean(), z.string()]);
const options = z.record(z.string(), value);
const unique = (items: unknown[]) => new Set(items).size === items.length;
const field = { key: label, label, help: label.optional() };
const metadata = z.object({
  kind: id,
  title: label,
  description: label,
  version: z.int().positive(),
  public: z.boolean(),
  role: z.enum(["anchor", "support", "feature"]),
  variants: z
    .array(z.enum(["glance", "compact", "standard", "expanded", "focus"]))
    .min(1)
    .refine(unique),
  defaults: options,
  fields: z
    .array(
      z.discriminatedUnion("type", [
        z.strictObject({ ...field, type: z.literal("text"), placeholder: z.string().optional() }),
        z.strictObject({ ...field, type: z.literal("boolean") }),
        z.strictObject({
          ...field,
          type: z.literal("number"),
          min: z.number(),
          max: z.number(),
          step: z.number().positive().optional(),
        }),
        z.strictObject({
          ...field,
          type: z.literal("select"),
          options: z.array(z.strictObject({ label, value })).min(1),
        }),
      ]),
    )
    .refine((fields) => unique(fields.map((f) => f.key))),
});

function checkManifest(manifest: Manifest) {
  const { fields, defaults } = metadata.parse(manifest);
  manifest.config.parse(defaults);
  if (!(manifest.data instanceof z.ZodType)) throw new Error("Missing data schema");
  for (const f of fields) {
    const initial = defaults[f.key];
    const valid =
      f.type === "number"
        ? typeof initial === "number" && initial >= f.min && initial <= f.max
        : f.type === "select"
          ? unique(f.options.map((o) => o.value)) && f.options.some((o) => o.value === initial)
          : typeof initial === (f.type === "text" ? "string" : "boolean");
    if (!valid) throw new Error(`Invalid default or choices: ${manifest.kind}.${f.key}`);
  }
}

const instance = z
  .strictObject({
    id,
    kind: id,
    options,
    enabled: z.boolean(),
    pinned: z.boolean(),
    priority: z.int().min(0).max(100),
  })
  .refine((m) => !m.pinned || m.enabled, "Enable a module before pinning it");
const view = z.strictObject({
  id,
  name: label.max(40),
  modules: z.array(id).min(1).max(12).refine(unique, "Duplicate view member"),
});

export function createRegistry(manifests: Manifest[]) {
  const byKind = new Map<string, Manifest>();
  for (const manifest of manifests) {
    checkManifest(manifest);
    if (byKind.has(manifest.kind)) throw new Error(`Duplicate module kind: ${manifest.kind}`);
    byKind.set(manifest.kind, manifest);
  }
  function get(kind: string) {
    const manifest = byKind.get(kind);
    if (!manifest) throw new Error("Unknown module kind");
    return manifest;
  }

  const registered = instance.transform((item, ctx) => {
    const manifest = byKind.get(item.kind);
    if (!manifest) {
      ctx.addIssue({ code: "custom", path: ["kind"], message: "Unknown module kind" });
      return z.NEVER;
    }
    const config = manifest.config.safeParse(item.options);
    if (!config.success || Object.keys(item.options).some((k) => !Object.hasOwn(config.data, k))) {
      ctx.addIssue({ code: "custom", path: ["options"], message: "Invalid module options" });
      return z.NEVER;
    }
    return { ...item, options: config.data };
  });
  const profile: z.ZodType<Profile> = z
    .strictObject({
      theme: z.enum(themes).optional(),
      modules: z
        .array(registered)
        .min(1)
        .max(12)
        .refine((items) => unique(items.map((m) => m.id)), "Duplicate instance ID")
        .refine((items) => items.some((m) => m.enabled), "Enable at least one module")
        .refine((items) => items.filter((m) => m.pinned).length <= 3, "Pin up to three modules"),
      views: z
        .array(view)
        .max(6)
        .refine((items) => unique(items.map((v) => v.id)), "Duplicate view ID")
        .refine((items) => unique(items.map((v) => v.name.toLowerCase())), "Duplicate view name"),
    })
    .superRefine(({ modules, views }, ctx) => {
      const enabled = new Map(modules.map((m) => [m.id, m.enabled]));
      views.forEach((v, i) => {
        if (
          !v.modules.every((key) => enabled.has(key)) ||
          !v.modules.some((key) => enabled.get(key))
        ) {
          ctx.addIssue({
            code: "custom",
            path: ["views", i, "modules"],
            message: "Use existing instances and include an enabled module",
          });
        }
      });
    });
  return { profile, get };
}
