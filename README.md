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

**Keep the simulator on loopback.** There is no authentication or pairing yet. Anyone with access to the server can select either resident, see that resident's events and edit their settings. Don't expose it to the internet.

Morning and Evening use sample data. Live uses the browser clock, [Open-Meteo weather](docs/weather.md) and an optional [read-only agenda](docs/gcal.md) from iCal subscriptions, Google Calendar, or both. The hosted preview blocks personal events. Presence, recognition and departures are simulated in every mode.

### Resident themes

Open Studio (click the glass or press C), choose a resident and select **Themes**. Preview River Stones, Soundings, Daybreak, Silk or Afterglow with the current modules. Apply theme saves this resident’s choice on connected displays. Cancel or leave the tab to discard a preview. Apply Original to return to plain black glass.

The optional profile field `theme` accepts `original`, `river-stones`, `soundings`, `daybreak`, `silk` or `afterglow`. Existing profiles default to Original. Guest and Shared never inherit a personal theme. The artwork is local SVG, with live module renderers positioned separately. Motion follows the display’s reduced-motion setting.

### Private household mode

Set `MAGPIE_HOME` to the absolute path of a private JSON file outside the repository. Give it a separate `MAGPIE_DB`, and keep the service behind a trusted private reverse proxy that preserves Host and supports WebSockets. Household mode is still unauthenticated. Never use it with the hosted preview.

The [home configuration](server/core/home.ts) accepts `labels` (display names keyed by the stable simulator slots `alex` and `sam`), `defaultResident` (one slot), `timeZone` and `profiles` (a [validated profile](docs/module-sdk.md) for each slot). Labels are independent of calendar bindings. The profile definitions seed SQLite once; later edits in Studio survive restarts. Labels and the startup choice are read at launch.

Household sessions start live. Choose a resident in Studio or press P. Future recognition code should call `Session.selectAudience` on the target display's session, using the same stable slot IDs or the public guest/shared audience. This clears focus, manual views and dismissals without granting permissions. No camera or presence detector is required.

### A two-minute walkthrough

1. Start with Alex. Switch to Evening and watch the household notice replace the agenda. Pin Commute, then return to Morning. The pin reserves space alongside the recommendation.
2. In Modules, select Clock to change the time format or show seconds. Use Catalog to add another clock with a different time zone. Turn on “Show city or zone” and switch to Live to compare local times.
3. In Views, create a view with just your two clocks. Select it, then change the time of day. The view stays put. Focus a module and use Back to return. Home restores recommendations and dismissed modules.
4. Try Sam. Pins, views and settings are independent. Guest and Shared have separate public allowlists. Switching audiences clears manual navigation.
5. Press **Disconnect** to hold the mirror offline, then **Reconnect**. To test a real outage instead, stop the server with Ctrl+C, leave the tab open, then run `npm start`. The client clears old content and waits for a fresh guest snapshot.

| Keys | Action |
| --- | --- |
| C / Escape | Toggle Studio / close Studio, or go back when closed |
| R / S / P | Replay wake / hold or release sensing / switch resident |
| Space | Sleep or wake |
| Left / Right / Home | Previous view / next view / return to adaptive Home |

### How it works

- [Core](server/core/) serves the built UI, opens a WebSocket at `/session` and keeps each simulator tab's encounter independent. Resident preferences are saved in `data/magpie.sqlite` and updates reach other connected tabs. Set `MAGPIE_DB=:memory:` for a disposable demo.
- The [SDK](packages/sdk/) validates module manifests, options and display data. [Providers](modules/providers.ts) run only on the server. Async requests share an in-flight load per instance and context. A failed module can show marked stale data until expiry, then an unavailable state. Server loss clears the whole display.
- The [session](server/core/session.ts) selects eligible instances. The [layout engine](packages/layout/engine.ts) fits up to four into the reading area, choosing variants from the available space. [Renderers](modules/renderers.tsx) receive only the display model and size. The [protocol](packages/protocol/) defines navigation commands and snapshots.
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
| [Add a module](docs/module-sdk.md) | Register a manifest, provider and renderer, and test a new feature |
| [Weather](docs/weather.md) · [Google Calendar](docs/gcal.md) | Live sources, operator setup, refresh and expiry behavior |
| [Profiles and modules](docs/configuration.md) | How two people can choose different features without designing separate interfaces |
| [Example household](examples/household.json) · [schema](contracts/household.schema.json) | A proposed, machine-checkable configuration for two residents, guests and groups |
| [Display and interaction](docs/display.md) | The shared visual rules, motion states, input methods and simulator checks |
| [Hardware field notes](docs/hardware.md) | How to identify the panel, choose a conversion path and test the camera, backlight and mounting |

## Still to build

[Calendar setup](docs/gcal.md) supports pairing a trusted browser and connecting up to six subscription feeds and two Google accounts to one resident. General Studio editing is not authenticated. A Rust agent and vision pipeline are still ahead. The [hardware checklist](docs/hardware.md#bench-checklist) describes how to test a physical mirror.
