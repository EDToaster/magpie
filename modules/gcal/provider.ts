import { z } from "zod";
import type { Audience, Context, Provider } from "../../packages/sdk/contract";
import type { Agenda, Config } from "./manifest";

function clock(minutes: number, cycle: Config["hourCycle"]) {
  const h = Math.floor(minutes / 60);
  const m = String(minutes % 60).padStart(2, "0");
  return cycle === 12
    ? (h % 12 || 12) + ":" + m + (h < 12 ? " AM" : " PM")
    : String(h).padStart(2, "0") + ":" + m;
}

function sample({ limit, hourCycle }: Config, ctx: Context): Agenda {
  const am = ctx.mode === "morning";
  const events: [number, string][] = !am
    ? [
        [1125, "Dinner with Jo"],
        [1200, "Evening walk"],
        [1290, "Read"],
      ]
    : ctx.audience === "alex"
      ? [
          [540, "Design review"],
          [750, "Lunch with Jo"],
          [1080, "Climbing"],
        ]
      : [
          [570, "Pilates"],
          [660, "Team meeting"],
          [1140, "Dinner at Kissa"],
        ];
  return {
    title: (am ? "Good morning, " : "Good evening, ") + ctx.name.slice(0, 48),
    rows: events.slice(0, limit).map(([minutes, label]) => ({
      when: clock(minutes, hourCycle),
      dateTime: clock(minutes, 24),
      label,
    })),
  };
}

const token = z.object({ access_token: z.string().min(1) });
const events = z.object({
  items: z.array(
    z.object({
      status: z.string().optional(),
      visibility: z.string().optional(),
      iCalUID: z.string().optional(),
      summary: z.string().optional(),
      start: z.union([
        z.object({ date: z.iso.date() }),
        z.object({ dateTime: z.iso.datetime({ offset: true }) }),
      ]),
    }),
  ),
});

export async function request<T>(
  url: URL | string,
  init: RequestInit,
  schema: z.ZodType<T>,
  failure: string,
) {
  try {
    const response = await fetch(url, { ...init, redirect: "error" });
    if (response.ok) return schema.parse(await response.json());
  } catch {
    // Never surface upstream bodies, request URLs or validation details to a display.
    if (init.signal?.aborted) throw new Error("Calendar request interrupted");
  }
  throw new Error(failure);
}

function connection(audience: Audience) {
  if (audience !== "alex" && audience !== "sam") return;
  const prefix = "MAGPIE_GCAL_" + audience.toUpperCase();
  const client_id = process.env.MAGPIE_GCAL_CLIENT_ID;
  const client_secret = process.env.MAGPIE_GCAL_CLIENT_SECRET;
  const refresh_token = process.env[prefix + "_REFRESH_TOKEN"];
  const id = process.env[prefix + "_CALENDAR_ID"] ?? "primary";
  if (client_id && client_secret && refresh_token && id && id !== "." && id !== "..") {
    return { client_id, client_secret, refresh_token, id };
  }
}

export function gcalConfigured(audience: Audience): boolean {
  return Boolean(connection(audience));
}

export type CalendarSource = {
  client_id: string;
  client_secret: string;
  refresh_token: string;
  ids: string[];
  source?: "Personal" | "Work";
};

export async function refresh(source: CalendarSource, signal: AbortSignal) {
  const { client_id, client_secret, refresh_token } = source;
  const { access_token } = await request(
    "https://oauth2.googleapis.com/token",
    {
      method: "POST",
      signal,
      body: new URLSearchParams({
        grant_type: "refresh_token",
        client_id,
        client_secret,
        refresh_token,
      }),
    },
    token,
    "Google Calendar authorization failed",
  );
  return access_token;
}

type CalendarItem = z.infer<typeof events>["items"][number] & { source?: "Personal" | "Work" };
export type FeedBatch = { items?: CalendarItem[]; failed: boolean };
export function calendarProvider(
  resolve: (resident: "alex" | "sam") => CalendarSource[],
  feeds: (resident: "alex" | "sam", now: Date) => FeedBatch[] = () => [],
): Provider<Config, Agenda> {
  return {
    refreshMs: 5 * 60_000,
    expireMs: 15 * 60_000,
    async load(config, ctx) {
      if (ctx.audience !== "alex" && ctx.audience !== "sam") throw new Error("Resident required");
      if (ctx.mode !== "live") return sample(config, ctx);
      if (ctx.preview) return { title: "Google Calendar", state: "preview", rows: [] };
      const sources = resolve(ctx.audience);
      const batches = feeds(ctx.audience, ctx.now);
      if (!sources.length && !batches.length)
        return { title: "Calendar", state: "disconnected", rows: [] };
      const signal = AbortSignal.any([ctx.signal, AbortSignal.timeout(8_000)]);
      signal.throwIfAborted();
      const results = await Promise.all(
        sources.map(async (source) => {
          const access = refresh(source, signal);
          return Promise.allSettled(
            source.ids.map(async (id) => {
              const access_token = await access;
              const url = new URL(
                "https://www.googleapis.com/calendar/v3/calendars/" +
                  encodeURIComponent(id) +
                  "/events",
              );
              url.search = new URLSearchParams({
                timeMin: ctx.now.toISOString(),
                timeZone: ctx.timeZone,
                singleEvents: "true",
                orderBy: "startTime",
                showDeleted: "false",
                maxResults: String(config.limit),
                fields: "items(status,summary,start(date,dateTime),iCalUID,visibility)",
              }).toString();
              const { items } = await request(
                url,
                {
                  signal,
                  headers: { Authorization: "Bearer " + access_token },
                },
                events,
                "Google Calendar events unavailable",
              );
              return items.map((item) => ({ ...item, source: source.source }));
            }),
          );
        }),
      );
      const responses = results.flat();
      const successful = responses.filter((r) => r.status === "fulfilled");
      if (!successful.length && !batches.some((b) => b.items))
        throw (
          responses.find((r) => r.status === "rejected")?.reason ?? Error("No calendar selected")
        );
      const partial = successful.length !== responses.length || batches.some((b) => b.failed);
      const date = new Intl.DateTimeFormat("sv-SE", { timeZone: ctx.timeZone });
      const time = new Intl.DateTimeFormat("en-US", {
        timeZone: ctx.timeZone,
        hourCycle: config.hourCycle === 12 ? "h12" : "h23",
        hour: config.hourCycle === 12 ? "numeric" : "2-digit",
        minute: "2-digit",
      });
      const today = date.format(ctx.now);
      // Use local civil dates for all-day items, absolute times for timed items.
      const items: CalendarItem[] = [
        ...successful.flatMap((r) => r.value),
        ...batches.flatMap((b) => b.items ?? []),
      ];
      const key = (item: (typeof items)[number]) =>
        "date" in item.start ? item.start.date : Date.parse(item.start.dateTime);
      const ordering = (item: (typeof items)[number]) =>
        "date" in item.start
          ? item.start.date
          : date.format(new Date(item.start.dateTime)) + "T" + Date.parse(item.start.dateTime);
      // If either copy is private, redact both regardless of account order.
      const unique = new Map<string | number, (typeof items)[number]>();
      for (const [index, item] of items.entries()) {
        if (item.status === "cancelled") continue;
        const occurrence = item.iCalUID ? JSON.stringify([item.iCalUID, key(item)]) : index;
        const previous = unique.get(occurrence);
        if (!previous) unique.set(occurrence, item);
        else if (item.visibility === "private" || item.visibility === "confidential")
          previous.visibility = "private";
      }
      const rows = [...unique.values()]
        .sort((a, b) => ordering(a).localeCompare(ordering(b)))
        .slice(0, config.limit)
        .map(({ start, summary, visibility, source }) => {
          // All-day dates are civil dates, not instants at UTC midnight.
          const allDay = "date" in start;
          const dateTime = allDay ? start.date : start.dateTime;
          const day = allDay ? dateTime : date.format(new Date(dateTime));
          const hour = allDay ? "All day" : time.format(new Date(dateTime));
          const when = day < today ? "Ongoing" : day === today ? hour : day.slice(5) + " · " + hour;
          const label =
            visibility === "private" || visibility === "confidential"
              ? "Busy"
              : summary?.replace(/[\p{Cc}\p{Bidi_Control}]/gu, " ").trim() || "Busy";
          return {
            source,
            when,
            dateTime,
            label:
              label.length > 80 ? label.slice(0, 79).replace(/[\uD800-\uDBFF]$/, "") + "…" : label,
          };
        });
      return { title: "On your calendar", rows, partial };
    },
  };
}

export const provider = calendarProvider((resident) => {
  const value = connection(resident);
  return value ? [{ ...value, ids: [value.id] }] : [];
});
