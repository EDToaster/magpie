import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { createServer } from "./server";
import { readHome } from "./home";

mkdirSync("data", { recursive: true });
const proxy = process.env.MAGPIE_PREVIEW === "1";
const database = process.env.MAGPIE_DB ?? "data/magpie.sqlite";
const origin = process.env.MAGPIE_CALENDAR_ORIGIN;
const resident = process.env.MAGPIE_CALENDAR_RESIDENT;
if (origin && resident !== "alex" && resident !== "sam") throw Error("Choose a calendar resident");
const server = await createServer({
  database,
  calendar:
    origin && (resident === "alex" || resident === "sam")
      ? { origin, resident, directory: join(dirname(database), "calendar", resident) }
      : undefined,
  proxy,
  home: readHome(process.env.MAGPIE_HOME, proxy),
});
const address = await server.listen({
  host: process.env.HOST ?? "127.0.0.1",
  port: Number(process.env.PORT ?? 4174),
});
console.log("Magpie is listening on " + address);
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => void server.close());
