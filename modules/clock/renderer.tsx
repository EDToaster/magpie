import { useEffect, useMemo, useState } from "react";
import type { Renderer as ModuleRenderer } from "../../packages/sdk/contract";
import type { ClockData } from "./manifest";
import "./style.css";

export function startClock(interval: number, update: (now: number) => void) {
  let timer: ReturnType<typeof setTimeout>;
  function tick() {
    const now = Date.now();
    update(now);
    timer = setTimeout(tick, interval - (now % interval));
  }
  tick();
  return () => clearTimeout(timer);
}

export const Renderer: ModuleRenderer<ClockData> = ({ data, variant }) => {
  const { live, timestamp, showSeconds, showDate, hourCycle } = data;
  const [now, setNow] = useState(timestamp);
  useEffect(() => {
    if (live) return startClock(showSeconds ? 1000 : 60000, setNow);
  }, [live, showSeconds]);
  const timeZone = live ? data.timeZone : "UTC";
  const compact = variant === "compact" || variant === "glance";
  const time = useMemo(
    () =>
      new Intl.DateTimeFormat("en-US", {
        timeZone,
        hourCycle: hourCycle === 12 ? "h12" : "h23",
        hour: hourCycle === 12 ? "numeric" : "2-digit",
        minute: "2-digit",
        second: showSeconds ? "2-digit" : undefined,
      }),
    [timeZone, hourCycle, showSeconds],
  );
  const date = useMemo(
    () =>
      new Intl.DateTimeFormat("en-US", {
        timeZone,
        weekday: compact ? "short" : "long",
        month: compact ? "short" : "long",
        day: "numeric",
      }),
    [timeZone, compact],
  );
  const instant = live ? now : timestamp;
  const parts = time.formatToParts(instant);
  const digits = parts
    .filter((part) => part.type !== "dayPeriod")
    .map((part) => part.value)
    .join("")
    .trim();
  const suffix = parts.find((part) => part.type === "dayPeriod")?.value;
  return (
    <div className="clock-face" data-size={variant} data-seconds={showSeconds}>
      {data.showZone && (
        <div className="clock-zone">{data.timeZone.split("/").pop()!.replaceAll("_", " ")}</div>
      )}
      {showDate && <div className="date">{date.format(instant)}</div>}
      <div className="time">
        {digits}
        {suffix && <small>{suffix}</small>}
      </div>
    </div>
  );
};
