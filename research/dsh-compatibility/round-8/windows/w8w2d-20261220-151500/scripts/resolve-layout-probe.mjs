import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
const [profile] = process.argv.slice(2);
const base = pathToFileURL(profile.endsWith("\\") || profile.endsWith("/") ? profile : profile + "\\").href;
const req = createRequire(base);
for (const id of ["@wingsky-1/dsh-verify-isolated/package.json", "@wingsky-1/dsh-plugins-all/package.json"]) {
  try {
    const p = req.resolve(id);
    const pkg = JSON.parse(readFileSync(p, "utf8"));
    console.log(JSON.stringify({ id, resolved: p, realpath: realpathSync(p), version: pkg.version, peers: pkg.peerDependencies ?? null }));
  } catch (e) { console.log(JSON.stringify({ id, error: e.code + ": " + e.message.split("\n")[0] })); }
}
console.log(JSON.stringify({ base, node_modules: ["@wingsky-1", "@wingsky-1/dsh-verify-isolated/package.json", "dsh-verify-isolated"].map(n => [n, existsSync(join(profile, "node_modules", n))]) }));
