import Fastify from "fastify";
import files from "@fastify/static";
import websocket from "@fastify/websocket";
import { resolve } from "node:path";
import type { WebSocket } from "ws";
import { actions } from "../../packages/protocol";
import { openStore } from "./store";
import { Session } from "./session";
import type { Settings } from "./profiles";
import { Runtime } from "../../packages/sdk/runtime";
import { registry } from "../../modules/registry";
import { providers } from "../../modules/providers";
import type { HomeConfig } from "./home";
import { registerCalendars, deviceId, type CalendarSetup } from "../calendar/routes";
import { calendarProvider } from "../../modules/gcal/provider";

export async function createServer({
  database,
  proxy = false,
  serve = true,
  home,
  calendar,
}: {
  database: string;
  proxy?: boolean;
  serve?: boolean;
  home?: HomeConfig;
  calendar?: CalendarSetup;
}) {
  if (calendar && (!home || proxy)) throw Error("Calendar pairing requires a private household");
  if (proxy && home) throw new Error("Preview must not serve household settings");
  const server = Fastify();
  if (calendar)
    server.addHook("onRequest", async (_, reply) => {
      reply.header(
        "Content-Security-Policy",
        "frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
      );
      reply.header("Referrer-Policy", "no-referrer");
      reply.header("X-Content-Type-Options", "nosniff");
    });
  const store = openStore(database, home?.profiles);
  type Client = { session: Session; household: string; settings: Settings; last?: string };
  const clients = new Map<WebSocket, Client>();
  function send(socket: WebSocket, client: Client, force = false) {
    if (socket.readyState !== 1) return;
    if (socket.bufferedAmount > 65536) {
      socket.terminate();
      return;
    }
    const snapshot = client.session.snapshot(client.settings);
    if (calendar && snapshot.audience === calendar.resident) snapshot.calendarSetup = true;
    const signature = JSON.stringify({ ...snapshot, revision: 0 });
    if (force || signature !== client.last) {
      client.last = signature;
      socket.send(JSON.stringify(snapshot));
    }
  }
  const calendars =
    calendar &&
    registerCalendars(
      server,
      calendar,
      (connected) => {
        runtime.clear("gcal");
        const settings = store.load("home");
        const modules = settings[calendar.resident].modules;
        if (connected && !modules.some((m) => m.kind === "gcal") && modules.length < 12) {
          modules.push({
            id: "agenda-" + crypto.randomUUID().slice(0, 8),
            kind: "gcal",
            priority: 50,
            enabled: true,
            pinned: false,
            options: { limit: 5, hourCycle: 24 },
          });
          settings.revision++;
          store.save("home", settings);
        }
        for (const [socket, client] of clients) {
          client.settings = settings;
          send(socket, client, true);
        }
      },
      home!.timeZone,
    );
  const vault = calendars?.vault;
  // Refresh the current encounter, never replay an old provider's snapshot.
  const runtime = new Runtime({
    registry,
    providers: vault
      ? {
          ...providers,
          gcal: calendarProvider(
            (resident) => (resident === calendar?.resident ? vault.sources() : []),
            (resident, now) =>
              resident === calendar?.resident
                ? calendars.subscriptions.batches(vault.data.feeds ?? [], now)
                : [],
          ),
        }
      : providers,
    onChange(household) {
      for (const [socket, client] of clients)
        if (client.household === household) send(socket, client);
    },
  });
  await server.register(websocket, { options: { maxPayload: 32768 } });
  if (serve) await server.register(files, { root: resolve("dist") });
  server.get("/health", async () => ({ ok: true }));
  const beat = setInterval(() => {
    for (const [socket, client] of clients) {
      send(socket, client);
      if (socket.readyState === 1) socket.send(JSON.stringify({ type: "heartbeat" }));
    }
  }, 2000);
  server.addHook("onClose", async () => {
    clearInterval(beat);
    runtime.close();
    store.close();
  });

  server.get("/session", { websocket: true }, (socket, request) => {
    const { origin, host } = request.headers;
    if (calendar && (host !== new URL(calendar.origin).host || origin !== calendar.origin)) {
      socket.close(1008, "Expected private origin");
      return;
    }
    if (!proxy && origin && origin !== "http://" + host && origin !== "https://" + host) {
      socket.close(1008, "Expected same origin");
      return;
    }
    const visitor = request.headers["x-visitor-id"];
    // Hosted demo sessions with no visitor identity never share preference writes.
    const household = proxy
      ? typeof visitor === "string" && visitor
        ? visitor
        : crypto.randomUUID()
      : home
        ? "home"
        : "local";
    const device = deviceId(request.headers.cookie);
    const session: Session = new Session(
      runtime,
      household,
      proxy,
      home,
      vault
        ? (): boolean =>
            session.audience === calendar?.resident &&
            vault.access(device).display &&
            (!!vault.data.feeds?.length || vault.sources().length > 0)
        : undefined,
    );
    if ((request.query as { reconnect?: string }).reconnect === "1")
      session.selectAudience("guest");
    const client: Client = { session, household, settings: store.load(household) };
    clients.set(socket, client);
    socket.once("close", () => clients.delete(socket));
    socket.on("message", (raw) => {
      try {
        const parsed = actions.safeParse(JSON.parse(raw.toString()));
        if (!parsed.success) throw Error("Invalid command or settings.");
        const current = client.settings;
        const next = session.update(parsed.data, current);
        if (next === current) {
          send(socket, client, true);
          return;
        }
        store.save(household, next);
        for (const [peer, other] of clients) {
          if (other.household !== household) continue;
          other.settings = next;
          send(peer, other);
        }
      } catch (error) {
        const reason = error instanceof Error ? error.message : "";
        const safe = [
          "Invalid command or settings.",
          "Choose a resident before editing.",
          "Settings changed elsewhere. Review the latest version.",
          "This view is unavailable.",
          "Enable this module first.",
          "Create a view first.",
        ];
        socket.send(
          JSON.stringify({
            type: "error",
            message: safe.includes(reason) ? reason : "Could not apply that change.",
          }),
        );
      }
    });
    send(socket, client);
  });
  return server;
}
