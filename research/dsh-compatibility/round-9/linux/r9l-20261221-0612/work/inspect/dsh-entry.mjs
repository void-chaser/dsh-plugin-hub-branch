import { execFileSync } from "node:child_process";
import { statSync } from "node:fs";
import { delimiter, isAbsolute, join, resolve } from "node:path";

function checkExecutable(path) {
  try {
    const stat = statSync(path);
    if (!stat.isFile()) return null;
    if (process.platform === "win32") return resolve(path);
    return (stat.mode & 0o111) !== 0 ? resolve(path) : null;
  } catch {
    return null;
  }
}

function winPathHit(dir, candidate) {
  for (const ext of ["exe", "cmd", "bat"]) {
    const hit = checkExecutable(`${join(dir, candidate)}.${ext}`);
    if (hit) return hit;
  }
  return null;
}

function pathHit(dir, candidate) {
  const hit = checkExecutable(join(dir, candidate));
  if (hit) return hit;
  if (process.platform !== "win32") return null;
  return winPathHit(dir, candidate);
}

export function resolveDsh(candidate) {
  if (!candidate) return null;
  const hasSep =
    candidate.includes("/") || (process.platform === "win32" && candidate.includes("\\"));
  if (isAbsolute(candidate) || hasSep) return checkExecutable(candidate);
  for (const dir of (process.env.PATH || "").split(delimiter).filter(Boolean)) {
    const hit = pathHit(dir, candidate);
    if (hit) return hit;
  }
  return null;
}

export function isWinScript(path) {
  return process.platform === "win32" && /\.(cmd|bat)$/i.test(path);
}

export const MIN_DSH_VERSION = "0.3.0-rc.3";

function parseVersion(value) {
  if (typeof value !== "string" || value.length > 256) return null;
  const match =
    /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/.exec(
      value,
    );
  if (!match) return null;
  const core = match.slice(1, 4).map(Number);
  const pre = match[4]?.split(".") ?? [];
  const build = match[5]?.split(".") ?? [];
  if (!core.every(Number.isSafeInteger) || build.includes("")) return null;
  if (pre.some((id) => !id || /^0\d+$/.test(id))) return null;
  return { core, pre };
}

const minimum = parseVersion(MIN_DSH_VERSION);

export function dshVersionError(value) {
  const actual = parseVersion(value);
  if (!actual) return "无法识别 dsh 版本";
  const below = "dsh 版本低于最低要求";
  for (const [i, n] of minimum.core.entries()) {
    if (actual.core[i] !== n) return actual.core[i] < n ? below : null;
  }
  if (!actual.pre.length) return null;
  if (!minimum.pre.length) return below;
  for (const [i, id] of minimum.pre.entries()) {
    const part = actual.pre[i];
    if (!part) return below;
    if (part === id) continue;
    const numeric = /^\d+$/.test(part);
    if (numeric !== /^\d+$/.test(id)) return numeric ? below : null;
    // SemVer 非数字标识符按 ASCII 排序，数字标识符不受浮点精度限制。
    return (numeric ? BigInt(part) < BigInt(id) : part < id) ? below : null;
  }
  return null;
}

export function readDshVersion(abs) {
  try {
    const raw = execFileSync(abs, ["--version"], {
      encoding: "utf8",
      timeout: 10000,
      ...(isWinScript(abs) ? { shell: true } : {}),
    });
    return (raw.split("\n")[0] || "").trim() || null;
  } catch {
    return null;
  }
}
