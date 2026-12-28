import type { Renderer as Component } from "../../packages/sdk/contract";
import type { Agenda } from "./manifest";

const capacity = { glance: 1, compact: 2, standard: 4, expanded: 6, focus: 6 };
export const Renderer: Component<Agenda> = ({ data, variant }) => (
  <>
    <h1>
      {data.title}
      {data.partial ? " · Partial" : ""}
    </h1>
    {data.rows.length ? (
      <ol>
        {data.rows.slice(0, capacity[variant]).map(({ when, dateTime, label, source }, index) => (
          <li key={index}>
            <time dateTime={dateTime} style={{ marginRight: "0.5em" }}>
              {when}
            </time>
            <span
              dir="auto"
              style={
                variant === "focus"
                  ? { whiteSpace: "normal", overflowWrap: "anywhere" }
                  : { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }
              }
            >
              {source && <small style={{ opacity: 0.7 }}>{source} · </small>}
              {label}
            </span>
          </li>
        ))}
      </ol>
    ) : (
      <p>
        {data.state === "preview"
          ? "Events hidden in preview"
          : data.state === "disconnected"
            ? "Calendar not connected"
            : "No upcoming events"}
      </p>
    )}
  </>
);
