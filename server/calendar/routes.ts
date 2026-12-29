import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { authorization, authorize } from "./google";
import { Subscriptions, feedURL, readFeed } from "./subscriptions";
import { displaySeconds, nonce, Vault, type Slot } from "./vault";

export type CalendarSetup = { origin: string; resident: "alex" | "sam"; directory: string };
const cookie = "__Host-magpie";
export function deviceId(header = "") {
  return (
    header
      .split(";")
      .map((v) => v.trim())
      .find((v) => v.startsWith(cookie + "="))
      ?.slice(cookie.length + 1) ?? ""
  );
}
const slot = z.enum(["Personal", "Work"]);
const actions = z.discriminatedUnion("action", [
  z.object({ action: z.literal("status") }),
  z.object({ action: z.literal("pair"), code: z.string().min(1).max(80) }),
  z.object({ action: z.literal("forget") }),
  z.strictObject({
    action: z.literal("subscribe"),
    slot,
    url: z.string().trim().min(1).max(4096),
    name: z
      .string()
      .trim()
      .max(32)
      .regex(/^[\p{L}\p{N} ._&'-]*$/u)
      .optional(),
  }),
  z.strictObject({ action: z.literal("unsubscribe"), id: z.string().uuid() }),
  z.object({
    action: z.literal("client"),
    web: z.object({
      client_id: z.string().regex(/^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/),
      client_secret: z.string().min(1).max(1024),
      redirect_uris: z.array(z.string()),
    }),
  }),
  z.object({ action: z.literal("connect"), slot }),
  z.object({ action: z.literal("disconnect"), slot }),
  z.object({ action: z.literal("select"), slot, indices: z.array(z.int().min(0)).min(1).max(6) }),
]);

export function registerCalendars(
  server: FastifyInstance,
  setup: CalendarSetup,
  changed: (connected: boolean) => void,
  zone: string,
) {
  const { origin } = setup;
  if (new URL(origin).origin !== origin || !origin.startsWith("https://"))
    throw Error("Set an HTTPS calendar origin");
  const host = new URL(origin).host;
  const redirect = origin + "/auth/google/callback";
  const vault = new Vault(setup.directory);
  const subscriptions = new Subscriptions(zone, () => changed(false));
  const stop = new AbortController();
  server.addHook("onReady", async () => {
    for (const feed of vault.data.feeds ?? []) subscriptions.watch(feed);
  });
  server.addHook("onClose", async () => {
    stop.abort();
    subscriptions.close();
  });
  let checking = false;
  const pending = new Map<
    string,
    { device: string; slot: Slot; verifier: string; expires: number }
  >();
  const clear = (device: string, slot?: Slot) => {
    for (const [k, p] of pending)
      if (p.expires <= Date.now() || (p.device === device && (!slot || slot === p.slot)))
        pending.delete(k);
  };
  const cookieFor = (device: string) =>
    cookie +
    "=" +
    device +
    "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" +
    (device ? displaySeconds : 0);
  server.post("/api/calendar", { bodyLimit: 32768 }, async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    if (
      req.headers.host !== host ||
      req.headers.origin !== origin ||
      req.headers["content-type"]?.split(";")[0] !== "application/json"
    )
      return reply.code(403).send({});
    const parsed = actions.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({});
    const body = parsed.data;
    const device = deviceId(req.headers.cookie);
    const access = vault.access(device);
    if (body.action === "pair") {
      const value = vault.pair(body.code.trim());
      if (!value) return reply.code(403).send({});
      if (access.display) vault.forget(device);
      return reply.header("Set-Cookie", cookieFor(value)).send({ ok: true });
    }
    if (body.action === "forget" && access.display) {
      clear(device);
      vault.forget(device);
      return reply.header("Set-Cookie", cookieFor("")).send({ ok: true });
    }
    if (!access.admin) {
      if (body.action === "status") return access;
      return reply.code(403).send({});
    }
    const { client, accounts } = vault.data;
    if (body.action === "status") {
      const visible = (slot: Slot) => {
        const a = accounts[slot];
        if (!a) return null;
        return {
          primary: a.primary,
          calendars: a.calendars.map((c) => ({
            name: c.name,
            selected: a.selected.includes(c.id),
          })),
        };
      };
      return {
        ...access,
        configured: !!client,
        feeds: (vault.data.feeds ?? []).map((f) => subscriptions.status(f)),
        Personal: visible("Personal"),
        Work: visible("Work"),
      };
    }
    if (body.action === "subscribe") {
      if (checking) return reply.code(409).send({ reason: "checking" });
      let url: string;
      try {
        url = feedURL(body.url).href;
      } catch {
        return reply.code(400).send({ reason: "address" });
      }
      const existing = vault.data.feeds ?? [];
      if (existing.some((f) => f.url === url)) return reply.code(409).send({ reason: "duplicate" });
      if (existing.length >= 6) return reply.code(409).send({ reason: "limit" });
      checking = true;
      try {
        const reading = await readFeed(url, zone, stop.signal);
        if (!vault.access(device).admin) return reply.code(403).send({});
        const feed = { id: crypto.randomUUID(), slot: body.slot, url, name: body.name };
        vault.update((s) => {
          (s.feeds ??= []).push(feed);
        });
        subscriptions.watch(feed, reading);
      } catch {
        return reply.code(422).send({ reason: "unavailable" });
      } finally {
        checking = false;
      }
      changed(true);
      return { ok: true };
    }
    if (body.action === "unsubscribe") {
      if (!vault.data.feeds?.some((f) => f.id === body.id)) return reply.code(404).send({});
      vault.update((s) => {
        s.feeds = s.feeds?.filter((f) => f.id !== body.id);
      });
      subscriptions.remove(body.id);
      changed(false);
      return { ok: true };
    }
    if (body.action === "client") {
      const { client_id, client_secret, redirect_uris } = body.web;
      if (!redirect_uris.includes(redirect)) return reply.code(400).send({});
      if (Object.keys(accounts).length) return reply.code(409).send({});
      vault.update((s) => {
        s.client = { client_id, client_secret };
      });
      pending.clear();
      return { ok: true };
    }
    if (!client || body.action === "forget") return reply.code(400).send({});
    const slot = body.slot;
    const account = accounts[slot];
    if (body.action === "connect") {
      clear(device, slot);
      const state = nonce(),
        verifier = nonce();
      pending.set(state, { device, slot, verifier, expires: Date.now() + 600000 });
      return { url: authorization(client, redirect, state, verifier) };
    }
    if (!account) return reply.code(404).send({});
    if (body.action === "disconnect") {
      for (const [k, v] of pending) if (v.slot === slot) pending.delete(k);
      vault.update((s) => {
        delete s.accounts[slot];
      });
    } else {
      const selected = [...new Set(body.indices.map((i) => account.calendars[i]?.id))];
      if (selected.some((id) => !id)) return reply.code(400).send({});
      vault.update((s) => {
        s.accounts[slot]!.selected = selected;
      });
    }
    changed(false);
    return { ok: true };
  });

  server.get("/auth/google/callback", async (req, reply) => {
    reply.header("Cache-Control", "no-store").header("Referrer-Policy", "no-referrer");
    const go = (status: string) => reply.redirect("/?calendar=" + status + "#studio", 303);
    if (req.headers.host !== host) return reply.code(403).send({});
    const parsed = z
      .object({ state: z.string(), code: z.string().optional() })
      .safeParse(req.query);
    if (!parsed.success) return go("expired");
    const { state, code } = parsed.data;
    const p = pending.get(state);
    if (
      !p ||
      deviceId(req.headers.cookie) !== p.device ||
      !vault.access(p.device).admin ||
      p.expires <= Date.now()
    )
      return go("expired");
    pending.delete(state);
    const { client, accounts } = vault.data;
    if (!code || !client) return go("cancelled");
    try {
      const account = await authorize(client, redirect, code, p.verifier);
      if (
        !vault.access(p.device).admin ||
        vault.data.client?.client_id !== client.client_id ||
        vault.data.accounts[p.slot] !== accounts[p.slot]
      )
        return go("expired");
      const other = p.slot === "Personal" ? "Work" : "Personal";
      if (vault.data.accounts[other]?.primary === account.primary) return go("duplicate");
      if (accounts[p.slot] && accounts[p.slot]?.primary !== account.primary) return go("mismatch");
      const ids = accounts[p.slot]?.selected.filter((id) =>
        account.calendars.some((c) => c.id === id),
      );
      if (ids?.length) account.selected = ids;
      vault.update((s) => {
        s.accounts[p.slot] = account;
      });
      changed(true);
      return go("connected");
    } catch {
      return go("failed");
    }
  });
  return { vault, subscriptions };
}
