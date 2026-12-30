import { useLayoutEffect, useState } from "react";
import { Check } from "lucide-react";
import { themes, type Theme } from "../../packages/sdk/contract";
import { scenes } from "../display/themes/scenes";

export type Preview = (theme: Theme | null) => void;
type Props = { current: Theme; apply: (theme: Theme) => void; onPreview: Preview };

export function ThemePicker({ current, apply, onPreview }: Props) {
  const [selection, select] = useState(current);
  // Leaving this panel or receiving another editor's revision discards the draft.
  useLayoutEffect(() => () => onPreview(null), [onPreview]);
  function choose(theme: Theme) {
    select(theme);
    onPreview(theme === current ? null : theme);
  }
  const changed = selection !== current;
  return (
    <section className="theme-editor" aria-label="Mirror theme">
      <div className="theme-controls">
        <small role="status">
          {changed
            ? "Preview only"
            : "Current theme: " + (current === "original" ? "Original" : scenes[current].name)}
        </small>
        {changed && (
          <>
            <button onClick={() => choose(current)}>Cancel</button>
            <button className="apply-theme" onClick={() => apply(selection)}>
              Apply theme
            </button>
          </>
        )}
      </div>
      <div className="theme-grid">
        {themes.map((theme) => {
          const name = theme === "original" ? "Original" : scenes[theme].name;
          return (
            <button
              key={theme}
              aria-label={name}
              aria-pressed={selection === theme}
              onClick={() => choose(theme)}
            >
              {theme === "original" ? (
                <span aria-hidden="true" className="plain-preview">
                  08:42
                </span>
              ) : (
                <img alt="" src={scenes[theme].art} />
              )}
              <span>
                {name}
                {current === theme && <Check aria-hidden="true" />}
              </span>
            </button>
          );
        })}
      </div>
      <p className="hint">
        Select a theme to preview it here. Apply to update this profile on all connected displays.
      </p>
    </section>
  );
}
