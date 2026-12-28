// Shared metadata entry point. Never import server providers or credentials here.
import { createRegistry, type Manifest } from "../packages/sdk";
import { manifest as clock } from "./clock/manifest";
import { manifest as weather } from "./weather/manifest";
import { manifest as gcal } from "./gcal/manifest";
import { departures, notice } from "./household/manifest";

export const manifests: Manifest[] = [clock, weather, gcal, departures, notice];
export const registry = createRegistry(manifests);
