import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, expect, it, vi } from "vitest";
import { createServer } from "../server/core/server";
import { Vault } from "../server/calendar/vault";
import { initialSettings } from "../server/core/profiles";
import { calendarProvider } from "../modules/gcal/provider";
import { manifest } from "../modules/gcal/manifest";
import { snapshot } from "../packages/protocol";

const host = "mirror.example.test";
const origin = "https://" + host;
const callback = "/auth/google/callback";
const network = vi.fn<typeof fetch>();
afterEach(() => {
  vi.unstubAllGlobals();
  network.mockReset();
});
async function fixture() {
  vi.stubGlobal("fetch", network);
  const directory = mkdtempSync(join(tmpdir(), "calendar-"));
  const empty = {
    modules: initialSettings().alex.modules.filter((m) => m.kind === "clock"),
    views: [],
  };
  const app = await createServer({
    database: ":memory:",
    serve: false,
    home: {
      labels: { alex: "Test", sam: "Other" },
      timeZone: "UTC",
      defaultResident: "alex",
      profiles: { alex: empty, sam: empty },
    },
    calendar: { directory, origin, resident: "alex" },
  });
  const post = (payload: object, cookie = "") =>
    app.inject({
      method: "POST",
      url: "/api/calendar",
      headers: { host, origin, cookie },
      payload,
    });
  const code = execFileSync(process.execPath, ["server/calendar/pair.mjs", directory], {
    encoding: "utf8",
  })
    .trim()
    .split(" ")
    .at(-1)!;
  const pair = await post({ action: "pair", code });
  expect(pair.statusCode).toEqual(200);
  const cookie = String(pair.headers["set-cookie"]).split(";")[0];
  const status = () => post({ action: "status" }, cookie);
  const setup = () =>
    post(
      {
        action: "client",
        web: {
          client_id: "sample.apps.googleusercontent.com",
          client_secret: "fake-client-secret",
          redirect_uris: [origin + callback],
        },
      },
      cookie,
    );
  const start = async (slot: string) => {
    const r = await post({ action: "connect", slot }, cookie);
    const u = new URL(r.json().url);
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("redirect_uri")).toBe(origin + callback);
    expect(u.searchParams.get("access_type")).toBe("offline");
    const path = callback + "?state=" + u.searchParams.get("state") + "&code=fixture";
    return (auth = cookie) => app.inject({ url: path, headers: { cookie: auth, host } });
  };
  const close = async () => {
    await app.close();
    rmSync(directory, { recursive: true, force: true });
  };
  return { app, post, setup, start, code, cookie, status, directory, close };
}
function consent(primary: string) {
  network
    .mockResolvedValueOnce(
      Response.json({
        access_token: "fake-access",
        refresh_token: "fake-refresh-" + primary,
        scope:
          "https://www.googleapis.com/auth/calendar.events.readonly https://www.googleapis.com/auth/calendar.calendarlist.readonly",
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        items: [
          { primary: true, id: primary, summary: "Main" },
          { id: "secondary", summary: "Holidays" },
        ],
      }),
    );
}
it("pairs once, requires the same owner browser for consent, and keeps grants off the wire", async () => {
  const f = await fixture();
  try {
    expect((await f.post({ action: "pair", code: f.code })).statusCode).toBe(403);
    expect((await f.post({ action: "connect", slot: "Work" })).statusCode).toBe(403);
    expect((await f.setup()).statusCode).toBe(200);
    const finish = await f.start("Personal");
    expect((await finish("")).headers.location).toContain("expired");
    expect(network).not.toHaveBeenCalled();
    consent("one@example.test");
    expect((await finish()).headers.location).toContain("connected");
    expect((await finish()).headers.location).toContain("expired");
    const second = await f.start("Work");
    consent("one@example.test");
    expect((await second()).headers.location).toContain("duplicate");
    consent("two@example.test");
    expect((await (await f.start("Work"))()).headers.location).toContain("connected");
    expect(
      (await f.post({ action: "select", slot: "Work", indices: [1] }, f.cookie)).statusCode,
    ).toBe(200);
    const result = await f.status();
    expect(result.body).not.toMatch(/fake-|secret|token/);
    expect(result.json().Work.calendars.map((c: { selected: boolean }) => c.selected)).toEqual([
      false,
      true,
    ]);
    expect((await f.post({ action: "status" })).json()).toEqual({ admin: false, display: false });
    expect(readFileSync(join(f.directory, "accounts.bin")).toString()).not.toMatch(
      /fake-|example.test/,
    );
    expect(new Vault(f.directory).sources().map((s) => s.ids)).toEqual([
      ["one@example.test"],
      ["secondary"],
    ]);
    await f.post({ action: "disconnect", slot: "Work" }, f.cookie);
    expect(new Vault(f.directory).sources().length).toBe(1);
    await f.post({ action: "forget" }, f.cookie);
    expect((await f.status()).json()).toEqual({ admin: false, display: false });
  } finally {
    await f.close();
  }
});

it("adds one agenda only for the paired resident, even with a warm provider cache", async () => {
  const f = await fixture();
  try {
    await f.setup();
    consent("one@example.test");
    const finish = await f.start("Personal");
    expect((await finish()).headers.location).toContain("connected");
    network
      .mockResolvedValueOnce(Response.json({ access_token: "access" }))
      .mockResolvedValueOnce(
        Response.json({ items: [{ start: { date: "2035-05-02" }, summary: "Appointment" }] }),
      );
    const read = async (cookie: string, audience?: string) => {
      const ws = await f.app.injectWS("/session", { headers: { origin, host, cookie } });
      try {
        return await new Promise<ReturnType<typeof snapshot.parse>>((resolve, reject) => {
          const timer = setTimeout(() => reject(Error("no snapshot")), 1500);
          ws.on("message", (raw) => {
            const s = snapshot.safeParse(JSON.parse(raw.toString()));
            if (
              !s.success ||
              s.data.audience !== (audience ?? "alex") ||
              s.data.tiles.some((t) => t.status === "loading")
            )
              return;
            clearTimeout(timer);
            resolve(s.data);
          });
          ws.send(JSON.stringify({ type: "audience", value: audience ?? "alex" }));
        });
      } finally {
        ws.terminate();
      }
    };
    expect(JSON.stringify((await read(f.cookie)).tiles)).toContain("Appointment");
    for (const value of [
      await read(""),
      await read(f.cookie, "sam"),
      await read(f.cookie, "guest"),
    ])
      expect(value.tiles.some((t) => t.kind === "gcal")).toBe(false);
  } finally {
    await f.close();
  }
});
it("accepts an iCal subscription with no Google client and protects the address and agenda", async () => {
  const f = await fixture();
  try {
    const url =
      "https://calendar.google.com/calendar/ical/test%40example.test/private-fixture/basic.ics";
    const body = { action: "subscribe", slot: "Work", name: "Schedule", url };
    expect((await f.post(body)).statusCode).toBe(403);
    expect(network).not.toHaveBeenCalled();
    const instant =
      new Date(Date.now() + 3600000).toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
    network.mockResolvedValueOnce(
      new Response(
        [
          "BEGIN:VCALENDAR",
          "VERSION:2.0",
          "BEGIN:VEVENT",
          "UID:upcoming",
          "DTSTART:" + instant,
          "DURATION:PT1H",
          "SUMMARY:Sample event",
          "END:VEVENT",
          "END:VCALENDAR",
        ].join("\r\n"),
      ),
    );
    const added = await f.post(body, f.cookie);
    expect(added.statusCode).toBe(200);
    expect((await f.post(body, f.cookie)).statusCode).toBe(409);
    const status = await f.status();
    expect(status.body).not.toMatch(/private-fixture|calendar.google.com|Sample event/);
    const [feed] = status.json().feeds;
    expect(feed).toMatchObject({ slot: "Work", name: "Schedule", failed: false });
    expect(readFileSync(join(f.directory, "accounts.bin")).includes("private-fixture")).toBe(false);
    expect(new Vault(f.directory).data.feeds?.length).toBe(1);
    const read = async (cookie: string) => {
      const ws = await f.app.injectWS("/session", { headers: { host, origin, cookie } });
      try {
        return await new Promise<string>((resolve, reject) => {
          const timer = setTimeout(() => reject(Error("no snapshot")), 2000);
          ws.on("message", (raw) => {
            const s = snapshot.safeParse(JSON.parse(raw.toString()));
            if (!s.success || s.data.tiles.some((t) => t.status === "loading")) return;
            clearTimeout(timer);
            resolve(raw.toString());
          });
          ws.send(JSON.stringify({ type: "audience", value: "alex" }));
        });
      } finally {
        ws.terminate();
      }
    };
    const agenda = await read(f.cookie);
    expect(agenda).toContain("Sample event");
    expect(agenda).not.toContain("private-fixture");
    expect(await read("")).not.toContain("Sample event");
    expect((await f.post({ action: "unsubscribe", id: feed.id }, f.cookie)).statusCode).toBe(200);
    expect((await f.status()).json().feeds).toEqual([]);
    expect(await read(f.cookie)).not.toContain("Sample event");
    expect(network).toHaveBeenCalledOnce();
  } finally {
    await f.close();
  }
});
it("orders across accounts, keeps recurring instances, and masks private events", async () => {
  const provider = calendarProvider(() =>
    ["A", "B"].map((id, i) => ({
      client_id: "client",
      client_secret: "secret",
      refresh_token: id,
      source: i ? "Work" : "Personal",
      ids: [id],
    })),
  );
  const event = (hour: number, summary: string, extra = {}) => ({
    start: { dateTime: "2032-01-02T" + hour + ":00:00Z" },
    summary,
    ...extra,
  });
  const shared = event(13, "Meeting", { iCalUID: "series" });
  let unavailable = false;
  vi.stubGlobal("fetch", async (url: URL | string) => {
    if (typeof url === "string") return Response.json({ access_token: "access" });
    if (url.pathname.includes("/A/"))
      return Response.json({ items: [shared, event(14, "Later", { iCalUID: "series" })] });
    if (unavailable) throw Error();
    return Response.json({
      items: [
        event(12, "Sensitive", { visibility: "private" }),
        { ...shared, visibility: "private" },
      ],
    });
  });
  const load = () =>
    provider.load(manifest.defaults, {
      mode: "live",
      name: "Test",
      timeZone: "UTC",
      preview: false,
      audience: "alex",
      signal: new AbortController().signal,
      now: new Date("2032-01-02T10:00:00Z"),
    });
  const agenda = await load();
  expect(agenda.rows.map((r) => [r.label, r.source])).toEqual([
    ["Busy", "Work"],
    ["Busy", "Personal"],
    ["Later", "Personal"],
  ]);
  unavailable = true;
  expect(await load()).toMatchObject({
    partial: true,
    rows: [{ label: "Meeting" }, { label: "Later" }],
  });
});
