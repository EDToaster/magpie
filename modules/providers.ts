// Explicit server-only entry point. The runtime validates data at the boundary.
import { provider as clock } from "./clock/provider";
import { provider as weather } from "./weather/provider";
import { provider as gcal } from "./gcal/provider";
import { transit as departures, board as notice } from "./household/provider";

export const providers = { clock, weather, gcal, departures, notice };
