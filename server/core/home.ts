import { readFileSync } from "node:fs";
import { z } from "zod";
import { registry } from "../../modules/registry";

// Slot IDs are stable across display name changes, manual selection and sensor events.
const label = z.string().trim().min(1).max(40);
export const homeConfig = z.strictObject({
  labels: z.strictObject({ alex: label, sam: label }),
  defaultResident: z.enum(["alex", "sam"]),
  timeZone: z.string().refine((zone) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: zone });
      return true;
    } catch {
      return false;
    }
  }, "Expected an IANA time zone"),
  profiles: z.strictObject({ alex: registry.profile, sam: registry.profile }),
});
export type HomeConfig = z.infer<typeof homeConfig>;

export function readHome(path: string | undefined, preview: boolean) {
  if (!path) return undefined;
  if (preview) throw new Error("Cannot load a household in preview mode");
  return homeConfig.parse(JSON.parse(readFileSync(path, "utf8")));
}
