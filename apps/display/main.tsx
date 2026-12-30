import { useEffect, useRef, useState, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { WifiOff } from "lucide-react";
import type { Action, Snapshot } from "../../packages/protocol";
import type { Theme } from "../../packages/sdk/contract";
import { Composition } from "./Composition";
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
  const [preview, setPreview] = useState<Theme | null>(null);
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
  const wakeAudience = useRef<Snapshot["audience"]>("guest");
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
    if (action.type === "audience" || action.type === "leave") setPreview(null);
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
      if (online) {
        send({ type: "audience", value: wakeAudience.current });
        sense(1150);
      }
    } else {
      wakeAudience.current = data?.audience ?? "guest";
      setSensing(false);
      sleep(true);
      send({ type: "leave" });
    }
  }
  function replay() {
    if (!online) return;
    send({ type: "audience", value: sleeping ? wakeAudience.current : data.audience });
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
        setPreview(null);
        clearTimeout(timer.current);
        setSensing(false);
        target.current = null;
        wakeAudience.current = "guest";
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
      if (
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable || event.target.closest("input,select,textarea"))
      )
        return;
      if (event.code === "Escape") {
        if (studio) setStudio(false);
        else if (data?.settings) send({ type: "navigation.back" });
        return;
      }
      if (event.target instanceof HTMLButtonElement && ["Enter", "Space"].includes(event.code))
        return;
      const map: Record<string, () => void> = {
        ...(data?.residentLabels ? {} : { KeyR: replay, KeyS: hold }),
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
          <Composition
            key={data.audience}
            theme={
              data.settings && studio && preview ? preview : (data.settings?.theme ?? "original")
            }
            candidates={data.candidates}
            tiles={data.tiles}
            focus={data.focus}
            manual={data.selected !== null}
            visible={!!visible}
          />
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
            onPreview={setPreview}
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
