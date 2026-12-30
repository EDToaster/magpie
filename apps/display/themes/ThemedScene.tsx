import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Module } from "../../../modules/renderers";
import type { Candidate, Placement, Tile } from "../../../packages/sdk/contract";
import { scenes, type ScenicTheme, type Slot } from "./scenes";
import "./themes.css";

// The artwork moves a few pixels, but type stays still. Measure intrinsic content
// on size changes (fonts, forecasts, seconds, stale labels), never per animation frame.
function Inset({ slot, children }: { slot: Slot; children: ReactNode }) {
  const area = useRef<HTMLDivElement>(null);
  const [x, y, w, h, font, tilt = 0] = slot;
  useLayoutEffect(() => {
    const box = area.current!;
    const content = box.firstElementChild as HTMLElement;
    function fit() {
      const scale = Math.min(
        1,
        box.clientWidth / Math.max(1, content.offsetWidth),
        box.clientHeight / Math.max(1, content.offsetHeight),
      );
      content.style.transform = "scale(" + scale + ")";
    }
    const observer = new ResizeObserver(fit);
    observer.observe(content);
    observer.observe(box);
    fit();
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={area}
      className="inset"
      style={{
        left: x / 12 + "%",
        top: y / 6.75 + "%",
        width: w / 12 + "%",
        height: h / 6.75 + "%",
        fontSize: font / 12 + "cqw",
        transform: "translate(-50%, -50%) rotate(" + tilt + "deg)",
      }}
    >
      <div className="readings">{children}</div>
    </div>
  );
}

type Props = {
  theme: ScenicTheme;
  placements: Placement[];
  candidates: Candidate[];
  models: Map<string, Tile>;
};
export function ThemedScene({ theme, placements, candidates, models }: Props) {
  const scene = scenes[theme];
  if (!placements.length) return null;
  const ordered = [...placements].sort((a, b) => a.column - b.column || a.row - b.row);
  const count = ordered.length;
  const grouping = count === 1 ? "solo" : count === 2 ? "duo" : "trio";
  const slots = grouping === "solo" ? [scene.solo] : scene[grouping];
  // In a four-module view, the larger main slot holds two readings.
  const groups =
    count === 4 ? [ordered.slice(0, 2), [ordered[2]], [ordered[3]]] : ordered.map((p) => [p]);
  const fragment =
    theme === "river-stones" || (theme === "soundings" && count === 1) ? "#" + grouping : "";
  return (
    <div className="scene">
      <img className="scenery" alt="" draggable={false} src={scene.art + fragment} />
      {groups.map((group, i) => (
        <Inset key={group.map((p) => p.id).join(":")} slot={slots[i]}>
          {group.map(({ id, variant }) => {
            const { role, variants } = candidates.find((c) => c.id === id)!;
            const compact =
              role === "feature" &&
              slots[i][3] < 160 &&
              count > 1 &&
              variant === "standard" &&
              variants.includes("compact");
            const size = compact ? "compact" : variant;
            return (
              <section
                key={id}
                className={role === "anchor" ? "clock" : role}
                data-module={id}
                data-variant={size}
                aria-live={role === "feature" ? "polite" : undefined}
              >
                <Module tile={models.get(id)!} variant={size} />
              </section>
            );
          })}
        </Inset>
      ))}
    </div>
  );
}
