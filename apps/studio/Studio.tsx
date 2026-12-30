import { useState } from "react";
import {
  X,
  RotateCcw,
  ScanFace,
  Moon,
  Sun,
  Sunrise,
  CloudMoon,
  Radio,
  Pin,
  WifiOff,
  Wifi,
  Home,
  ArrowLeft,
  ArrowRight,
  Undo2,
  Plus,
  Maximize,
  EyeOff,
  Pencil,
  ArrowDownUp,
  Check,
} from "lucide-react";
import type { Action, Snapshot } from "../../packages/protocol";
import type { Audience, Instance, Manifest, Profile } from "../../packages/sdk/contract";
import { manifests } from "../../modules/registry";
import type { Status } from "../display/connection";
import {
  ModuleEditor,
  ViewEditor,
  label,
  requiredBy,
  Order,
  moved,
  manifestFor,
  newId,
} from "./Editors";
import "./studio.css";
import { CalendarAccounts } from "./CalendarAccounts";
import { ThemePicker, type Preview } from "./ThemePicker";

type Props = {
  onPreview: Preview;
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
const modes = [
  ["morning", "Morning", Sunrise],
  ["evening", "Evening", CloudMoon],
  ["live", "Live", Radio],
] as const;
const tabs = ["Modules", "Views", "Catalog", "Themes"] as const;
type Tab = (typeof tabs)[number];

export default function Studio({
  onPreview,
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
  return (
    <aside
      className="studio"
      aria-label="Magpie Studio"
      onKeyDown={(e) => {
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)
          e.stopPropagation();
      }}
    >
      <header>
        <div>
          <h2>Magpie Studio</h2>
          <small>{data?.period === "live" ? "Live mode" : "Simulator · Sample data"}</small>
        </div>
        <button aria-label="Close Studio" onClick={onClose}>
          <X />
        </button>
      </header>
      <div className="studio-body">
        <div className="tools">
          {!data?.residentLabels && (
            <>
              <button disabled={!data} onClick={replay}>
                <RotateCcw />
                Replay
              </button>
              <button disabled={!data} onClick={hold}>
                <ScanFace />
                {sensing && !sleeping ? "Reveal" : "Sense"}
              </button>
            </>
          )}
          <button onClick={power}>
            {sleeping ? <Sun /> : <Moon />}
            {sleeping ? "Wake" : "Sleep"}
          </button>
        </div>
        {data ? (
          <>
            <div className="choices" role="group" aria-label="Audience">
              {profiles.map((value) => (
                <button
                  key={value}
                  aria-pressed={data.audience === value}
                  onClick={() => send({ type: "audience", value })}
                >
                  {(value === "alex" || value === "sam") && data.residentLabels
                    ? data.residentLabels[value]
                    : value[0].toUpperCase() + value.slice(1)}
                </button>
              ))}
            </div>
            {!data.residentLabels && (
              <div className="choices" role="group" aria-label="Time">
                {modes.map(([value, title, Icon]) => (
                  <button
                    key={value}
                    aria-pressed={data.period === value}
                    onClick={() => send({ type: "period", value })}
                  >
                    <Icon />
                    {title}
                  </button>
                ))}
              </div>
            )}
            {data.settings ? (
              <Workspace
                key={data.audience}
                profile={data.settings}
                data={data}
                send={send}
                onPreview={onPreview}
              />
            ) : (
              <p className="hint">Public view. Choose a resident to edit personal modules.</p>
            )}
          </>
        ) : (
          <p className="hint">
            {status === "connecting"
              ? "Connecting to the mirror…"
              : "Reconnect to preview and edit your mirror."}
          </p>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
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

function summary(item: Instance) {
  const { fields } = manifestFor(item.kind);
  return fields
    .flatMap((f) => {
      const value = item.options[f.key];
      if (f.type === "boolean") return [];
      if (f.type === "select") return f.options.find((o) => o.value === value)?.label ?? "";
      if (f.type === "number") return value + " " + f.label.toLowerCase();
      return String(value || "Sample notice");
    })
    .join(" · ");
}

function Workspace({
  onPreview,
  profile,
  data,
  send,
}: {
  onPreview: Preview;
  profile: Profile;
  data: Snapshot;
  send: Props["send"];
}) {
  const [tab, setTab] = useState<Tab>(
    new URLSearchParams(location.search).get("tab") === "themes" ? "Themes" : "Modules",
  );
  const [sorting, sort] = useState(false);
  const [editor, edit] = useState<{ id?: string; revision: number } | null>(null);
  const { settingsRevision: revision, audience } = data;
  const { modules, views } = profile;
  const pins = modules.filter((m) => m.pinned).length;
  const active = modules.slice().sort((a, b) => b.priority - a.priority);
  const focused = modules.find((m) => m.id === data.focus);
  function change(next: Tab) {
    setTab(next);
    sort(false);
    edit(null);
  }
  function save(value: Profile) {
    if (audience === "alex" || audience === "sam")
      send({ type: "configure", resident: audience, revision, value });
    edit(null);
  }
  function update(item: Instance) {
    save({ ...profile, modules: modules.map((m) => (m.id === item.id ? item : m)) });
  }
  function add(manifest: Manifest) {
    const item = {
      id: newId("module"),
      kind: manifest.kind,
      enabled: true,
      pinned: false,
      priority: 0,
      options: manifest.defaults,
    };
    save({ ...profile, modules: [...modules, item] });
    change("Modules");
  }
  const current = editor?.revision === revision ? editor : null;
  const props = { profile, save, cancel: () => edit(null) };
  return (
    <>
      <nav aria-label="Mirror navigation">
        <button
          aria-label="Home"
          title="Home · Restore dismissed modules"
          aria-pressed={!data.selected && !data.focus}
          onClick={() => send({ type: "view.home" })}
        >
          <Home />
        </button>
        <button
          aria-label="Previous view"
          title="Previous view"
          disabled={!views.length}
          onClick={() => send({ type: "view.previous" })}
        >
          <ArrowLeft />
        </button>
        <select
          aria-label="Current view"
          value={data.selected ?? ""}
          onChange={(e) =>
            send(
              e.target.value
                ? { type: "view.select", value: e.target.value }
                : { type: "view.home" },
            )
          }
        >
          <option value="">Home</option>
          {views.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
        <button
          aria-label="Next view"
          title="Next view"
          disabled={!views.length}
          onClick={() => send({ type: "view.next" })}
        >
          <ArrowRight />
        </button>
      </nav>
      {focused && (
        <div className="line">
          <small>Focused · {label(profile, focused)}</small>
          <button onClick={() => send({ type: "navigation.back" })}>
            <Undo2 />
            Back
          </button>
        </div>
      )}
      {data.dismissed.length > 0 && (
        <p className="hint">
          Dismissed for this visit: {data.dismissed.length}. Return Home to restore.
        </p>
      )}
      {data.period === "live" &&
        data.tiles.some((t) => t.kind === "gcal" && t.status === "error") && (
          <p className="hint">
            Calendar unavailable. Check your subscriptions or Google connection.
          </p>
        )}
      {data.calendarSetup && <CalendarAccounts />}
      <div className="tabs" role="group" aria-label="Customize">
        {tabs.map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => change(t)}>
            {t}
          </button>
        ))}
      </div>
      {current ? (
        tab === "Modules" ? (
          <ModuleEditor {...props} item={modules.find((m) => m.id === current.id)!} />
        ) : (
          <ViewEditor {...props} item={views.find((v) => v.id === current.id)} />
        )
      ) : tab === "Themes" ? (
        <ThemePicker
          key={revision}
          current={profile.theme ?? "original"}
          onPreview={onPreview}
          apply={(theme) => save({ ...profile, theme })}
        />
      ) : tab === "Catalog" ? (
        <>
          <p className="hint">
            {modules.length >= 12
              ? "Module limit reached. Remove one before adding another."
              : "Add another copy to use different settings."}
          </p>
          {manifests.map((m) => (
            <div className="line catalog-row" key={m.kind}>
              <div>
                {m.title}
                <small>{m.description}</small>
              </div>
              <button
                aria-label={"Add " + m.title}
                disabled={modules.length >= 12}
                onClick={() => add(m)}
              >
                <Plus />
                Add
              </button>
            </div>
          ))}
        </>
      ) : tab === "Views" ? (
        <>
          <div className="section-tools">
            <small>{views.length} of 6 views</small>
            <button disabled={views.length >= 6} onClick={() => edit({ revision })}>
              <Plus />
              New view
            </button>
          </div>
          {views.map((v) => (
            <div className="line" key={v.id}>
              <button
                className="name"
                aria-label={v.name}
                aria-pressed={data.selected === v.id}
                onClick={() => send({ type: "view.select", value: v.id })}
              >
                <span>{v.name}</span>
                <small>
                  {v.modules
                    .map((id) =>
                      label(
                        profile,
                        modules.find((m) => m.id === id)!,
                      ),
                    )
                    .join(" · ")}
                </small>
              </button>
              <button
                aria-label={"Edit " + v.name}
                title={"Edit " + v.name}
                onClick={() => edit({ id: v.id, revision })}
              >
                <Pencil />
              </button>
            </div>
          ))}
          <p className="hint">
            Choose a view to keep it on the mirror. Home returns to automatic selection.
          </p>
        </>
      ) : (
        <>
          <div className="section-tools">
            <small>
              {modules.length} of 12 modules · {pins} of 3 pinned
            </small>
            <button aria-pressed={sorting} onClick={() => sort(!sorting)}>
              {sorting ? (
                <>
                  <Check />
                  Done
                </>
              ) : (
                <>
                  <ArrowDownUp />
                  Reorder
                </>
              )}
            </button>
          </div>
          {active.map((item, index) => {
            const name = label(profile, item);
            const blocked = item.enabled && requiredBy(profile, item);
            const dismissed = data.dismissed.includes(item.id);
            const canPin = item.enabled && (item.pinned || pins < 3);
            const waiting =
              !item.pinned &&
              data.focus !== item.id &&
              data.candidates.some((c) => c.id === item.id && c.score <= 0);
            const detail = dismissed
              ? "Dismissed for this visit"
              : !item.enabled
                ? "Off"
                : (waiting ? "Standby · " : "") + summary(item);
            return (
              <div className="line" key={item.id}>
                {!sorting && (
                  <button
                    role="switch"
                    aria-checked={item.enabled}
                    aria-label={"Enable " + name}
                    disabled={!!blocked}
                    title={blocked || "Enable " + name}
                    onClick={() => update({ ...item, enabled: !item.enabled, pinned: false })}
                  >
                    <span />
                  </button>
                )}
                <button
                  className="name"
                  aria-label={"Edit " + name}
                  title={"Edit " + name}
                  onClick={() => edit({ id: item.id, revision })}
                >
                  <span>{name}</span>
                  <small>{detail}</small>
                </button>
                {sorting ? (
                  <Order
                    name={name}
                    index={index}
                    count={active.length}
                    move={(offset) =>
                      save({
                        ...profile,
                        modules: moved(active, index, offset).map((m, i) => ({
                          ...m,
                          priority: 100 - i * 8,
                        })),
                      })
                    }
                  />
                ) : (
                  <>
                    <button
                      aria-label={"Pin " + name}
                      title={
                        canPin
                          ? "Pin " + name + " on Home"
                          : "Enable the module and keep up to three pins"
                      }
                      disabled={!canPin}
                      aria-pressed={item.pinned}
                      onClick={() => update({ ...item, pinned: !item.pinned })}
                    >
                      <Pin />
                    </button>
                    <button
                      aria-label={"Focus " + name}
                      title={"Focus " + name}
                      disabled={!item.enabled}
                      aria-pressed={data.focus === item.id}
                      onClick={() => send({ type: "module.focus", value: item.id })}
                    >
                      <Maximize />
                    </button>
                    <button
                      aria-label={"Dismiss " + name}
                      title={"Dismiss " + name + " for this visit"}
                      disabled={!item.enabled || dismissed}
                      onClick={() => send({ type: "module.dismiss", value: item.id })}
                    >
                      <EyeOff />
                    </button>
                  </>
                )}
              </div>
            );
          })}
          <p className="hint">
            {sorting
              ? "Higher modules have more priority on Home. Named views keep their own order."
              : "Select a module name to edit. Pins reserve space on Home only. Focus and dismiss last for this visit."}
          </p>
        </>
      )}
    </>
  );
}
