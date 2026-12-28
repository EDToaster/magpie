# From approach to first useful pixels

**Decision:** keep the mirror responsive locally. A thin client drives the screen and sensors. A home server selects a likely profile, maintains integrations and prepares data before anyone walks up. Serve the dashboard as a website and keep it open. Do not start a browser, refresh a calendar or wait for an external API at wake-up.

This is the target design. The [current simulator](../README.md#run-the-simulator) implements a core service, a [module runtime](module-sdk.md), adaptive layout, Studio and optional live weather and calendar data. Each tab is its own simulated device. Active instances refresh on demand, so a cold source can show a loading state. Idle prefetch, explicit device and encounter IDs, and authenticated transport are future work.

## Ownership

| Component | Owns | Does not own |
| --- | --- | --- |
| Device agent, `client/agent` | Camera capture, rotation, presence events, optional radar, brightness and backlight controls, kiosk supervision | Calendar access, enrollment records, identity decisions |
| Kiosk, `apps/display` | A resident browser, local animation, clock, layout, current display snapshot, offline error and input feedback | Camera drivers, provider secrets, independent network calls per widget |
| Household service, `server/` | Device pairing, recognition, profile selection, configuration, provider sync, data freshness and snapshot generation | Drawing individual frames or driving pins remotely |
| Management UI, `apps/studio` | Previewing and editing profiles from a phone or computer, manual override, enrollment, diagnostics | Rendering settings, forms or debug chrome on the glass |

A browser lets us iterate on the same renderer on a laptop and the Pi. A small native agent keeps hardware access independent of browser permissions and rendering load. Consider a native renderer only if measurements show the kiosk cannot sustain readable transitions after reducing effects.

[ADR 002](decisions/002-runtimes-and-availability.md) specifies TypeScript for the UI, application server and SDK, Rust for device hardware and Python for vision experiments. A production Rust vision service is conditional on measurements. Chromium, React, Vite, Node.js and OpenCV are implementation choices, not protocol requirements.

## One encounter

1. **Idle.** Keep the browser, LAN connections and recognition models warm. Refresh calendar, weather and other providers in the background. Precompute display-safe snapshots on the server. Keep the error screen in the browser bundle. Blank the backlight where supported.
2. **Approach.** The agent creates a new encounter ID and immediately cues the local browser and backlight in parallel. Send a presence event and the freshest usable, correctly rotated image to the service. When camera motion is the trigger, reuse that frame.
3. **Choose.** The server detects faces, compares candidates against enrolled residents and resolves a profile or a neutral view. Send the selected snapshot immediately. No provider request belongs on this path.
4. **Show.** The browser checks the encounter ID and revision, then swaps the entire view atomically. Interrupt the [sensing animation](display.md) as soon as data is ready. Continue sampling at a lower rate to catch a handoff.
5. **Leave.** Debounce a brief detection gap. On confirmed departure, discard personal state, invalidate the encounter, fade to black and disable the backlight after the fade. Stop uploading frames. Cancel the pending shutdown if someone returns.

### Selection is not authorization

Use several opt-in enrollment samples per person under different lighting. Prefer a clear best match with separation from the runner-up. Calibrate on the actual camera. Never force a nearest match when evidence is weak.

| Evidence | Display decision |
| --- | --- |
| One plausible resident | Show their profile; refine the guess on later frames |
| Weak match, unknown person or no usable face by the sensing deadline | Show the guest view; keep trying while present |
| Multiple people | Prefer the shared view, never combine personal calendars implicitly |
| One inconsistent frame | Keep the stable selection briefly; require sustained contrary evidence before switching residents |
| Manual correction | Pin the chosen view for this encounter only; clear it on departure |

Use different thresholds for entering and retaining a match to prevent flicker. A confirmed group, explicit hide request or loss of the session should clear personal content promptly. Never use a face match to authorize an account change, unlock a door, or approve another consequential action.

## Transport and failure handling

Keep three paths separate so a camera backlog cannot delay a display event:

- **Local control:** the agent sends wake, leave and device state to the browser over a loopback channel. Restrict it to the paired kiosk origin. Local sleep must still work without the LAN.
- **Frames:** a separate authenticated stream carries timestamped JPEGs with device, encounter and frame IDs. Start with modest resolution and increase only if matching suffers. Retain one pending frame, replace it on arrival, and drop stale work rather than queueing video.
- **Session:** a persistent WebSocket carries presence, selected snapshots, overrides and health. Scope messages to a device and encounter, with monotonic revisions. On reconnect request the latest complete state instead of replaying old events. Use authenticated, encrypted connections for device traffic.

Example server-to-display message, abridged to a single public module:

```json
{
  "type": "display.snapshot",
  "deviceId": "hall",
  "encounterId": "visit-42",
  "revision": 7,
  "configRevision": 12,
  "view": "guest",
  "modules": [
    { "id": "time", "kind": "clock", "options": { "hourCycle": 24 } }
  ]
}
```

Reject a result from an earlier encounter even if it arrives after a new wake. A late provider update must match the active profile and configuration revision. On disconnect or heartbeat expiry, discard the display snapshot. Show a centered error if awake, stay black if asleep and retry until a fresh snapshot arrives. A guest is an online audience, not an outage fallback. When just one integration fails, expire or omit its output without blocking the rest of the view. See [configuration](configuration.md) for module boundaries.

Keep provider credentials, face templates and raw images off the display. Process frames in memory and discard them by default. Make enrollment and removal explicit, support a physical camera cover or disable switch, and keep logs free of calendar text and images. Authenticate settings and enrollment separately from profile selection.

## Latency budget and validation

The optimistic engineering goal for a warm system is **under 100 ms median and under 250 ms p95 to first correct personalized pixels**. These are unverified targets, not results. The simulated loading interval exists to make the transition legible during review; it is not part of the budget.

Measure three outcomes separately: first local feedback, server selection, and first readable correct content. A fast but wrong initial guess is a miss, not a successful sample.

- Record sensor trigger, usable frame, server receipt, match, browser receipt and first paint under one encounter ID. Measure intervals with a monotonic clock per host; do not subtract unsynchronized host timestamps.
- Backlight wake runs in parallel with capture, transport, inference and rendering. The slower path limits visible response. Verify actual photons with a high-frame-rate recording of a trigger indicator and the glass; browser paint alone cannot measure this.
- Compare warm and cold starts, daylight and dim light, CPU idle and concurrent video transcoding, single and multiple people, guests and rapid re-entry. Report sample count, p50, p95, wrong-person rate, guest fallback rate and time to correction.
- Start with CPU inference in a home-server process or container. If it misses the budget, evaluate sharing an existing GPU with a media service in host-driver containers. Check the actual device mapping and benchmark contention first. Do not assume a GPU assigned exclusively to a VM is available to another guest.

## Implementation order

1. Replace the mock profile array with a validated [household configuration](../examples/household.json) and fixture providers. Exercise guests, groups, inconsistent matches and interrupted transitions in the simulator.
2. Run a local household service against the same fixtures. Add session streams, a phone editor and a single read-only calendar integration. Test expiry, overrides, rollback and reconnection.
3. Exercise matching with a laptop webcam and consenting participants before fitting the device. Swap in the Pi or stock-board agent for [physical validation](hardware.md#bench-checklist).
