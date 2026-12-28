# One visual language, different functions

A resident chooses what the mirror helps them do. The display decides how that information looks on this piece of glass. The simulator seeds two resident profiles from the [example household](../examples/household.json). The guest and shared profiles are separate public presets, never combinations of residents' choices.

[Studio](../apps/studio/) saves up to 12 module instances, three Home pins and six named views per resident. Choose a module name to edit its options. Reorder changes Home priorities. In a named view the membership and order take precedence over Home preferences, and the display chooses up to four modules that fit. Focus temporarily isolates one module. Home clears temporary choices and dismissals. Sleep clears the encounter and returns the server session to Guest.

SQLite preferences use [version 2](../server/core/profiles.ts), separate from the v1 household interchange example. Older simulator rows are converted on read and saved in the new shape on the next edit. Existing pins, clock format, weather, row counts, enabled features and revision survive the change. The old agenda maps to `gcal`. No calendar connection is inferred.

The [Module SDK decision](decisions/001-module-sdk.md) defines the adaptive target. The fixed v1 layouts below illustrate possible results. They do not yet express pins, named views or eligibility rules.

| Audience | Primary information | Supporting information |
| --- | --- | --- |
| Alex | Next three appointments from a personal calendar | 12-hour clock, current weather |
| Sam | Next two departures for a commute | 24-hour clock, rain outlook |
| Several people | Household notice | Clock |
| Guest or uncertain match | Clock | Current weather |

Alex and Sam use the same renderer. The difference is a set of module instances, not separate pages, themes or branches like `if (person === "sam")`. A person can omit the clock or use a second agenda with a different calendar binding. The screen should still look intentional.

## What goes where

| Owner | Controls | Example |
| --- | --- | --- |
| Device | Measured geometry, rotation, brightness limits and available inputs | A safe area offset to compensate for the mirror-only end |
| Household | Time zone, shared sources, public views and limits on what may appear | Weather location, guest fallback |
| Resident | Modules, order, preferred units, source bindings and permitted actions | A commute instead of an agenda |
| Renderer | Type scale, palette roles, spacing, motion, fit and empty states | A single primary item settles in the center |
| Provider | External access, normalized data, cache, expiry and errors | One calendar sync feeds several agenda views |

The [v1 schema](../contracts/household.schema.json) covers household composition and resident choices. Store device calibration separately so moving a profile to a different mirror never copies pixel positions. Keep provider credentials, source ownership and enrollment records in restricted server storage. A string such as `alex-work` is an opaque lookup key, never a token or a URL.

## Target management workflow

The local simulator saves each change immediately and checks the settings revision. The separate authenticated editor, draft previews and rollback described here are future work.

1. From a phone or computer, sign in to management and select a resident. A camera match cannot grant edit rights.
2. Add a feature from a curated catalog. Choose an allowed source, pick options and mark one module primary. Drag supporting modules into reading order. Show realistic sample states, including empty and offline.
3. Preview the proposed composition on the target mirror geometry without changing the live view. Check guest and group modes separately.
4. Save a complete draft against the last known revision. The server validates it, resolves source ownership and checks fit before publishing a new immutable revision. If somebody else saved first, show the conflict. Keep the old revision active on error.
5. Push one snapshot to affected displays. Recompose changes without replaying recognition. Support undo by promoting a previous valid revision after rechecking current source permissions.

Use the same editor and validation path for an imported file and the eventual settings UI. The server is authoritative. The kiosk never edits configuration or contacts third-party providers.

## Target module contract

See [Add a module](module-sdk.md) for the implemented API. The following describes the longer-term source and failure policies.

Start with a small built-in registry, not arbitrary code loaded from a configuration file. Each kind declares its options, source type, audience policy, display variants, empty state and any semantic actions. Keep business logic and design separate.

| Kind | Input | Read model | Failure policy |
| --- | --- | --- | --- |
| `clock` | Device time, household zone, hour cycle | Localized time and date | Continue locally |
| `weather` | Approved household weather source | Current conditions or precipitation outlook | Mark stale briefly, then omit |
| `agenda` | Resident calendar binding and item limit | Ordered upcoming times and display-safe titles | Show an empty-day message only on a successful empty result; hide on expiry |
| `departures` | Resident route binding and item limit | Route labels and predicted times | Hide expired estimates rather than count down stale data |
| `notice` | Explicitly shared household feed | One short message | Collapse when empty |

**Example: add departures.** Implement a service adapter that converts one transit provider's output to a list of route labels, times and expiry timestamps. Register the source type, allowed options and a fixture. Register compact and primary renderers using the same text and spacing primitives as agenda. Add an editor entry and preview empty, delayed and expired data. Sam can enable it without changing Alex's profile or the recognition pipeline.

## Resolution rules for the v1 fixture

- Resolve the audience first. Guest and shared views are explicit allowlists. Never use the last resident's modules as a default. Public kinds still require a source approved for that audience.
- Validate shape with the schema, then check semantics in the service: known time zone, distinct profile keys, unique instance IDs within a view, compatible source types, permitted bindings, supported versions and layout fit. Reject unknown future versions rather than interpreting them loosely.
- Compose one primary module and up to three supporting modules in order. Prefer a compact variant before dropping a low-priority item. On failure, promote the first available supporting item; fall back to a local clock when none remain. Never grow toward an edge or add scrolling just to fit.
- Refresh data outside the wake path. Cache private results by resident, source, options and revision. Reuse public fetches only when their scope allows it. Clear materialized private data on removal or revocation. Do not send an entire household's calendars to the kiosk.
- Reserve `schemaVersion` for migrations. Keep it separate from the monotonically increasing save revision and the per-encounter snapshot revision. See the [session contract](architecture.md#transport-and-failure-handling).

## Check the example

Use a JSON Schema Draft 2020-12 validator. For example, from the repository root with [uv](https://docs.astral.sh/uv/) installed:

```sh
uvx check-jsonschema --schemafile contracts/household.schema.json examples/household.json
```

This checks the shape and audience-specific module kinds. It cannot verify source ownership, live availability, device calibration or whether the composition actually fits.
