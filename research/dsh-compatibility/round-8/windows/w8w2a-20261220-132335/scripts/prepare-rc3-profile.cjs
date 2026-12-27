'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const profileDir = process.env.W2A_PROFILE_DIR;
if (!profileDir) throw new Error('W2A_PROFILE_DIR is required');
const packagePath = path.join(profileDir, 'package.json');
const before = fs.readFileSync(packagePath, 'utf8');
const beforeHash = crypto.createHash('sha256').update(before).digest('hex');
const originalCopy = path.join(process.env.W2A_LOG_DIR, 'profile-before-webapp-bundle.json');
fs.writeFileSync(originalCopy, before);
const pkg = JSON.parse(before);
if (!Array.isArray(pkg?.dsh?.profile?.bundles)) throw new Error('Expected dsh.profile.bundles array');
const base = '@deepseek-ai/dsh-base';
const webApp = '@deepseek-ai/dsh-web-app';
if (!pkg.dsh.profile.bundles.includes(base)) throw new Error(`Expected initialized official bundle ${base}`);
const notifier = '@wingsky-1/dsh-notifier';
if (!pkg.dsh.profile.bundles.includes(notifier)) throw new Error('Expected installed Notifier bundle');
const adjusted = [base, webApp, ...pkg.dsh.profile.bundles.filter((b) => b !== base && b !== webApp)];
const updated = { ...pkg, dsh: { ...pkg.dsh, profile: { ...pkg.dsh.profile, bundles: adjusted } } };
const after = JSON.stringify(updated, null, 2) + '\n';
fs.writeFileSync(packagePath, after);
const record = {
  packagePath,
  originalCopy,
  beforeHash,
  afterHash: crypto.createHash('sha256').update(after).digest('hex'),
  bundlesBefore: pkg.dsh.profile.bundles,
  bundlesAfter: adjusted,
  changedKeys: ['dsh.profile.bundles'],
  reason: 'The rc.3 plugin add initialized a custom profile with base + Notifier only; enable the official already-installed web-app bundle so the isolated host can serve the Web UI.',
};
fs.writeFileSync(path.join(process.env.W2A_LOG_DIR, 'profile-webapp-bundle-change.json'), JSON.stringify(record, null, 2));
console.log(JSON.stringify(record, null, 2));
