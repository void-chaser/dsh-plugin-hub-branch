'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');

const RUN = path.resolve(__dirname, '..');
const slot = process.env.W3A_SLOT || 'rc4-official-default-02';
if (!/^[a-z0-9-]+$/.test(slot)) throw new Error('invalid W3A_SLOT');
const profileDir = path.join(RUN, 'hosts', slot, 'home', 'dsh', 'profiles', 'compat');
const nodeModules = path.join(profileDir, 'node_modules');
const baseUrl = pathToFileURL(profileDir + path.sep).href;
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const samePath = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

const bases = [
  { name: 'profileBaseUrl', description: 'createRequire(baseUrl), where baseUrl is the real isolated profile directory as a file URL', request: () => createRequire(baseUrl) },
  { name: 'profileManifest', description: 'createRequire(profile/package.json)', request: () => createRequire(path.join(profileDir, 'package.json')) },
  { name: 'aggregatePackage', description: 'createRequire(.../node_modules/@wingsky-1/dsh-plugins-all/package.json)', request: () => createRequire(path.join(nodeModules, '@wingsky-1', 'dsh-plugins-all', 'package.json')) },
  { name: 'verifyPackage', description: 'createRequire(.../node_modules/@wingsky-1/dsh-verify-isolated/package.json)', request: () => createRequire(path.join(nodeModules, '@wingsky-1', 'dsh-verify-isolated', 'package.json')) },
];
const targets = [
  '@wingsky-1/dsh-verify-isolated/package.json',
  '@wingsky-1/dsh-plugins-all/package.json',
  '@wingsky-1/dsh-mcp-manager/package.json',
  '@wingsky-1/dsh-notifier/package.json',
  '@wingsky-1/dsh-provider-usage/package.json',
  '@deepseek-ai/dsh-skill-filesystem/package.json',
  'dsh-verify-isolated/package.json',
];
const results = {};
for (const base of bases) {
  results[base.name] = { description: base.description, baseUrl: baseUrl, results: {} };
  const req = base.request();
  for (const target of targets) {
    try {
      const resolved = req.resolve(target);
      let realpath = null;
      try { realpath = fs.realpathSync(resolved); } catch {}
      let version = null;
      if (target.endsWith('/package.json') && fs.existsSync(resolved)) {
        try { version = JSON.parse(fs.readFileSync(resolved, 'utf8')).version; } catch {}
      }
      results[base.name].results[target] = { ok: true, resolved, realpath, exists: fs.existsSync(resolved), version };
    } catch (error) {
      results[base.name].results[target] = { ok: false, code: error.code || null, message: String(error.message).split(/\r?\n/)[0] };
    }
  }
}
const profileResolve = results.profileBaseUrl.results;
for (const stem of ['dsh-verify-isolated', 'dsh-plugins-all', 'dsh-mcp-manager', 'dsh-notifier', 'dsh-provider-usage']) {
  const target = `@wingsky-1/${stem}/package.json`;
  const observed = profileResolve[target];
  if (!observed.ok) throw new Error(`profile baseUrl failed to resolve ${target}: ${observed.message}`);
  const expected = path.join(nodeModules, '@wingsky-1', stem, 'package.json');
  if (!samePath(observed.realpath, expected)) throw new Error(`${target} realpath differs from top-level installed package`);
  if (!samePath(results.profileManifest.results[target].realpath, expected)) throw new Error(`${target} profile manifest base differs from top-level installed package`);
  if (!samePath(results.aggregatePackage.results[target].realpath, expected)) throw new Error(`${target} aggregate-package base differs from top-level installed package`);
}
if (results.aggregatePackage.results['@deepseek-ai/dsh-skill-filesystem/package.json'].ok) throw new Error('peer package unexpectedly resolved from aggregate package location');
if (results.verifyPackage.results['@deepseek-ai/dsh-skill-filesystem/package.json'].ok) throw new Error('peer package unexpectedly resolved from verify package location');
if (results.profileBaseUrl.results['dsh-verify-isolated/package.json'].ok) throw new Error('legacy unscoped verify package unexpectedly resolved');
const verifyManifest = profileResolve['@wingsky-1/dsh-verify-isolated/package.json'];
const skillDir = path.join(path.dirname(verifyManifest.resolved), 'skills');
const skillFile = path.join(skillDir, 'dsh-verify-isolated', 'SKILL.md');
if (!fs.existsSync(skillFile)) throw new Error(`expected Verify SKILL.md not found: ${skillFile}`);
const out = {
  run: path.basename(RUN), slot, generatedAt: new Date().toISOString(), assertions: 'passed',
  runtime: { execPath: process.execPath, node: process.version },
  profileDir, baseUrl,
  baseUrlDerived: {
    resolvedVerifyManifest: verifyManifest.resolved,
    verifyRealpath: verifyManifest.realpath,
    verification: 'createRequire(baseUrl).resolve package.json returns the installed top-level @wingsky-1 Verify package; no worktree or legacy package path appears',
    bundledSkillDirExpressionValue: skillDir,
    expectedRegisteredSkillPathFromExpression: skillFile,
    expectedRegisteredSkillFileRealpath: fs.realpathSync(skillFile),
    expectedRegisteredSkillFileExists: true,
    expectedRegisteredSkillFileSha256: sha256(fs.readFileSync(skillFile)),
    expectedSkillDirEntryNames: fs.readdirSync(skillDir).sort(),
  },
  results,
};
const output = path.join(RUN, 'audit', `resolution-${slot}.json`);
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify({ output, slot, assertions: out.assertions, runtime: out.runtime, baseUrl, resolved: Object.fromEntries(Object.entries(profileResolve).map(([k, v]) => [k, v.ok ? { ok: true, realpath: v.realpath, version: v.version } : { ok: false, code: v.code }])), aggregateLocation: Object.fromEntries(Object.entries(results.aggregatePackage.results).map(([k, v]) => [k, v.ok ? { ok: true, realpath: v.realpath } : { ok: false, code: v.code }])), derived: out.baseUrlDerived }, null, 2));
