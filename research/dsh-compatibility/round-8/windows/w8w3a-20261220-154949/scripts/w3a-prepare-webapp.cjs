'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const RUN = path.resolve(__dirname, '..');
const slotName = process.env.W3A_SLOT;
if (!slotName || !/^[a-z0-9-]+$/.test(slotName)) throw new Error('W3A_SLOT is required');
const slot = path.join(RUN, 'hosts', slotName);
const logDir = path.join(slot, 'logs');
const evidenceDir = path.join(slot, 'evidence');
fs.mkdirSync(logDir, { recursive: true });
fs.mkdirSync(evidenceDir, { recursive: true });
const profileDir = path.join(slot, 'home', 'dsh', 'profiles', 'compat');
const packagePath = path.join(profileDir, 'package.json');
const before = fs.readFileSync(packagePath, 'utf8');
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const beforeHash = sha256(before);
const originalCopy = path.join(evidenceDir, 'profile-before-webapp-bundle.json');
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
  slot: slotName, packagePath, originalCopy, beforeHash, afterHash: sha256(after),
  bundlesBefore: pkg.dsh.profile.bundles, bundlesAfter: adjusted, changedKeys: ['dsh.profile.bundles'],
  dependenciesBefore: pkg.dependencies, dependenciesAfter: updated.dependencies, dependenciesUnchanged: JSON.stringify(pkg.dependencies) === JSON.stringify(updated.dependencies),
  lockfileExistsBefore: fs.existsSync(path.join(profileDir, 'pnpm-lock.yaml')), beforeSha256: beforeHash, afterSha256: sha256(after),
  reason: 'The official plugin add initialized a fresh custom profile without the official web-app bundle; add the preinstalled official bundle only inside this isolated verification profile so the host can serve Web UI. No package, dependency, lockfile, or host source is modified.',
};
fs.writeFileSync(path.join(evidenceDir, 'profile-webapp-bundle-change.json'), JSON.stringify(record, null, 2) + '\n');
console.log(JSON.stringify(record, null, 2));
