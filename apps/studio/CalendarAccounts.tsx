import { useEffect, useState } from "react";
type Slot = "Personal" | "Work";
type Account = { primary: string; calendars: { name: string; selected: boolean }[] };
type Status = { admin: boolean; display: boolean; configured?: boolean } & Partial<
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
  if (!response.ok) throw Error("Request failed");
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
      await refresh();
    } catch {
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
                ? "This browser can show events. Pair again to manage Google accounts."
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
            {!status.configured || replace ? (
              <>
                <p className="hint">
                  Create a Google Web application client. Register this redirect URI, then choose
                  its downloaded JSON file.
                </p>
                <small style={{ userSelect: "text" }}>{location.origin}/auth/google/callback</small>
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
                      note("Select the JSON file downloaded for a Google Web application client.");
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
                                disabled={c.selected ? selected.length === 1 : selected.length >= 6}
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
