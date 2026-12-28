import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  createRegistry,
  defineModule,
  type Instance,
  type Context,
  type Provider,
} from "../packages/sdk";
import { Runtime } from "../packages/sdk/runtime";

const manifest = defineModule({
  kind: "meter",
  title: "Meter",
  description: "Power meter",
  version: 1,
  public: false,
  role: "support",
  variants: ["standard"],
  fields: [{ key: "unit", label: "Unit", type: "text" }],
  config: z.strictObject({ unit: z.string().min(1) }),
  defaults: { unit: "W" },
  data: z.number(),
});
const registry = createRegistry([manifest]);
const meter: Instance = {
  id: "office",
  kind: "meter",
  enabled: true,
  pinned: false,
  priority: 50,
  options: { unit: "W" },
};
const view = { id: "work", name: "Work", modules: ["office"] };
const context: Omit<Context, "signal"> = {
  audience: "alex",
  name: "Alex",
  timeZone: "UTC",
  now: new Date(),
  mode: "live",
  preview: false,
};

it("rejects ambiguous registrations and broken editor defaults", () => {
  expect(() => createRegistry([manifest, manifest])).toThrow(/Duplicate/);
  expect(() => createRegistry([{ ...manifest, defaults: { unit: "" } }])).toThrow();
  expect(() => createRegistry([{ ...manifest, variants: ["focus", "focus"] }])).toThrow();
});

it("validates configuration, pins and named view membership together", () => {
  const disabled = { ...meter, id: "shed", enabled: false };
  const accepts = (modules: unknown[], views = [view]) =>
    registry.profile.safeParse({ modules, views }).success;
  expect(accepts([meter, disabled], [{ ...view, modules: ["office", "shed"] }])).toBe(true);
  for (const patch of [
    { kind: "unknown" },
    { priority: 101 },
    { options: { unit: "" } },
    { options: { unit: "W", extra: true } },
    { id: "NOT VALID" },
    { id: "x".repeat(49) },
    { enabled: false },
  ])
    expect(accepts([{ ...meter, ...patch }], [])).toBe(false);
  expect(accepts([meter, meter])).toBe(false);
  expect(accepts([meter, { ...disabled, pinned: true }])).toBe(false);
  expect(
    accepts(
      Array.from({ length: 4 }, (_, i) => ({ ...meter, id: "m" + i, pinned: true })),
      [],
    ),
  ).toBe(false);
  for (const modules of [["shed"], ["office", "missing"], ["office", "office"]])
    expect(accepts([meter, disabled], [{ ...view, modules }])).toBe(false);
  expect(accepts([meter], [view, { ...view, id: "other", name: " work " }])).toBe(false);
});

function setup(load: Provider<any, unknown>["load"]) {
  const onChange = vi.fn();
  const runtime = new Runtime({
    registry,
    onChange,
    providers: { meter: { load, refreshMs: 1000, expireMs: 3000 } },
  });
  return { runtime, onChange, read: () => runtime.read("home", meter, context) };
}
afterEach(() => {
  vi.useRealTimers();
});

it("isolates snapshots and refuses restricted requests before loading", () => {
  const load = vi.fn(() => 42);
  const { runtime, read, onChange } = setup(load);
  expect(read()).toMatchObject({ status: "ready", data: 42 });
  read();
  expect(load).toHaveBeenCalledTimes(1);
  for (const audience of ["guest", "shared"] as const)
    expect(runtime.read("home", meter, { ...context, audience })).toMatchObject({
      status: "error",
      data: null,
    });
  expect(load).toHaveBeenCalledTimes(1);
  runtime.read("other", meter, context);
  runtime.read("home", { ...meter, id: "shed" }, context);
  runtime.read("home", { ...meter, options: { unit: "kW" } }, context);
  runtime.read("home", meter, { ...context, mode: "morning" });
  runtime.read("home", meter, { ...context, audience: "sam" });
  runtime.read("home", meter, { ...context, preview: true });
  expect(load).toHaveBeenCalledTimes(7);
  expect(onChange).not.toHaveBeenCalled();
});

it("coalesces requests, serves stale only until expiry, then recovers", async () => {
  vi.useFakeTimers();
  const load = vi
    .fn()
    .mockResolvedValueOnce(42)
    .mockRejectedValueOnce(Error("secret"))
    .mockReturnValueOnce("invalid")
    .mockReturnValue(9);
  const { read, onChange } = setup(load);
  expect(read().status).toBe("loading");
  read();
  expect(load).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(0);
  expect(onChange).toHaveBeenCalledWith("home");
  expect(read().status).toBe("ready");
  await vi.advanceTimersByTimeAsync(1000);
  expect(read()).toMatchObject({ status: "stale", data: 42 });
  await vi.advanceTimersByTimeAsync(0);
  expect(read()).toMatchObject({ status: "stale", data: 42 });
  await vi.advanceTimersByTimeAsync(2000);
  expect(read()).toMatchObject({ status: "error", data: null, message: "Unavailable" });
  await vi.advanceTimersByTimeAsync(1000);
  expect(read()).toMatchObject({ status: "ready", data: 9 });
});

it("aborts timed-out and closed requests, ignoring late resolutions", async () => {
  vi.useFakeTimers();
  const signals: AbortSignal[] = [];
  let resolveFirst!: (result: number) => void;
  const first = new Promise<number>((resolve) => {
    resolveFirst = resolve;
  });
  const { read, onChange, runtime } = setup((_, ctx) => {
    signals.push(ctx.signal);
    return signals.length === 1 ? first : new Promise(() => {});
  });
  read();
  await vi.advanceTimersByTimeAsync(10000);
  expect(signals[0].aborted).toBe(true);
  resolveFirst(99);
  await vi.advanceTimersByTimeAsync(0);
  expect(read()).toMatchObject({ status: "error", data: null });
  await vi.advanceTimersByTimeAsync(1000);
  expect(read().status).toBe("loading");
  runtime.close();
  expect(signals[1].aborted).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
  expect(onChange).toHaveBeenCalledTimes(1);
});
