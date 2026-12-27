import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const dshRoot = 'WORKSPACE/dsh-plugin-hub/research/rc3/node_modules/@deepseek-ai/dsh';
const require = createRequire(path.join(dshRoot, 'package.json'));
const homesPath = require.resolve('@deepseek-ai/dsh-home-paths');
const bootPath = require.resolve('@deepseek-ai/dsh-app-boot');
const homes = await import(pathToFileURL(homesPath));
const boot = await import(pathToFileURL(bootPath));
const pkg = JSON.parse(fs.readFileSync(path.join(dshRoot, 'package.json'), 'utf8'));
const homeEnv = process.env.DSH_HOME;
const agentsEnv = process.env.DSH_AGENTS_HOME;
const expectedHome = path.resolve(homeEnv ?? '');
const expectedAgents = path.resolve(agentsEnv ?? '');
const profileName = process.env.RC3_PROFILE;
const expectedProfileExists = process.env.RC3_EXPECT_PROFILE_EXISTS === 'true';
if (!homeEnv || !agentsEnv || !profileName) throw new Error('Missing isolated test environment variables');

const resolvedHome = homes.resolveDshHome();
const resolvedAgents = homes.resolveAgentsHome();
const profileDir = boot.resolveProfileDir(profileName);
const base = path.resolve('WORKSPACE/dsh-plugin-hub/research/rc3-acceptance/round-2/temp');
const defaultHome = homes.resolveDshHome(undefined, {});
const defaultAgents = homes.resolveAgentsHome(undefined, {});
const isWithin = (root, candidate) => {
  const rel = path.relative(root, candidate);
  return rel === '' || (!rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel));
};
const result = {
  node: process.version,
  package: { name: pkg.name, version: pkg.version, main: pkg.main, bin: pkg.bin },
  entry: path.join(dshRoot, pkg.bin.dsh),
  resolverModule: homesPath,
  profileResolverModule: bootPath,
  cwd: process.cwd(),
  env: { DSH_HOME: homeEnv, DSH_AGENTS_HOME: agentsEnv, RC3_PROFILE: profileName },
  resolvedHome,
  resolvedAgents,
  profileDir,
  defaultHome,
  defaultAgents,
  homeExists: fs.existsSync(resolvedHome),
  agentsHomeExists: fs.existsSync(resolvedAgents),
  profileExists: fs.existsSync(profileDir),
  checks: {
    homeMatchesEnv: resolvedHome === expectedHome,
    agentsMatchesEnv: resolvedAgents === expectedAgents,
    profileUnderHome: isWithin(resolvedHome, profileDir),
    bothHomesUnderRound2Temp: isWithin(base, resolvedHome) && isWithin(base, resolvedAgents),
    profileExistenceMatchesExpectation: fs.existsSync(profileDir) === expectedProfileExists,
    distinctFromDefaults: resolvedHome !== defaultHome && resolvedAgents !== defaultAgents,
    cwdEmpty: fs.readdirSync(process.cwd()).length === 0,
  },
};
result.passed = Object.values(result.checks).every(Boolean);
console.log(JSON.stringify(result, null, 2));
if (!result.passed) process.exitCode = 2;

// Read-only daily profile inventory: names and filesystem metadata only.
const dailyProfiles = path.join(os.homedir(), '.dsh', 'profiles');
let entries = [];
try {
  entries = fs.readdirSync(dailyProfiles, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => {
    const p = path.join(dailyProfiles, e.name);
    const st = fs.statSync(p);
    return { name: e.name, modified: st.mtime.toISOString(), created: st.birthtime.toISOString() };
  });
} catch (e) {
  entries = [{ inventoryError: e.code ?? e.name }];
}
const inventory = {
  profilesDirectory: dailyProfiles,
  exists: fs.existsSync(dailyProfiles),
  directoryNamesAndMetadataOnly: entries,
  priorProbeNamesPresent: entries.some(e => ['verify_rc3_a', 'verify_rc3_probe'].includes(e.name)),
};
console.log('DAILY_PROFILE_METADATA_ONLY=' + JSON.stringify(inventory));
