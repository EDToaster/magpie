import { useLayoutEffect, useRef, useState } from "react";
import { Module } from "../../modules/renderers";
import { layout } from "../../packages/layout/engine";
import type { Candidate, Tile } from "../../packages/sdk/contract";
import "./composition.css";

type Props = {
  candidates: Candidate[];
  tiles: Tile[];
  focus: string | null;
  visible: boolean;
  manual: boolean;
};

export function Composition({ candidates, tiles, focus, visible, manual }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const glass = root.current!.parentElement!;
    const measure = () => setSize({ width: glass.clientWidth, height: glass.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(glass);
    return () => observer.disconnect();
  }, []);

  const models = new Map(tiles.map((tile) => [tile.id, tile]));
  const available = candidates.filter((c) => models.get(c.id)?.kind === c.kind);
  const placements = layout(available, size, focus, manual);
  const columns = [...new Set(placements.map((p) => p.column))].sort();
  const features = placements.filter(
    (p) => available.find((c) => c.id === p.id)?.role === "feature",
  );
  return (
    <div
      ref={root}
      className="composition adaptive"
      aria-hidden={!visible}
      inert={!visible}
      data-columns={columns.length}
      data-count={placements.length}
      data-dense={features.length > 1}
    >
      {columns.map((column) => (
        <div className="reading-stack" key={column}>
          {placements
            .filter((p) => p.column === column)
            .sort((a, b) => a.row - b.row)
            .map(({ id, variant }) => {
              const { role } = available.find((c) => c.id === id)!;
              return (
                <section
                  key={id}
                  className={role === "anchor" ? "clock" : role}
                  data-module={id}
                  data-variant={variant}
                  aria-live={role === "feature" ? "polite" : undefined}
                >
                  <Module tile={models.get(id)!} variant={variant} />
                </section>
              );
            })}
        </div>
      ))}
    </div>
  );
}
