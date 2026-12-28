import Fastify from "fastify";
import files from "@fastify/static";
import websocket from "@fastify/websocket";
import { resolve } from "node:path";
import type { WebSocket } from "ws";
import { actions } from "../../packages/protocol";
import { openStore } from "./store";
import { Session, type Settings } from "./session";

export async function createServer({
  database,
  proxy = false,
  serve = true,
}: {
  database: string;
  proxy?: boolean;
  serve?: boolean;
}) {
  const server = Fastify();
  const store = openStore(database);
  const clients = new Map<WebSocket, { session: Session; household: string }>();
  await server.register(websocket, { options: { maxPayload: 8192 } });
  if (serve) await server.register(files, { root: resolve("dist") });
  server.get("/health", async () => ({ ok: true }));
  const beat = setInterval(() => {
    for (const socket of clients.keys()) {
      if (socket.bufferedAmount > 65536) socket.terminate();
      else if (socket.readyState === 1) socket.send(JSON.stringify({ type: "heartbeat" }));
    }
  }, 2000);
  server.addHook("onClose", async () => {
    clearInterval(beat);
    store.close();
  });

  server.get("/session", { websocket: true }, (socket, request) => {
    const { origin, host } = request.headers;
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
      : "local";
    const session = new Session();
    if ((request.query as { reconnect?: string }).reconnect === "1") session.audience = "guest";
    clients.set(socket, { session, household });
    socket.once("close", () => clients.delete(socket));
    const send = (target: WebSocket, view: Session, data: Settings) => {
      if (target.readyState === 1) target.send(JSON.stringify(view.snapshot(data)));
    };
    socket.on("message", (raw) => {
      try {
        const parsed = actions.safeParse(JSON.parse(raw.toString()));
        if (!parsed.success) throw Error("Invalid command or settings.");
        const current = store.load(household);
        const next = session.update(parsed.data, current);
        if (next === current) {
          send(socket, session, next);
          return;
        }
        store.save(household, next);
        for (const [peer, client] of clients) {
          if (client.household === household) send(peer, client.session, next);
        }
      } catch (error) {
        const reason = error instanceof Error ? error.message : "";
        const safe = [
          "Invalid command or settings.",
          "Choose a resident before editing.",
          "Settings changed elsewhere. Review the latest version.",
          "This view is unavailable.",
          "Enable this view first.",
        ];
        socket.send(
          JSON.stringify({
            type: "error",
            message: safe.includes(reason) ? reason : "Could not apply that change.",
          }),
        );
      }
    });
    send(socket, session, store.load(household));
  });
  return server;
}
