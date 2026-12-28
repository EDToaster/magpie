# ADR 002: Runtime boundaries and server availability

**Status: accepted.** The display depends on the home server. We will not build an offline dashboard, a replicated database or a command replay queue for the first release.

## Languages follow responsibilities

| Boundary | Decision | Reason |
| --- | --- | --- |
| Display, studio, modules, SDK and core server | TypeScript | Share validated module contracts, UI primitives, configuration tooling and commands. Keep server-only providers out of the browser bundle. |
| Device hardware | Rust | Keep capture buffers bounded on the Pi. Isolate camera, sensor, backlight, input and kiosk supervision behind replaceable adapters. |
| Vision experiments | Python | Compare models and preprocessing independently from the application and hardware. |
| Production vision | Start with the measured Python baseline. Consider Rust only if warranted. | Profile inference, queueing, frame copies, memory and latency first. Compare the same models and fixtures across implementations. |

The native agent owns physical wake and sleep, not profile selection. Send only the latest useful frame to vision. Vision reports observations to core; it does not decide who can see a calendar. Core owns the audience, modules, encounter state and manual overrides. The display owns animation and fitting authorized content to its safe area. Keyboard, gesture and macropad adapters share the [same semantic commands](001-module-sdk.md).

Keep the simulated product runnable with just Node.js. Device and vision adapters can arrive independently. Neither an installed Rust toolchain nor Python should be required to develop a calendar module.

## Failure contract

1. On an explicit disconnect, failed initial connection or expired heartbeat, remove the last snapshot and cancel pending reveals. Do not silently switch to a guest dashboard or keep showing personal information.
2. While awake, show a quiet, centered connection error. While asleep, remain black. A local wake during an outage shows the error; local sleep must still work.
3. Retry with bounded backoff. A transport opening is not recovery: wait for a complete new snapshot, discard late messages from the old connection and never replay stale input.
4. Keep normal server-side configuration separate from transient display state. No local persistence of calendars, offline edits or reconstruction of the last view is required.

An unknown viewer with a healthy server gets an explicit guest composition. A broken provider affects only its module. Neither condition is a server outage. A browser cold-starting with no application bundle cannot render a custom error until that bundle is available; device-level startup handling belongs to the future agent.
