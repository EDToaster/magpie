import { useEffect, useState } from "react";
import { CalendarDays, Plus, Trash2 } from "lucide-react";
type Slot = "Personal" | "Work";
type Account = { primary: string; calendars: { name: string; selected: boolean }[] };
type Feed = { id: string; slot: Slot; name?: string; synced: number | null; failed: boolean };
type Status = { admin: boolean; display: boolean; configured?: boolean; feeds?: Feed[] } & Partial<
  Record<Slot, Account | null>
>;
const outcomes: Record<string, string> = {
  connected: "Connected. Your primary calendar is selected.",
  expired: "Your setup session expired. Pair again to continue.",
  failed: "Could not connect. Check Google permissions and your administrator’s app policy.",
  cancelled: "Sign-in cancelled. Your connections haven’t changed.",
  duplicate: "That account is already connected. Choose your other Google account.",
  mismatch: "Choose the same Google account to reconnect, or disconnect it first.",
};
async function call<T>(action: string, values: object = {}): Promise<T> {
  const response = await fetch("/api/calendar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...values }),
    cache: "no-store",
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw Error(response.status === 403 ? "expired" : body.reason || "invalid");
  }
  return response.json();
}
export function CalendarAccounts() {
  const [result] = useState(() => new URLSearchParams(location.search).get("calendar"));
  const [message, note] = useState(
    result && Object.hasOwn(outcomes, result) ? outcomes[result] : "",
  );
  const [status, set] = useState<Status>();
  const [busy, lock] = useState(false);
  const [code, enter] = useState("");
  const [replace, changeClient] = useState(false);
  const [open, toggle] = useState(!!result);
  const [adding, add] = useState(false);
  async function refresh() {
    try {
      set(await call<Status>("status"));
    } catch {
      note("Cannot reach the calendar service. Reopen Studio to retry.");
    }
  }
  useEffect(() => {
    if (result) history.replaceState(null, "", location.pathname + "#studio");
    void refresh();
    const id = window.setInterval(() => void refresh(), 60000);
    return () => clearInterval(id);
  }, []);
  async function run(action: string, values: object) {
    lock(true);
    note("");
    try {
      const response = await call<{ url?: string }>(action, values);
      if (action === "connect" && response.url) {
        location.assign(response.url);
        return;
      }
      if (action === "pair" || action === "forget") {
        location.replace("/?calendar=setup#studio");
        return;
      }
      changeClient(false);
      if (action === "subscribe") {
        add(false);
        note("Calendar added. Magpie checks for updates every 10 minutes.");
      }
      if (action === "unsubscribe") note("Subscription removed.");
      await refresh();
    } catch (error) {
      if (action === "subscribe") {
        const issues: Record<string, string> = {
          address: "Use a Google Calendar secret iCal link or a feed from an approved HTTPS host.",
          duplicate: "This calendar link is already subscribed.",
          limit: "Remove a subscription before adding another.",
          checking: "Another link is being checked. Try again shortly.",
          unavailable:
            "Couldn’t read a calendar at this address. Check that the link is current and accessible.",
          expired: "Pair this browser again before adding a link.",
        };
        const reason = error instanceof Error ? error.message : "";
        note(issues[reason] ?? "Check the link and use a short name without special characters.");
        await refresh();
        return;
      }
      note(
        action === "pair"
          ? "That code is invalid or expired. Generate a new one on the server."
          : action === "client"
            ? "Choose the Web application JSON with this exact callback URL."
            : "Couldn’t save. Check your connection or pair again.",
      );
      await refresh();
    } finally {
      lock(false);
    }
  }
  return (
    <details className="accounts" open={open} onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>Calendar accounts</summary>
      {message && (
        <p role="status" className="hint">
          {message}
        </p>
      )}
      <fieldset disabled={busy}>
        {!status ? (
          <p className="hint">Checking access…</p>
        ) : !status.admin ? (
          <>
            <p className="hint">
              {status.display
                ? "This browser can show events. Pair again to manage iCal links and Google accounts."
                : "Pair this browser to show your calendar and manage Personal and Work accounts. Only pair devices you trust."}
            </p>
            <form
              className="line"
              onSubmit={(e) => {
                e.preventDefault();
                void run("pair", { code });
              }}
            >
              <input
                type="password"
                value={code}
                onChange={(e) => enter(e.target.value)}
                autoComplete="off"
                aria-label="Pairing code"
                placeholder="One-use code"
                required
              />
              <button>Pair browser</button>
            </form>
          </>
        ) : (
          <>
            <div className="ical-feeds">
              <div className="line">
                <strong>
                  <CalendarDays /> iCal subscriptions
                </strong>
                {!adding && (
                  <button
                    onClick={() => {
                      note("");
                      add(true);
                    }}
                    disabled={(status.feeds?.length ?? 0) >= 6}
                  >
                    <Plus />
                    Add link
                  </button>
                )}
              </div>
              {!adding && !status.feeds?.length && (
                <p className="hint">
                  Use a private calendar link without signing in to Google. Updates every 10
                  minutes.
                </p>
              )}
              {status.feeds?.map((feed, i) => {
                const label =
                  feed.name ||
                  feed.slot +
                    " calendar" +
                    (status.feeds!.filter((f) => f.slot === feed.slot).length > 1
                      ? " " + (i + 1)
                      : "");
                return (
                  <div className="line" key={feed.id}>
                    <div className="feed-name">
                      <span>{label}</span>
                      <small>
                        {feed.slot} ·{" "}
                        {feed.failed
                          ? "Refresh failed · retrying"
                          : feed.synced
                            ? "Updated " +
                              new Date(feed.synced).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : "Checking…"}
                      </small>
                    </div>
                    <button
                      className="quiet"
                      aria-label={"Remove " + label}
                      title={"Remove " + label}
                      onClick={() => {
                        if (confirm("Remove " + label + " from the mirror?"))
                          void run("unsubscribe", { id: feed.id });
                      }}
                    >
                      <Trash2 />
                    </button>
                  </div>
                );
              })}
              {adding && (
                <form
                  className="feed-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const data = new FormData(form);
                    const url = String(data.get("address") ?? "").trim();
                    (form.elements.namedItem("address") as HTMLInputElement).value = "";
                    void run("subscribe", {
                      slot: data.get("slot"),
                      name: data.get("nickname"),
                      url,
                    });
                  }}
                >
                  <label>
                    Show as
                    <select
                      name="slot"
                      defaultValue={status.Personal && !status.Work ? "Work" : "Personal"}
                    >
                      <option>Personal</option>
                      <option>Work</option>
                    </select>
                  </label>
                  <label>
                    Nickname (optional)
                    <input name="nickname" maxLength={32} placeholder="e.g. Family" />
                  </label>
                  <label>
                    Private iCal link
                    <input
                      name="address"
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      required
                      maxLength={4096}
                      placeholder="Paste the secret .ics address"
                    />
                  </label>
                  <small>
                    Use only links you’re allowed to share with this server. The link is encrypted
                    and won’t be shown again.
                  </small>
                  <div className="line">
                    <button
                      type="button"
                      className="quiet"
                      onClick={() => {
                        note("");
                        add(false);
                      }}
                    >
                      Cancel
                    </button>
                    <button type="submit">{busy ? "Checking…" : "Subscribe"}</button>
                  </div>
                </form>
              )}
            </div>
            <details className="google-connections" open={!!status.configured || replace}>
              <summary>Google sign-in</summary>
              {!status.configured || replace ? (
                <>
                  <p className="hint">
                    Create a Google Web application client. Register this redirect URI, then choose
                    its downloaded JSON file.
                  </p>
                  <small style={{ userSelect: "text" }}>
                    {location.origin}/auth/google/callback
                  </small>
                  <input
                    type="file"
                    accept=".json,application/json"
                    aria-label="Google Web client JSON"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      try {
                        if (file.size > 32768) throw Error();
                        const { web } = JSON.parse(await file.text());
                        await run("client", {
                          web: {
                            client_id: web.client_id,
                            client_secret: web.client_secret,
                            redirect_uris: web.redirect_uris,
                          },
                        });
                      } catch {
                        note(
                          "Select the JSON file downloaded for a Google Web application client.",
                        );
                      }
                    }}
                  />
                </>
              ) : (
                <>
                  <p className="hint">
                    Choose the corresponding Google account at sign-in. Magpie only reads calendars.
                    Private titles appear as Busy.
                  </p>
                  {(["Personal", "Work"] as const).map((slot) => {
                    const account = status[slot];
                    const selected =
                      account?.calendars.flatMap((c, i) => (c.selected ? [i] : [])) ?? [];
                    return (
                      <div key={slot} className="account">
                        <div className="line">
                          <strong>{slot}</strong>
                          <button onClick={() => run("connect", { slot })}>
                            {account ? "Reconnect" : "Connect"} {slot}
                          </button>
                        </div>
                        {account && (
                          <>
                            <small>{account.primary}</small>
                            {account.calendars.map((c, i) => (
                              <label key={i}>
                                <input
                                  type="checkbox"
                                  checked={c.selected}
                                  disabled={
                                    c.selected ? selected.length === 1 : selected.length >= 6
                                  }
                                  onChange={() =>
                                    run("select", {
                                      slot,
                                      indices: c.selected
                                        ? selected.filter((n) => n !== i)
                                        : [...selected, i],
                                    })
                                  }
                                />
                                {c.name}
                              </label>
                            ))}
                            <button
                              className="quiet"
                              onClick={() => {
                                if (
                                  confirm(
                                    "Remove " +
                                      slot +
                                      " from the mirror? You can also revoke access in your Google Account.",
                                  )
                                )
                                  void run("disconnect", { slot });
                              }}
                            >
                              Disconnect {slot}
                            </button>
                          </>
                        )}
                      </div>
                    );
                  })}
                  {!status.Personal && !status.Work && (
                    <button className="quiet" onClick={() => changeClient(true)}>
                      Replace Google client
                    </button>
                  )}
                </>
              )}
            </details>
          </>
        )}
        {status?.display && (
          <>
            <p className="hint">
              Anyone using this paired browser can select this profile and read its agenda.
            </p>
            <button className="quiet" onClick={() => run("forget", {})}>
              Forget this browser
            </button>
          </>
        )}
      </fieldset>
    </details>
  );
}
