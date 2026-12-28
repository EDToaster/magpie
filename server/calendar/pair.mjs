// Run as the service user from a trusted terminal. Never put a pairing code in a URL.
import { randomBytes, createHash } from "node:crypto";
import { writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";

const directory = process.argv[2];
if (!directory) throw Error("Pass the private calendar directory");
const code = randomBytes(18).toString("base64url");
const path = join(directory, "pair.json");
const tmp = path + "." + process.pid;
writeFileSync(
  tmp,
  JSON.stringify({
    digest: createHash("sha256").update(code).digest("hex"),
    expires: Date.now() + 600000,
  }),
  { flag: "wx", mode: 0o600 },
);
renameSync(tmp, path);
console.log("One-use Studio code (10 minutes):", code);
