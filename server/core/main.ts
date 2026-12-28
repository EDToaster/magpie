import { mkdirSync } from "node:fs";
import { createServer } from "./server";
import { readHome } from "./home";

mkdirSync("data", { recursive: true });
const proxy = process.env.MAGPIE_PREVIEW === "1";
const server = await createServer({
  database: process.env.MAGPIE_DB ?? "data/magpie.sqlite",
  proxy,
  home: readHome(process.env.MAGPIE_HOME, proxy),
});
const address = await server.listen({
  host: process.env.HOST ?? "127.0.0.1",
  port: Number(process.env.PORT ?? 4174),
});
console.log("Magpie is listening on " + address);
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => void server.close());
