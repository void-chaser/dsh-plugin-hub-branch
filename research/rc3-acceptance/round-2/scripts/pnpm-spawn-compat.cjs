'use strict';

// Test-only Windows adapter for project scripts that call spawnSync('pnpm', ...).
// Native pnpm.cmd is not an executable image for spawnSync(shell:false); redirect
// that exact command to the explicit Node + pnpm.mjs entry and preserve arguments,
// cwd, env, stdio, and all other options.
const childProcess = require('node:child_process');
const { syncBuiltinESMExports } = require('node:module');
const nodeExe = 'D:\\Apps\\NodeJS\\node.exe';
const pnpmCli = 'C:\\Program Files\\WindowsApps\\OpenAI.CodexPrimaryRuntime.v26-1130-87-0_26.1130.87.0_x64__3k8sg7r9htsxt\\dependencies\\node\\node_modules\\pnpm\\bin\\pnpm.mjs';
const original = childProcess.spawnSync;
childProcess.spawnSync = function (command, args, options) {
  if (command === 'pnpm' || command === 'pnpm.cmd') {
    return original(nodeExe, [pnpmCli, ...(args ?? [])], options);
  }
  return original(command, args, options);
};
const originalExecFileSync = childProcess.execFileSync;
childProcess.execFileSync = function (file, args, options) {
  if (file === 'pnpm' || file === 'pnpm.cmd') {
    return originalExecFileSync(nodeExe, [pnpmCli, ...(args ?? [])], options);
  }
  if (file === 'tar' && (args ?? []).includes('--force-local')) {
    return originalExecFileSync(file, args.filter(arg => arg !== '--force-local'), options);
  }
  return originalExecFileSync(file, args, options);
};
syncBuiltinESMExports();
