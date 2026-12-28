# Magpie

Magpie turns a landscape mirror into a shared household display. Walk up and the mirror wakes. A small pool of light dissolves into the information you care about. Walk away and the glass goes dark.

The mirror makes a best-effort guess about who's there. A wrong guess should be easy to correct and harmless. **Only put information on the mirror that other people in the room may see.**

## Try the motion study

From the repository root, run:

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory client/prototype
```

Open [localhost:8080](http://127.0.0.1:8080) in a landscape browser. Click to reveal the simulator controls. Press **R** to replay, **S** to hold or release sensing, **P** to switch profiles, and **Space** to sleep or wake. Tap the sleeping screen to wake it.

The [prototype](client/prototype/) is a standalone browser demo with two fictional calendars, a fixed clock and simulated recognition. It needs no camera, credentials, build step or server beyond the static file host. It does not read the example configuration. The production device agent, home service, profile editor and integrations are still design work.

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

This repository will hold the browser and device agent under `client/`, the household service under `server/`, and versioned formats shared between them under `contracts/`. Keep the hardware adapters replaceable so a laptop can exercise the same display logic as the mirror.

Start with one end-to-end software test: simulate an approach, switch between two genuinely different module lists, then disconnect the service. An awake display should remove the agenda and show a connection error until it receives a fresh server snapshot. The [hardware checklist](docs/hardware.md#bench-checklist) can wait for the actual unit.
