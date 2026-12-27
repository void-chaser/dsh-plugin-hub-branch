'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const run = path.resolve(__dirname, '..');
const slotName = process.env.W2BC_SLOT;
if (!slotName) throw new Error('W2BC_SLOT is required');
const slot = path.join(run, 'hosts', slotName);
const logDir = path.join(slot, 'logs');
const profileDir = path.join(slot, 'home', 'profiles', 'compat');
const packagePath = path.join(profileDir, 'package.json');
const before = fs.readFileSync(packagePath, 'utf8');
const beforeHash = crypto.createHash('sha256').update(before).digest('hex');
const originalCopy = path.join(logDir, 'profile-before-webapp-bundle.json');
fs.writeFileSync(originalCopy, before);
const pkg = JSON.parse(before);
if (!Array.isArray(pkg?.dsh?.profile?.bundles)) throw new Error('Expected dsh.profile.bundles array');
const base = '@deepseek-ai/dsh-base';
const webApp = '@deepseek-ai/dsh-web-app';
if (!pkg.dsh.profile.bundles.includes(base)) throw new Error(`Expected initialized official bundle ${base}`);
if (pkg.dsh.profile.bundles.includes(webApp)) throw new Error('web-app bundle already present; refusing to repeat');
const adjusted = [base, webApp, ...pkg.dsh.profile.bundles.filter((b) => b !== base && b !== webApp)];
const updated = { ...pkg, dsh: { ...pkg.dsh, profile: { ...pkg.dsh.profile, bundles: adjusted } } };
const after = JSON.stringify(updated, null, 2) + '\n';
fs.writeFileSync(packagePath, after);
const record = {
  packagePath, originalCopy, beforeHash, afterHash: crypto.createHash('sha256').update(after).digest('hex'),
  bundlesBefore: pkg.dsh.profile.bundles, bundlesAfter: adjusted, changedKeys: ['dsh.profile.bundles'],
  reason: 'The official rc.3 plugin add initialized a fresh custom profile without the official web-app bundle; add the preinstalled official bundle only inside this isolated profile so the host can serve Web UI.',
};
fs.writeFileSync(path.join(logDir, 'profile-webapp-bundle-change.json'), JSON.stringify(record, null, 2));
console.log(JSON.stringify({ slot: slotName, bundlesBefore: record.bundlesBefore, bundlesAfter: record.bundlesAfter, beforeHash, afterHash: record.afterHash }, null, 2));
