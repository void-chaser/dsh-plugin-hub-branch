const { createRequire } = require('node:module');
const root = process.argv[2];
const profile = process.argv[3];
const names = process.argv[4].split(',');
const host = createRequire(root + '/package.json');
const fromProfile = createRequire(profile + '/package.json');
const rows = [];
for (const shortName of names) {
  const name = `@wingsky-1/dsh-${shortName}`;
  try {
    rows.push({ name, installManifest: fromProfile.resolve(name + '/package.json') });
  } catch (e) { rows.push({ name, installError: e.code || e.message }); }
  try {
    rows.at(-1).hostManifest = host.resolve(name + '/package.json');
  } catch (e) { rows.at(-1).hostError = e.code || e.message; }
}
console.log(JSON.stringify({root,profile,rows},null,2));
