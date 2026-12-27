import fs from 'node:fs';
const file = 'C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1130-87-0_26.1130.87.0_x64__3k8sg7r9htsxt/dependencies/node/node_modules/pnpm/dist/pnpm.mjs';
const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
for (let i = 184435; i < 184455; i++) console.log(`${i + 1}: ${lines[i]}`);
