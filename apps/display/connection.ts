import { message, type Action, type Snapshot } from "../../packages/protocol";

export type Status = "connecting" | "online" | "offline";
export function connect(
  publish: (snapshot: Snapshot | null, status: Status) => void,
  onError: (text: string) => void,
  endpoint: string,
  previouslyConnected: boolean,
) {
  let current: WebSocket | null = null;
  let retry: number | undefined, deadline: number | undefined;
  let delay = 450,
    stopped = false,
    recovered = previouslyConnected;

  function open() {
    if (stopped) return;
    const url = new URL(endpoint, location.href);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    if (recovered) url.searchParams.set("reconnect", "1");
    const socket = (current = new WebSocket(url));
    let revision = 0;
    function lost() {
      if (current !== socket || stopped) return;
      current = null;
      window.clearTimeout(deadline);
      publish(null, "offline");
      socket.close();
      retry = window.setTimeout(open, delay);
      delay = Math.min(5000, delay * 2);
    }
    function arm() {
      window.clearTimeout(deadline);
      deadline = window.setTimeout(lost, 6800);
    }
    arm();
    socket.onerror = socket.onclose = lost;
    socket.onmessage = (event) => {
      if (socket !== current || stopped) return;
      try {
        const data = message.parse(JSON.parse(event.data));
        if (data.type === "snapshot" && data.revision > revision) {
          revision = data.revision;
          delay = 450;
          recovered = true;
          publish(data, "online");
        }
        if (data.type === "error") onError(data.message);
        if (revision > 0) arm();
      } catch {
        lost();
      }
    };
  }
  open();
  return {
    send(action: Action) {
      if (current?.readyState === WebSocket.OPEN) current.send(JSON.stringify(action));
    },
    close() {
      stopped = true;
      window.clearTimeout(retry);
      window.clearTimeout(deadline);
      current?.close();
    },
  };
}
