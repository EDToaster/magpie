import { useEffect, useRef, useState, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { WifiOff } from "lucide-react";
import type { Action, Snapshot } from "../../packages/protocol";
import { Module } from "../../modules/renderers";
import { connect, type Status } from "./connection";
import { createLight, still } from "./light";
import "./style.css";

const Studio = lazy(() => import("../studio/Studio"));
const endpoint = (import.meta.env.VITE_API_BASE || ".") + "/session";
const profiles = ["alex", "sam", "guest", "shared"] as const;

function App() {
  const [data, setData] = useState<Snapshot | null>(null);
  const [status, setStatus] = useState<Status>("connecting");
  const [studio, setStudio] = useState(location.hash === "#studio");
  const [sleeping, sleep] = useState(false);
  const [sensing, setSensing] = useState(true);
  const [disconnected, disconnect] = useState(false);
  const [error, setError] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const light = useRef<ReturnType<typeof createLight> | null>(null);
  const link = useRef<ReturnType<typeof connect> | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const target = useRef<Snapshot["audience"] | null>(null);
  const connectedBefore = useRef(false);
  const phase = sleeping
    ? "rest"
    : status === "offline"
      ? "offline"
      : sensing || !data
        ? "sense"
        : "day";
  const online = status === "online" && !!data;

  function sense(ms?: number) {
    clearTimeout(timer.current);
    setSensing(true);
    if (ms) timer.current = window.setTimeout(() => setSensing(false), still.matches ? 220 : ms);
  }
  function send(action: Action) {
    setError("");
    if (!online) return;
    if (action.type === "audience") {
      target.current = action.value;
      sleep(false);
      sense(900);
    }
    link.current?.send(action);
  }
  function power() {
    clearTimeout(timer.current);
    if (sleeping) {
      sleep(false);
      if (online) sense(1150);
    } else {
      setSensing(false);
      sleep(true);
      send({ type: "leave" });
    }
  }
  function replay() {
    if (!online) return;
    send({ type: "leave" });
    sleep(false);
    sense(1400);
  }
  function hold() {
    if (!online) return;
    sleep(false);
    if (!sensing) sense();
    else {
      clearTimeout(timer.current);
      setSensing(false);
    }
  }
  useEffect(() => {
    light.current = createLight(canvas.current!);
    sense(1350);
    return () => {
      clearTimeout(timer.current);
      light.current?.destroy();
    };
  }, []);
  useEffect(() => {
    const receive = (next: Snapshot | null, state: Status) => {
      if (!next) {
        clearTimeout(timer.current);
        setSensing(false);
        target.current = null;
        setError("");
      } else {
        connectedBefore.current = true;
        if (target.current === next.audience) target.current = null;
      }
      setData(next);
      setStatus(state);
    };
    if (disconnected) {
      receive(null, "offline");
      return;
    }
    link.current = connect(receive, setError, endpoint, connectedBefore.current);
    return () => link.current?.close();
  }, [disconnected]);
  useEffect(
    () => light.current?.set(phase, data?.audience === "sam" ? 1 : 0),
    [phase, data?.audience],
  );
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.code === "Escape") {
        setStudio(false);
        return;
      }
      if (event.target instanceof HTMLButtonElement && ["Enter", "Space"].includes(event.code))
        return;
      const map: Record<string, () => void> = {
        KeyR: replay,
        KeyS: hold,
        Space: power,
        KeyC: () => setStudio(!studio),
        KeyP: () => send({ type: "audience", value: data?.audience === "alex" ? "sam" : "alex" }),
        ArrowRight: () => send({ type: "view.next" }),
        ArrowLeft: () => send({ type: "view.previous" }),
        Home: () => send({ type: "view.home" }),
      };
      if (
        (event.code.startsWith("Arrow") || event.code === "Home") &&
        (!data?.settings || sleeping || sensing)
      )
        return;
      if (map[event.code]) {
        event.preventDefault();
        map[event.code]();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  // Never expose the previous audience if a profile response is delayed.
  const ready = data && !target.current && status === "online";
  const visible = ready && phase === "day";
  const detail = data?.tiles.find((t) => t.kind !== "clock" && t.kind !== "weather");
  const main = data?.tiles.filter((t) => t.kind === "clock" || t.kind === "weather");
  return (
    <div className={studio ? "app editing" : "app"}>
      <main
        className="glass"
        aria-label="Mirror simulation"
        data-mode={phase}
        data-audience={data?.audience}
      >
        <div className="light">
          <canvas ref={canvas} aria-hidden="true" />
        </div>
        {ready && (
          <div className="composition" aria-hidden={!visible}>
            <section className="clock" key={data.period + data.audience}>
              {main?.map((tile) => (
                <Module key={tile.kind} data={tile} />
              ))}
            </section>
            {detail && (
              <section
                className="feature"
                key={data.audience + data.period + detail.kind}
                aria-live="polite"
              >
                <Module data={detail} />
              </section>
            )}
          </div>
        )}
        {phase === "offline" && (
          <section className="outage" role="alert">
            <WifiOff />
            <h1>Server unavailable</h1>
            <p>{disconnected ? "Reconnect in Studio" : "Trying to reconnect…"}</p>
          </section>
        )}
        <button
          className="glass-target"
          aria-expanded={studio}
          aria-label={sleeping ? "Wake mirror" : studio ? "Hide Studio" : "Open Studio"}
          onClick={() => (sleeping ? power() : setStudio(!studio))}
        />
      </main>
      {studio && (
        <Suspense fallback={null}>
          <Studio
            {...{
              profiles,
              data,
              status,
              send,
              sleeping,
              power,
              sensing,
              hold,
              replay,
              error,
              disconnected,
            }}
            onDisconnect={() => disconnect(!disconnected)}
            onClose={() => setStudio(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
