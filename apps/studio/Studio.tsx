import {
  X,
  RotateCcw,
  ScanFace,
  Moon,
  Sun,
  CloudMoon,
  Sunrise,
  Pin,
  Check,
  WifiOff,
  Wifi,
  Home,
  ArrowLeft,
  ArrowRight,
} from "lucide-react";
import type { Action, Snapshot } from "../../packages/protocol";
import {
  catalog,
  fields,
  feature,
  type Preferences,
  type Audience,
  type Feature,
} from "../../packages/sdk";
import type { Status } from "../display/connection";
import "./studio.css";

type Props = {
  profiles: readonly Audience[];
  data: Snapshot | null;
  status: Status;
  send: (a: Action) => void;
  onClose: () => void;
  onDisconnect: () => void;
  sleeping: boolean;
  power: () => void;
  sensing: boolean;
  hold: () => void;
  replay: () => void;
  error: string;
  disconnected: boolean;
};
export default function Studio({
  profiles,
  data,
  status,
  send,
  onClose,
  onDisconnect,
  sleeping,
  power,
  sensing,
  hold,
  replay,
  error,
  disconnected,
}: Props) {
  const prefs = data?.settings;
  function edit(change: Partial<Preferences>) {
    if (!data || !prefs || data.audience === "guest" || data.audience === "shared") return;
    send({
      type: "configure",
      resident: data.audience,
      revision: data.settingsRevision,
      value: { ...prefs, ...change },
    });
  }
  function toggle(kind: Feature) {
    if (!prefs) return;
    const enabled = prefs.enabled.includes(kind)
      ? prefs.enabled.filter((k) => k !== kind)
      : [...prefs.enabled, kind];
    edit({ enabled, pin: prefs.pin && enabled.includes(prefs.pin) ? prefs.pin : null });
  }
  return (
    <aside aria-label="Magpie Studio">
      <header>
        <div>
          <h2>Magpie Studio</h2>
          <div className="sub">Simulator · Sample data</div>
        </div>
        <button aria-label="Close Studio" onClick={onClose}>
          <X />
        </button>
      </header>
      <div className="content">
        <div className="control-row">
          <button disabled={!data} onClick={replay}>
            <RotateCcw />
            Replay
          </button>
          <button disabled={!data} aria-pressed={sensing && !sleeping} onClick={hold}>
            <ScanFace />
            {sensing && !sleeping ? "Reveal" : "Sense"}
          </button>
          <button onClick={power}>
            {sleeping ? <Sun /> : <Moon />}
            {sleeping ? "Wake" : "Sleep"}
          </button>
        </div>
        {data && (
          <>
            <h3>Audience</h3>
            <div className="choices audience">
              {profiles.map((value) => (
                <button
                  key={value}
                  aria-pressed={value === data.audience}
                  onClick={() => send({ type: "audience", value })}
                >
                  {value[0].toUpperCase() + value.slice(1)}
                </button>
              ))}
            </div>
            <div className="choices">
              <button
                aria-pressed={data.period === "morning"}
                onClick={() => send({ type: "period", value: "morning" })}
              >
                <Sunrise />
                Morning
              </button>
              <button
                aria-pressed={data.period === "evening"}
                onClick={() => send({ type: "period", value: "evening" })}
              >
                <CloudMoon />
                Evening
              </button>
            </div>
            {prefs ? (
              <>
                <div className="section-title">
                  <h3>Views</h3>
                  <span>{data.override ? "Manual" : prefs.pin ? "Pinned" : "Adaptive"}</span>
                </div>
                <div className="view-nav">
                  <button
                    aria-label="Previous view"
                    disabled={prefs.enabled.length < 2}
                    onClick={() => send({ type: "view.previous" })}
                  >
                    <ArrowLeft />
                  </button>
                  <button aria-pressed={!data.override} onClick={() => send({ type: "view.home" })}>
                    <Home /> Home
                  </button>
                  <button
                    aria-label="Next view"
                    disabled={prefs.enabled.length < 2}
                    onClick={() => send({ type: "view.next" })}
                  >
                    <ArrowRight />
                  </button>
                </div>
                {feature.options.map((kind) => {
                  const enabled = prefs.enabled.includes(kind),
                    title = catalog[kind].title;
                  return (
                    <div className="option" key={kind}>
                      <button
                        role="switch"
                        aria-label={title}
                        aria-checked={enabled}
                        disabled={enabled && prefs.enabled.length === 1}
                        onClick={() => toggle(kind)}
                      >
                        {enabled && <Check />}
                      </button>
                      <button
                        className="select-view"
                        disabled={!enabled}
                        onClick={() => send({ type: "view.select", value: kind })}
                      >
                        {title}
                        {kind === data.selected && <span>Showing</span>}
                      </button>
                      <button
                        className="pin"
                        aria-label={"Pin " + title}
                        title={"Pin " + title + " on Home"}
                        disabled={!enabled}
                        aria-pressed={prefs.pin === kind}
                        onClick={() => edit({ pin: prefs.pin === kind ? null : kind })}
                      >
                        <Pin />
                      </button>
                    </div>
                  );
                })}
                <p className="hint">
                  Pin a view to keep it on Home. Select its name to open it just for this visit.
                </p>
                <h3>Display preferences</h3>
                {fields.map((field) => (
                  <div className="field" key={field.key}>
                    <span>{field.label}</span>
                    <div className="choices">
                      {field.options.map(([value, label]) => (
                        <button
                          key={value}
                          aria-pressed={prefs[field.key] === value}
                          onClick={() => edit({ [field.key]: value })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
                <p className="hint">
                  Changes save automatically for {data.audience === "alex" ? "Alex" : "Sam"}.
                </p>
              </>
            ) : (
              <p className="hint">Public view. Choose Alex or Sam to edit personal modules.</p>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
      <footer>
        <span className={status}>
          {status === "online"
            ? "Server connected"
            : status === "connecting"
              ? "Connecting"
              : "Server unavailable"}
        </span>
        <button onClick={onDisconnect}>
          {disconnected ? <Wifi /> : <WifiOff />}
          {disconnected ? "Reconnect" : "Disconnect"}
        </button>
      </footer>
    </aside>
  );
}
