# Magpie

Magpie turns a landscape mirror into a shared household display. Walk up and the mirror wakes. A small pool of light dissolves into the information you care about. Walk away and the glass goes dark.

The mirror makes a best-effort guess about who's there. A wrong guess should be easy to correct and harmless. **Only put information on the mirror that other people in the room may see.**

## Run the simulator

Use Node.js 22.13 or newer and npm. From the repository root:

```sh
npm ci
npm run dev
```

Open [the mirror](http://127.0.0.1:4174/) and click the glass to open Studio, or go straight to [the simulator controls](http://127.0.0.1:4174/#studio). This command type-checks and builds once, then starts the local server. Restart it after editing. No Pi, webcam, Rust, Python, external credentials or additional services required.

**This is a local development simulator.** The WebSocket service, rendering, selection logic and SQLite preferences are real. The people, recognition delays, dates, calendar entries, transit and weather are fixtures. There is no authentication or pairing yet. Keep the server on loopback, use fictional data and do not expose it to the internet.

### A two-minute walkthrough

1. Start with Alex. Switch to Evening and watch the household notice replace the agenda. Pin Commute. Change the time of day again: the pin wins on Home.
2. Select Agenda, then change the time of day. The manual choice stays active until Home or departure. Try a different clock or row count. Reload to check saved preferences.
3. Switch to Sam. Pins and settings are independent. Guest and Shared show only public information. Switching audiences clears manual navigation.
4. Press **Disconnect** to close the connection and hold it offline. Use **Reconnect** to release it. To test a real outage instead, stop the server with Ctrl+C, leave the tab open, then run `npm start`. The client retries automatically and waits for a fresh guest snapshot.

| Keys | Action |
| --- | --- |
| C / Escape | Toggle / close Studio |
| R / S / P | Replay wake / hold or release sensing / switch resident |
| Space | Sleep or wake |
| Left / Right / Home | Previous view / next view / return to adaptive Home |

### How the slice works

- [Core](server/core/) serves the built UI, opens a WebSocket at `/session` and keeps each simulator tab's encounter independent. Resident preferences are saved in `data/magpie.sqlite` and updates reach other connected tabs. Set `MAGPIE_DB=:memory:` for a disposable demo.
- [SDK](packages/sdk/) and [protocol](packages/protocol/) validate settings, commands and snapshots. [Selection](packages/layout/) resolves one feature slot alongside the clock and optional weather. [Fixture providers](modules/fixtures.ts) stay on the server; [renderers](modules/renderers.tsx) run in the browser.
- The [display](apps/display/) loads [Studio](apps/studio/) on demand. The simulator imports default resident options from the [example household](examples/household.json) on first use. The v1 file is not a general configuration import API.
- The [original motion study](client/prototype/) remains available as a standalone design reference, independent of the server. Run `python3 -m http.server 8080 --bind 127.0.0.1 --directory client/prototype` to see it.

### Verify changes

```sh
npm run check
npx playwright install chromium
npm run test:browser
```

The first command runs unit tests, strict TypeScript and the Vite build. The browser suite starts isolated servers on ephemeral ports using in-memory databases. It includes a real process exit and restart.

## Project map

| Start here | What you'll find |
| --- | --- |
| [System architecture](docs/architecture.md) | What runs on the mirror and the home server, how wake-up works, how to measure it |
| [Runtime boundaries and outages](docs/decisions/002-runtimes-and-availability.md) | Language choices, server authority and what happens when the server goes away |
| [Module SDK and adaptive views](docs/decisions/001-module-sdk.md) | Accepted decision: module boundaries, shared presentation, pins, ranking and manual navigation |
| [Profiles and modules](docs/configuration.md) | How two people can choose different features without designing separate interfaces |
| [Example household](examples/household.json) · [schema](contracts/household.schema.json) | A proposed, machine-checkable configuration for two residents, guests and groups |
| [Display and interaction](docs/display.md) | The shared visual rules, motion states, input methods and simulator checks |
| [Hardware field notes](docs/hardware.md) | How to identify the panel, choose a conversion path and test the camera, backlight and mounting |

## Still to build

Real integrations, authenticated management, device pairing, enrollment, a Rust agent and a vision pipeline are not part of this slice. The [hardware checklist](docs/hardware.md#bench-checklist) describes how to test a physical mirror.
