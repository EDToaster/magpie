# ADR 001: Module SDK and adaptive views

**Status: accepted for design.** The [motion study](../../client/prototype/) is still a simulation. This decision defines responsibilities and behavior, not a programming language, package API or shipped implementation.

Magpie chooses useful information for the current audience. Residents can pin what matters, switch to a different view and take control without competing with the recommendation engine. The household shares one visual language, not one list of features.

## What a module owns

A **module** is a reusable feature, such as an agenda. An **instance** is a resident's configured use of it, such as "work meetings" or "family events". A **view** composes instances. An **integration** connects to an external system. One calendar connection can serve an agenda, a meeting countdown and a birthday list without three sign-ins or three polling loops.

| Module part | Contract |
| --- | --- |
| Manifest (required) | Stable kind, version, capabilities, supported variants and permitted audiences |
| Configuration (optional) | Typed fields, defaults, limits, source requirements and labels. Generate the editor and validation rules from the same declaration. |
| Provider (optional, server only) | Turn authorized integration data into a small, display-safe model with freshness and availability. Declare refresh needs; let the host schedule work. |
| Renderer (required) | Present the model in a supported variant. Prefer shared primitives; supply a custom component when they cannot express the feature. |
| Actions (optional) | Name the operations this instance supports, such as advancing an agenda by one day. Never bind hardware directly. |

The host owns authentication, source permissions, cache isolation, retries, scheduling, transport, selection, geometry and transitions. A renderer gets only its instance's display data, safe options, variant and an action dispatcher. Never bundle provider code or credentials into the kiosk. A local clock needs no provider.

Start with trusted first-party modules in the monorepo and explicit registration. Keep each feature's manifest, configuration, fixtures, renderer and optional provider together, with distinct server and browser entry points. Configuration may select a registered kind, never download or execute code. Defer discovery, third-party packages and a marketplace.

## One feature, several sizes

Prefer shared primitives such as metric, timeline, list, progress, sparkline, media, status and text. A radar map or analog clock can justify a custom renderer. Both paths obey the same [glass and motion rules](../display.md), safe area, reduced-motion setting and lifecycle. No module owns a screen corner.

A module advertises only the variants it supports. The host picks the variant, not the module's neighbors. For example:

| Variant | Agenda |
| --- | --- |
| Glance | "Design review in 18 min" |
| Compact | Next two appointments |
| Standard | Today's next four appointments |
| Expanded | Day timeline |
| Focus | Interactive event details, entered explicitly |

**Example authoring path:** a printer module declares a printer connection, a "show ETA" toggle and a "hide when idle" toggle. Its provider returns job name, progress, remaining time and status. The renderer uses the shared progress primitive. Supply fixtures for printing, idle, stale and unavailable. Adding this feature should require no edits to recognition, the settings form engine, layout rules or device software.

## How Home chooses content

Home is adaptive. A named view, such as Commute or Media, is a resident's explicit grouping of modules. The system may suggest a relevant view but must not switch away from a manual choice.

1. **Configured:** start with the active audience's allowed instances. Resolve a guest or group to its own public allowlist, never the union of resident profiles.
2. **Eligible:** apply source permissions, freshness, time windows, module conditions and explicit dismissals or snoozes. A commute can be enabled all week but eligible only on weekday mornings. A printer can be eligible only during a job.
3. **Visible:** reserve space for eligible pins, then rank remaining instances by preference and context. Use stable tie-breaking and avoid churn on minor changes. Select supported variants that fit the calibrated safe area. If nothing qualifies, fall back to a public clock or black.

Use deterministic rules first. The server evaluates audience and relevance against prepared data. The display fits authorized candidates to the actual device and handles local navigation. A module cannot increase its own priority or bypass another user's visibility rules.

A pin reserves space in its view, not a pixel coordinate. A preference raises rank without guaranteeing space. Pins never override audience or data-safety checks. Reject impossible pin combinations in preview rather than silently pushing content toward the edge. A focused module can temporarily use the whole reading area.

The [v1 example](../../examples/household.json) describes a fixed composition of one primary and up to three supporting modules. It is a useful fixture for the **output** of selection, not a limit on how many modules a person may enable. The [current schema](../../contracts/household.schema.json) does not encode candidate pools, named views, pins or conditions. Introduce those through an explicit schema revision with a migration; do not reinterpret primary as pinned.

## Manual control wins

| Choice | Lifetime |
| --- | --- |
| Pin or prefer an instance | Saved per resident and view |
| Dismiss an instance | Current encounter only |
| Snooze an instance | Until the resident's chosen deadline, across visits |
| Switch view or focus a module | Stay there until navigation, Home, audience change or departure |
| Return Home | Resume adaptive selection without clearing saved preferences or active snoozes |

Fresh data may update the selected view but cannot steal focus. Back exits focus into the previous view. Clear temporary navigation, dismissals and private content on departure or audience change. A new resident never inherits the previous person's override. If access is revoked, clear affected content immediately, even in focus mode.

Route input through semantic commands: `view.next`, `view.previous`, `view.select`, `view.home`, `module.focus`, `module.dismiss`, `navigation.back`, `navigation.select`, `navigation.scroll` and `display.sleep`. Route module-specific commands to an authorized instance. A profile match is not authorization for external side effects.

Start with keyboard input in the simulator. A later phone remote, wireless macropad or gesture recognizer should emit the same commands. Test gesture activation against ordinary movements before enabling it. A view change should keep stable elements still and dissolve changed content within the reading area. Reserve the blob for sensing and profile loading.

## Acceptance scenarios

- Pin a clock on Home. End a print job. The printer disappears, the clock remains, and another eligible module may fill the space.
- Open Commute manually. A higher-ranked event arrives. Commute stays visible until the resident returns Home or leaves.
- Focus an agenda, then detect a group. Clear the agenda and navigation history before showing the shared view. Back cannot restore private content.
- Trigger next view by keyboard and by a simulated dial. Both produce the same transition without input-specific code in the module.
- Load a second resident's profile. The same renderer presents different features without branching on a person's name.
