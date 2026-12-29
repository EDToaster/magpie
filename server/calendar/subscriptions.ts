import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { Feed } from "./vault";
import type { FeedBatch } from "../../modules/gcal/provider";

export const interval = 10 * 60_000;
const maxBytes = 16 * 1024 * 1024;
const output = z
  .array(
    z.object({
      until: z.number().finite(),
      start: z.union([z.object({ date: z.iso.date() }), z.object({ dateTime: z.iso.datetime() })]),
      iCalUID: z.string().optional(),
      visibility: z.string(),
      summary: z.string(),
    }),
  )
  .max(128);
type Reading = { items: z.infer<typeof output>; synced: number };
type Cache = {
  reading?: Reading;
  failed: boolean;
  controller: AbortController;
  timer?: NodeJS.Timeout;
};

export function feedURL(input: string) {
  const url = new URL(input.trim().replace(/^webcal:\/\//i, "https://"));
  if (url.protocol !== "https:" || url.port || url.username || url.password || url.hash)
    throw Error("Expected HTTPS");
  // Never use the submitted address as an unrestricted network destination.
  if (url.hostname === "calendar.google.com") {
    if (
      !/^\/calendar\/ical\/[^/]+\/(?:private-[a-z0-9_-]+|public)\/(?:basic|full)\.ics$/i.test(
        url.pathname,
      )
    )
      throw Error("Expected Google Calendar iCal link");
  } else {
    const trusted = (process.env.MAGPIE_ICAL_HOSTS ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase());
    if (!trusted.includes(url.hostname)) throw Error("Unsupported calendar host");
  }
  return url;
}

export async function readFeed(url: string, zone: string, stop: AbortSignal): Promise<Reading> {
  const signal = AbortSignal.any([stop, AbortSignal.timeout(18000)]);
  try {
    const response = await fetch(feedURL(url), {
      signal,
      redirect: "error",
      credentials: "omit",
      headers: { Accept: "text/calendar, application/octet-stream;q=0.8" },
    });
    if (
      !response.ok ||
      !response.body ||
      Number(response.headers.get("content-length")) > maxBytes
    ) {
      await response.body?.cancel();
      throw Error();
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const part of response.body as unknown as AsyncIterable<Uint8Array>) {
      if ((size += part.byteLength) > maxBytes) throw Error();
      chunks.push(Buffer.from(part));
    }
    const synced = Date.now();
    const items = await new Promise<Reading["items"]>((resolve, reject) => {
      const child = execFile(
        process.execPath,
        [
          "--max-old-space-size=256",
          fileURLToPath(new URL("./parse-ical.mjs", import.meta.url)),
          String(synced),
        ],
        {
          env: { TZ: zone },
          encoding: "utf8",
          timeout: 10000,
          killSignal: "SIGKILL",
          maxBuffer: 1024 * 1024,
          signal,
        },
        (err, stdout) => {
          if (err) return reject(Error());
          try {
            resolve(output.parse(JSON.parse(stdout)));
          } catch {
            reject(Error());
          }
        },
      );
      child.stdin?.on("error", () => reject(Error()));
      child.stdin?.end(Buffer.concat(chunks));
    });
    return { synced, items };
  } catch {
    // Fetch errors can contain the URL and parser diagnostics can contain event details.
    throw Error("Could not read calendar feed");
  }
}

export class Subscriptions {
  private entries = new Map<string, Cache>();
  constructor(
    private zone: string,
    private notify: () => void,
  ) {}
  watch(feed: Feed, reading?: Reading) {
    this.remove(feed.id);
    const entry: Cache = { reading, failed: false, controller: new AbortController() };
    this.entries.set(feed.id, entry);
    const schedule = () => {
      entry.timer = setTimeout(poll, interval);
      entry.timer.unref();
    };
    const poll = async () => {
      const signal = entry.controller.signal;
      try {
        entry.reading = await readFeed(feed.url, this.zone, signal);
        entry.failed = false;
      } catch {
        entry.failed = true;
      }
      if (signal.aborted) return;
      schedule();
      this.notify();
    };
    if (reading) schedule();
    else void poll();
  }
  status({ id, slot, name }: Feed) {
    const entry = this.entries.get(id);
    return { id, slot, name, synced: entry?.reading?.synced ?? null, failed: !!entry?.failed };
  }
  batches(feeds: Feed[], now: Date): FeedBatch[] {
    return feeds.map(({ id, slot }) => {
      const entry = this.entries.get(id);
      const data = entry?.reading;
      if (!data || +now - data.synced > 15 * 60000) return { failed: true };
      return {
        failed: !!entry?.failed,
        items: data.items
          .filter((i) => i.until > +now)
          .map(({ until, ...item }) => ({ ...item, source: slot })),
      };
    });
  }
  remove(id: string) {
    const entry = this.entries.get(id);
    if (entry) {
      clearTimeout(entry.timer);
      entry.controller.abort();
      this.entries.delete(id);
    }
  }
  close() {
    for (const id of this.entries.keys()) this.remove(id);
  }
}
