import fs from "node:fs";
import { evaluatePluginCompatibility } from "../new/node_modules/@deepseek-ai/dsh-app-boot/lib/index.js";
const manifestPath = process.argv[2];
if (!manifestPath) throw new Error("usage: node eval-compat.mjs <package.json>");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
for (const runtime of ["0.2.2-rc.5", "0.3.0-rc.2"]) {
  const result = evaluatePluginCompatibility(manifest, {}, runtime);
  console.log("RUNTIME", runtime, "COMPATIBLE", result === undefined);
  if (result) {
    console.log("REQUIREMENTS", Object.keys(result.requirements).length);
    for (const [name, range] of Object.entries(result.requirements)) console.log(`  ${name}: ${range}`);
  }
}