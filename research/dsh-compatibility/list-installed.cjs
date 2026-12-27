
const fs = require('node:fs');
const path = require('node:path');
const root = process.argv[2];
if (!fs.existsSync(root)) { console.log('MISSING', root); process.exit(0); }
const dirs = fs.readdirSync(root);
const want = [
  'dsh-agent','dsh-session','dsh-session-title','dsh-settings','dsh-user-approval','dsh-user-questions',
  'dsh-host-webserver','dsh-client-ui-slots','dsh-client-locale','dsh-client-ui-renderer','cordis','dsh-client-connection'
];
for (const name of dirs) {
  if (!want.includes(name)) continue;
  const p = path.join(root, name, 'package.json');
  if (fs.existsSync(p)) {
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    console.log(j.name + '@' + j.version, 'exports=' + JSON.stringify(Object.keys(j.exports || {})));
  }
}
console.log('TOTAL_DIRS', dirs.length);

