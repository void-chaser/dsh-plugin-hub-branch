import { runHostServiceDiff } from "./scripts/derive/host-service-diff.ts";
process.exitCode = runHostServiceDiff(process.argv.slice(2));
