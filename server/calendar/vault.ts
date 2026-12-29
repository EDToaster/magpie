import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type { CalendarSource } from "../../modules/gcal/provider";

export type Slot = "Personal" | "Work";
export type Feed = { id: string; slot: Slot; url: string; name?: string };
export type Account = {
  refresh_token: string;
  primary: string;
  calendars: { id: string; name: string }[];
  selected: string[];
};
type State = {
  feeds?: Feed[];
  client?: Pick<CalendarSource, "client_id" | "client_secret">;
  accounts: Partial<Record<Slot, Account>>;
  devices: Record<string, { adminUntil: number; displayUntil: number }>;
};
const digest = (v: string) => createHash("sha256").update(v).digest("hex");
export const nonce = () => randomBytes(32).toString("base64url");
export const displaySeconds = 90 * 24 * 60 * 60;

export class Vault {
  private key: Buffer;
  private file: string;
  private state: State = { accounts: {}, devices: {} };
  constructor(private dir: string) {
    mkdirSync(dir, { mode: 0o700, recursive: true });
    this.file = join(dir, "accounts.bin");
    const path = join(dir, "key");
    if (!existsSync(this.file) && !existsSync(path))
      writeFileSync(path, randomBytes(32), { mode: 0o600, flag: "wx" });
    this.key = readFileSync(path);
    if (existsSync(this.file)) {
      const buf = readFileSync(this.file);
      const cipher = createDecipheriv("aes-256-gcm", this.key, buf.subarray(0, 12));
      cipher.setAuthTag(buf.subarray(12, 28));
      this.state = JSON.parse(
        Buffer.concat([cipher.update(buf.subarray(28)), cipher.final()]).toString(),
      );
    }
  }
  get data() {
    return this.state;
  }
  update(change: (next: State) => void) {
    const next = structuredClone(this.state);
    change(next);
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const data = Buffer.concat([cipher.update(JSON.stringify(next)), cipher.final()]);
    const temp = this.file + "." + nonce();
    writeFileSync(temp, Buffer.concat([iv, cipher.getAuthTag(), data]), {
      mode: 0o600,
      flag: "wx",
    });
    renameSync(temp, this.file);
    this.state = next;
  }
  pair(code: string) {
    const file = join(this.dir, "pair.json");
    if (!existsSync(file)) return;
    const pair = JSON.parse(readFileSync(file, "utf8"));
    if (pair.expires <= Date.now() || pair.digest !== digest(code)) return;
    unlinkSync(file);
    const device = nonce();
    this.update((next) => {
      for (const [id, d] of Object.entries(next.devices))
        if (d.displayUntil <= Date.now()) delete next.devices[id];
      next.devices[digest(device)] = {
        adminUntil: Date.now() + 1800000,
        displayUntil: Date.now() + displaySeconds * 1000,
      };
    });
    return device;
  }
  access(device: string) {
    const entry = this.state.devices[digest(device)];
    return { admin: entry?.adminUntil > Date.now(), display: entry?.displayUntil > Date.now() };
  }
  forget(device: string) {
    this.update((next) => {
      delete next.devices[digest(device)];
    });
  }
  sources(): CalendarSource[] {
    const { client, accounts } = this.state;
    if (!client) return [];
    return (["Personal", "Work"] as const).flatMap((source) => {
      const account = accounts[source];
      return account
        ? [{ ...client, source, refresh_token: account.refresh_token, ids: account.selected }]
        : [];
    });
  }
}
