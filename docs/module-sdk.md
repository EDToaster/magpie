# Add a Magpie module

A module is a trusted, registered feature. A resident can create several instances of one kind with different options. A named view references instance IDs, not kinds. See [the design decision](decisions/001-module-sdk.md) and [the SDK types](../packages/sdk/contract.ts) for the division of responsibilities.

## Register a feature

1. Create `modules/<kind>/manifest.ts` using [clock](../modules/clock/manifest.ts) as a template. Export `defineModule<Config, Data>({...})` and add it to `manifests` in [modules/registry.ts](../modules/registry.ts). Pick a stable kind, positive integer version, role and supported variants. Mark the module public only if its output is safe for guests and groups. The host still decides which instances to expose.
2. Declare a strict Zod config schema, matching defaults and a field for each editable option. Use text, boolean, bounded number or select fields. Keep options flat and serializable. Derive select choices from the same values as the schema. Define a separate data schema that permits only the display model. Never put credentials or server imports in a manifest.
3. Implement `Provider<Config, Data>` in `provider.ts` and add it to the server-only map in [modules/providers.ts](../modules/providers.ts), keyed by kind. Return data or a promise from `load(options, context)`. Pass `context.signal` to I/O and use safe fixtures for preview. Do not start polling loops. A providerless module must accept `null` in its data schema.
4. Implement `Renderer<Data>` in `renderer.tsx` with props `{ data, variant }`. Register `kind: bind(manifest, Renderer)` in [modules/renderers.tsx](../modules/renderers.tsx). Render each advertised size without assuming a location, resident or device. The binding handles loading, stale and unavailable states.
5. Test valid and invalid options, display-safe payloads, empty and unavailable states, and each supported variant. Run `npm run check` and verify the module in Studio and on the display.

## Profile rules

Validate with `registry.profile.safeParse(input)` and use its parsed output. Profiles allow 1–12 instances, at least one enabled, with integer priorities from 0 to 100 and up to three pins on enabled instances. IDs are unique within each list, start with a lowercase letter or digit, and contain only lowercase letters, digits and hyphens (48 characters maximum).

Each of up to six views needs a distinct name (trimmed, 1–40 characters, case-insensitive). Reference existing instances once each and include at least one enabled member. A valid profile does not grant access to a source.

## Runtime behavior

The server calls `Runtime.read(household, instance, context)` while a session is active. Reads for the same household, audience, name, mode, time zone, preview state, instance, kind and parsed options share one in-flight request. A synchronous result can be ready immediately. Async completion notifies the host via `onChange(household)`.

Set `0 < refreshMs <= expireMs`. The next read after the refresh interval starts a new load. During refresh or after failure, the last validated result is stale until its original expiry. Without usable data the tile is loading during a request or unavailable after failure. Errors never forward provider messages. Requests time out after ten seconds; eviction from the 256-entry cache and `close()` also abort outstanding work. The host must call `close()` at shutdown.
