import { CloudSun, CloudRain } from "lucide-react";
import type { Tile } from "../packages/sdk";

type Renderers = { [K in Tile["kind"]]: (data: Extract<Tile, { kind: K }>) => React.ReactNode };
function timeline(data: Extract<Tile, { kind: "agenda" | "departures" }>) {
  return (
    <>
      <h1>{data.title}</h1>
      <ol>
        {data.rows.map(([time, label]) => (
          <li key={time + label}>
            <time>{time}</time>
            {label}
          </li>
        ))}
      </ol>
    </>
  );
}

const renderers: Renderers = {
  clock: ({ date, time, suffix }) => (
    <>
      <div className="date">{date}</div>
      <div className="time">
        {time}
        {suffix && <small>{suffix}</small>}
      </div>
    </>
  ),
  weather: ({ rain, degrees, conditions }) => (
    <div className="weather">
      {rain ? <CloudRain /> : <CloudSun />}
      {degrees}
      <span>{conditions}</span>
    </div>
  ),
  notice: ({ title, body }) => (
    <>
      <h1>{title}</h1>
      <p>{body}</p>
    </>
  ),
  agenda: timeline,
  departures: timeline,
};

export function Module<K extends Tile["kind"]>({ data }: { data: Extract<Tile, { kind: K }> }) {
  const kind: K = data.kind;
  return renderers[kind](data);
}
