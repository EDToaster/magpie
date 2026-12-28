import { DatabaseSync } from "node:sqlite";
import { decodeSettings, initialSettings, saved, type Settings } from "./profiles";

// Persist preferences only. Never store the encounter or provider payloads.
export function openStore(file: string, seed?: Pick<Settings, "alex" | "sam">) {
  const db = new DatabaseSync(file);
  db.exec(
    "CREATE TABLE IF NOT EXISTS preferences (household TEXT PRIMARY KEY, body TEXT NOT NULL)",
  );
  const get = db.prepare("SELECT body FROM preferences WHERE household = ?");
  const put = db.prepare(
    "INSERT INTO preferences VALUES (?,?) ON CONFLICT(household) DO UPDATE SET body=excluded.body",
  );
  return {
    load(id: string): Settings {
      const row = get.get(id);
      if (row) return decodeSettings(JSON.parse(String(row.body)));
      if (!seed) return initialSettings();
      const settings = saved.parse({ version: 2, revision: 0, ...seed });
      put.run(id, JSON.stringify(settings));
      return settings;
    },
    save(id: string, value: Settings) {
      put.run(id, JSON.stringify(saved.parse(value)));
    },
    close() {
      db.close();
    },
  };
}
