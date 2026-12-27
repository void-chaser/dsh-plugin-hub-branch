const { execFileSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const [r12Tgz, r13Tgz, wt, outJson] = process.argv.slice(2);
function extractMembers(tgz) {
  const tmp = fs.mkdtempSync(path.join(path.dirname(outJson), "tar-cmp-"));
  try {
    execFileSync("tar", ["-xzf", tgz, "-C", tmp]);
    const map = {};
    const walk = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) walk(full);
        else {
          const rel = path.relative(path.join(tmp, "package"), full).replace(/\\/g, "/");
          const buf = fs.readFileSync(full);
          map[rel] = { bytes: buf.length, sha256: crypto.createHash("sha256").update(buf).digest("hex") };
        }
      }
    };
    walk(path.join(tmp, "package"));
    return map;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
const m12 = extractMembers(r12Tgz);
const m13 = extractMembers(r13Tgz);
const allKeys = Array.from(new Set([...Object.keys(m12), ...Object.keys(m13)])).sort();
const diff = [];
for (const k of allKeys) {
  const a = m12[k], b = m13[k];
  if (!a || !b || a.sha256 !== b.sha256) diff.push({ member: k, r12: a || null, r13: b || null });
}
const pkgLibClient = crypto.createHash("sha256").update(fs.readFileSync(path.join(wt, "packages/dsh-notifier/lib/client.js"))).digest("hex");
const pkgLibIndex = crypto.createHash("sha256").update(fs.readFileSync(path.join(wt, "packages/dsh-notifier/lib/index.js"))).digest("hex");
const res = {
  r12TgzSha256: crypto.createHash("sha256").update(fs.readFileSync(r12Tgz)).digest("hex"),
  r13TgzSha256: crypto.createHash("sha256").update(fs.readFileSync(r13Tgz)).digest("hex"),
  r12MemberCount: Object.keys(m12).length,
  r13MemberCount: Object.keys(m13).length,
  changedMembers: diff,
  libMatchesWorktree: {
    "lib/client.js": m13["lib/client.js"]?.sha256 === pkgLibClient,
    "lib/index.js": m13["lib/index.js"]?.sha256 === pkgLibIndex,
  },
  worktreeLibSha256: {
    "lib/client.js": pkgLibClient,
    "lib/index.js": pkgLibIndex,
  },
};
fs.writeFileSync(outJson, JSON.stringify(res, null, 2));
console.log(JSON.stringify(res, null, 2));
