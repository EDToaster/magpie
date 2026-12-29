// Server only: don't re-export this file from the browser SDK.
import type { Context, Instance, Manifest, Options, Provider, Tile, createRegistry } from "./index";

type RequestContext = Omit<Context, "signal">;
type AnyProvider = Provider<any, any>;
type Host = {
  registry: ReturnType<typeof createRegistry>;
  providers: Record<string, AnyProvider>;
  onChange: (household: string) => void;
};
type Entry = {
  kind: string;
  next: number;
  expires: number;
  data?: unknown;
  cancel?: () => void;
  failed: boolean;
};

const maxEntries = 256;
const timeoutMs = 10_000;

export class Runtime {
  private readonly cache = new Map<string, Entry>();
  private closed = false;
  constructor(private readonly host: Host) {
    for (const p of Object.values(host.providers)) {
      if (
        !Number.isFinite(p.refreshMs) ||
        p.refreshMs <= 0 ||
        !Number.isFinite(p.expireMs) ||
        p.expireMs < p.refreshMs
      )
        throw new Error("Expected 0 < refreshMs <= expireMs");
    }
  }

  read(household: string, instance: Instance, ctx: RequestContext): Tile {
    const { id, kind } = instance;
    const error: Tile = { id, kind, data: null, status: "error", message: "Unavailable" };
    if (this.closed || !instance.enabled) return error;
    try {
      const manifest = this.host.registry.get(kind);
      if (!manifest.public && ctx.audience !== "alex" && ctx.audience !== "sam") return error;
      const options = manifest.config.parse(instance.options);
      if (!Object.hasOwn(this.host.providers, kind))
        return { id, kind, status: "ready", data: manifest.data.parse(null) };

      const key = JSON.stringify([
        household,
        ctx.audience,
        ctx.name,
        ctx.mode,
        ctx.timeZone,
        ctx.preview,
        id,
        kind,
        Object.keys(options)
          .sort()
          .map((k) => [k, options[k]]),
      ]);
      const entry = this.touch(key, kind);
      if (!entry.cancel && Date.now() >= entry.next)
        this.start(household, entry, manifest, this.host.providers[kind], options, ctx);
      if (Date.now() < entry.expires) {
        return {
          id,
          kind,
          data: entry.data,
          status: entry.failed || entry.cancel ? "stale" : "ready",
        };
      }
      return entry.cancel ? { id, kind, status: "loading", data: null } : error;
    } catch {
      return error;
    }
  }

  private touch(key: string, kind: string): Entry {
    const cached = this.cache.get(key);
    if (cached) this.cache.delete(key);
    else if (this.cache.size >= maxEntries) {
      const oldest = this.cache.keys().next().value!;
      this.cache.get(oldest)?.cancel?.();
      this.cache.delete(oldest);
    }
    const entry = cached ?? { kind, next: 0, expires: 0, failed: false };
    this.cache.set(key, entry);
    return entry;
  }

  private start(
    household: string,
    entry: Entry,
    manifest: Manifest,
    provider: AnyProvider,
    options: Options,
    ctx: RequestContext,
  ) {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Ignore late results even if a provider does not cooperate with abort.
    const cancel = () => {
      clearTimeout(timer);
      delete entry.cancel;
      controller.abort();
    };
    entry.cancel = cancel;
    const finish = (ok: boolean, result?: unknown) => {
      if (entry.cancel !== cancel) return;
      clearTimeout(timer);
      delete entry.cancel;
      entry.next = Date.now() + provider.refreshMs;
      entry.failed = true;
      if (ok) {
        try {
          entry.data = manifest.data.parse(result);
          entry.expires = Date.now() + provider.expireMs;
          entry.failed = false;
        } catch {
          // Invalid payloads must not replace the last validated result.
        }
      }
      if (timer)
        queueMicrotask(() => {
          if (!this.closed) this.host.onChange(household);
        });
    };
    try {
      const result = provider.load(options, { ...ctx, signal: controller.signal });
      if (typeof result?.then !== "function") return finish(true, result);
      timer = setTimeout(() => {
        finish(false);
        controller.abort();
      }, timeoutMs);
      timer.unref();
      Promise.resolve(result).then(
        (data) => finish(true, data),
        () => finish(false),
      );
    } catch {
      finish(false);
    }
  }

  clear(kind?: string) {
    for (const [key, entry] of this.cache)
      if (!kind || entry.kind === kind) {
        entry.cancel?.();
        this.cache.delete(key);
      }
  }
  close() {
    this.closed = true;
    this.clear();
  }
}
