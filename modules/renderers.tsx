import { Component, type ReactNode } from "react";
import type { Tile, Variant, Renderer, Manifest, Options } from "../packages/sdk/contract";
import { manifest as clock } from "./clock/manifest";
import { manifest as weather } from "./weather/manifest";
import { manifest as gcal } from "./gcal/manifest";
import { departures, notice } from "./household/manifest";
import { Renderer as Clock } from "./clock/renderer";
import { Renderer as Weather } from "./weather/renderer";
import { Renderer as Calendar } from "./gcal/renderer";

function bind<C extends Options, D>(manifest: Manifest<C, D>, View: Renderer<D>) {
  return ({ tile, variant }: { tile: Tile; variant: Variant }) => {
    if (tile.status === "loading" || tile.status === "error")
      return (
        <span className="module-note">
          {manifest.title} {tile.status === "loading" ? "loading…" : "unavailable"}
        </span>
      );
    const data = manifest.data.safeParse(tile.data);
    if (!data.success) return <span className="module-note">{manifest.title} unavailable</span>;
    return (
      <>
        <View data={data.data} variant={variant} />
        {tile.status === "stale" && <small className="module-note">Last known data</small>}
      </>
    );
  };
}

const renderers: Record<string, ReturnType<typeof bind>> = {
  clock: bind(clock, Clock),
  weather: bind(weather, Weather),
  gcal: bind(gcal, Calendar),
  departures: bind(departures, ({ data, variant }) => (
    <>
      <h1>{data.title}</h1>
      <ol>
        {data.rows
          .slice(0, variant === "glance" ? 1 : variant === "compact" ? 2 : 3)
          .map(([time, label]) => (
            <li key={time + label}>
              <time>{time}</time>
              {label}
            </li>
          ))}
      </ol>
    </>
  )),
  notice: bind(notice, ({ data, variant }) => (
    <>
      <h1>{data.title}</h1>
      <p className="notice-body">
        {variant === "glance" && data.body.length > 50 ? data.body.slice(0, 49) + "…" : data.body}
      </p>
    </>
  )),
};

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <span className="module-note">Module unavailable</span>
    ) : (
      this.props.children
    );
  }
}
export function Module({ tile, variant }: { tile: Tile; variant: Variant }) {
  const View = renderers[tile.kind];
  if (!View) return null;
  return (
    <Boundary key={tile.id + ":" + tile.status}>
      <View tile={tile} variant={variant} />
    </Boundary>
  );
}
