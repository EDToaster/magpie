import { DatabaseSync } from "node:sqlite";
import { decodeSettings, initialSettings, saved, type Settings } from "./profiles";

// The fixture server persists preferences only. No encounter, content or command log.
export function openStore(file: string) {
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
      return row ? decodeSettings(JSON.parse(String(row.body))) : initialSettings();
    },
    save(id: string, value: Settings) {
      put.run(id, JSON.stringify(saved.parse(value)));
    },
    close() {
      db.close();
    },
  };
}
