import { useState } from "react";
import { ArrowUp, ArrowDown, Trash2 } from "lucide-react";
import { manifests } from "../../modules/registry";
import type { Instance, Profile, View, Manifest } from "../../packages/sdk/contract";

// randomUUID requires HTTPS; LAN mirrors can also run over plain HTTP.
export function newId(prefix: "module" | "view") {
  return (
    prefix +
    "-" +
    Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(36)).join("-")
  );
}

export function manifestFor(kind: string): Manifest {
  return manifests.find((m) => m.kind === kind)!;
}

export function label(profile: Profile, item: Instance) {
  const title = manifestFor(item.kind).title;
  const peers = profile.modules.filter((m) => m.kind === item.kind);
  const index = peers.findIndex((m) => m.id === item.id);
  return index > 0 ? title + " " + (index + 1) : title;
}

export function moved<T>(items: T[], i: number, offset: number) {
  const next = items.slice();
  const [item] = next.splice(i, 1);
  next.splice(i + offset, 0, item);
  return next;
}

export function Order({
  name,
  index,
  count,
  move,
}: {
  name: string;
  index: number;
  count: number;
  move: (offset: number) => void;
}) {
  return (
    <div className="order">
      <button
        type="button"
        disabled={!index}
        title={"Move " + name + " up"}
        aria-label={"Move " + name + " up"}
        onClick={() => move(-1)}
      >
        <ArrowUp />
      </button>
      <button
        type="button"
        disabled={index === count - 1}
        title={"Move " + name + " down"}
        aria-label={"Move " + name + " down"}
        onClick={() => move(1)}
      >
        <ArrowDown />
      </button>
    </div>
  );
}
export function requiredBy(profile: Profile, item: Instance) {
  const remaining = profile.modules.filter((m) => m.enabled && m.id !== item.id);
  if (!remaining.length) return "Keep at least one module enabled.";
  const view = profile.views.find(
    (v) => v.modules.includes(item.id) && !remaining.some((m) => v.modules.includes(m.id)),
  );
  return view ? "Enable another module in “" + view.name + "” first." : "";
}
type EditorProps = { profile: Profile; save: (next: Profile) => void; cancel: () => void };

function Actions({
  submit,
  remove,
  prompt,
  blocked,
  cancel,
}: {
  submit: string;
  remove?: () => void;
  prompt?: string;
  blocked?: string;
  cancel: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  if (confirming && remove)
    return (
      <>
        <p role="alert">{prompt}</p>
        <div className="actions">
          <button type="button" onClick={() => setConfirming(false)}>
            Cancel
          </button>
          <button className="danger" type="button" onClick={remove}>
            {submit === "Save view" ? "Confirm delete" : "Confirm removal"}
          </button>
        </div>
      </>
    );
  return (
    <>
      <div className="actions">
        <button type="button" onClick={cancel}>
          Cancel
        </button>
        <button className="primary" type="submit">
          {submit}
        </button>
      </div>
      {remove && (
        <button
          type="button"
          className="danger"
          disabled={!!blocked}
          onClick={() => setConfirming(true)}
        >
          <Trash2 />
          {submit === "Save view" ? "Delete view" : "Remove module"}
        </button>
      )}
      {blocked && <p className="hint">{blocked}</p>}
    </>
  );
}

export function ModuleEditor({ profile, item, save, cancel }: EditorProps & { item: Instance }) {
  const manifest = manifestFor(item.kind);
  const [options, setOptions] = useState(item.options);
  const [error, report] = useState("");
  const name = label(profile, item);
  const affected = profile.views.filter((v) => v.modules.includes(item.id));
  function remove() {
    save({
      ...profile,
      modules: profile.modules.filter((m) => m.id !== item.id),
      views: profile.views.map((v) => ({
        ...v,
        modules: v.modules.filter((id) => id !== item.id),
      })),
    });
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const result = manifest.config.safeParse(options);
        if (!result.success) {
          report(
            result.error.issues
              .map((issue) =>
                [manifest.fields.find((f) => f.key === issue.path[0])?.label, issue.message]
                  .filter(Boolean)
                  .join(": "),
              )
              .join(" · "),
          );
          return;
        }
        save({
          ...profile,
          modules: profile.modules.map((m) =>
            m.id === item.id ? { ...m, options: result.data } : m,
          ),
        });
      }}
    >
      <h3>{name}</h3>
      <p className="hint">{manifest.description}</p>
      {manifest.fields.map((field) => {
        const value = options[field.key];
        const update = (v: string | boolean | number) => {
          report("");
          setOptions({ ...options, [field.key]: v });
        };
        return (
          <div className="entry" key={field.key}>
            <label>
              {field.label}
              {field.type === "select" ? (
                <select
                  value={field.options.findIndex((o) => o.value === value)}
                  onChange={(e) => update(field.options[Number(e.target.value)].value)}
                >
                  {field.options.map((opt, i) => (
                    <option key={i} value={i}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              ) : field.type === "boolean" ? (
                <input
                  type="checkbox"
                  checked={!!value}
                  onChange={(e) => update(e.target.checked)}
                />
              ) : field.type === "number" ? (
                <input
                  type="number"
                  required
                  value={String(value)}
                  min={field.min}
                  max={field.max}
                  step={field.step ?? 1}
                  onChange={(e) => update(e.target.value === "" ? "" : e.target.valueAsNumber)}
                />
              ) : (
                <input
                  type="text"
                  placeholder={field.placeholder}
                  value={String(value ?? "")}
                  onChange={(e) => update(e.target.value)}
                />
              )}
            </label>
            {field.help && <small>{field.help}</small>}
          </div>
        );
      })}
      {error && <p role="alert">{error}</p>}
      <Actions
        submit="Save changes"
        remove={remove}
        prompt={
          "Remove " +
          name +
          " from your modules" +
          (affected.length ? " and these views: " + affected.map((v) => v.name).join(", ") : "") +
          "?"
        }
        blocked={requiredBy(profile, item)}
        cancel={cancel}
      />
    </form>
  );
}

export function ViewEditor({ profile, item, save, cancel }: EditorProps & { item?: View }) {
  const [name, rename] = useState(item?.name ?? "");
  const [ids, setIds] = useState(item?.modules ?? []);
  const [error, report] = useState("");
  const rows = [...ids, ...profile.modules.map((m) => m.id).filter((id) => !ids.includes(id))];
  function remove() {
    if (!item) return;
    save({ ...profile, views: profile.views.filter((v) => v.id !== item.id) });
  }
  return (
    <form
      onChange={() => report("")}
      onSubmit={(e) => {
        e.preventDefault();
        const title = name.trim();
        if (!title) return report("Enter a view name.");
        if (
          profile.views.some(
            (v) => v.id !== item?.id && v.name.toLowerCase() === title.toLowerCase(),
          )
        )
          return report("Choose a different view name.");
        if (!profile.modules.some((m) => m.enabled && ids.includes(m.id)))
          return report("Select at least one enabled module.");
        const next = { name: title, id: item?.id ?? newId("view"), modules: ids };
        save({
          ...profile,
          views: item
            ? profile.views.map((v) => (v.id === item.id ? next : v))
            : [...profile.views, next],
        });
      }}
    >
      <h3>{item ? "Edit view" : "New view"}</h3>
      <div className="entry">
        <label>
          View name
          <input
            type="text"
            required
            maxLength={40}
            placeholder="Weekend"
            value={name}
            onChange={(e) => rename(e.target.value)}
          />
        </label>
      </div>
      <p className="hint">Select modules, then use the arrows to set their order.</p>
      {rows.map((id, index) => {
        const m = profile.modules.find((m) => m.id === id)!;
        const title = label(profile, m);
        return (
          <div key={id} className="line">
            <label className="row-label">
              <input
                type="checkbox"
                aria-label={"Include " + title}
                checked={ids.includes(id)}
                onChange={(e) =>
                  setIds(e.target.checked ? [...ids, id] : ids.filter((i) => i !== id))
                }
              />
              {title}
              {!m.enabled && <small>Off</small>}
            </label>
            {ids.includes(id) && (
              <Order
                name={title}
                index={index}
                count={ids.length}
                move={(offset) => setIds(moved(ids, index, offset))}
              />
            )}
          </div>
        );
      })}
      {error && <p role="alert">{error}</p>}
      <Actions
        submit="Save view"
        remove={item ? remove : undefined}
        prompt={"Delete the view “" + item?.name + "”? Your modules will stay."}
        cancel={cancel}
      />
    </form>
  );
}
