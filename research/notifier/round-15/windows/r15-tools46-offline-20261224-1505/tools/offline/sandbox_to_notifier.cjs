'use strict';
// Same-batch bridge from real R15-WSB1 sandbox archives to the real Notifier isolation parser
// (parseLiveProbeJson) and launch gate (evaluateIsolationGate).
// The outer attestation is accepted only as an actual producer-written
// outer-isolation-evidence.json original. Nothing is synthesized or timestamp-rebound.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const B = path.resolve(__dirname, '..');
const K = path.join(B, 'notifier', 'kit');
const sha = (value) => crypto.createHash('sha256').update(value).digest('hex');
const { SITE_LOCAL_TRIO, canonicalDnsAddress } = require(path.join(K, 'lib', 'isolation-dns-policy.cjs'));
const { parseLiveProbeJson } = require(path.join(K, 'lib', 'live-isolation-probe.cjs'));
const { evaluateIsolationGate } = require(path.join(K, 'lib', 'env-and-gate.cjs'));

const ALLOWED_ROUTE_PREFIXES = new Set([
  '127.0.0.0/8',
  '127.0.0.1/32',
  '127.255.255.255/32',
  '::1/128',
  '224.0.0.0/4',
  '255.255.255.255/32',
  'ff00::/8',
]);
const LOCAL_NEXT_HOPS = new Set(['0.0.0.0', '::']);
const HEX32 = /^[a-f0-9]{32}$/;
const HEX64 = /^[a-f0-9]{64}$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const OUTER_EVIDENCE_NAME = 'outer-isolation-evidence.json';
const OUTER_SCHEMAS = new Set(['r15-outer-wsb/1', 'r15-outer-wsb/2']);
const HOST_SCHEMA = 'r15wsb1-host/1';
const META_SCHEMA = 'r15wsb1-run-meta/1';
const VALID_MODES = new Set(['smoke', 'runtime']);
const CLOCK_SKEW_MS = 5000;

function invariant(ok, name) {
  if (!ok) throw new Error(`sandbox-observation-invalid:${name}`);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseIsoUtc(value) {
  if (typeof value !== 'string' || !ISO_UTC.test(value)) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function isWholeNumber(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function parseWsbXmlFlags(xmlText) {
  const tags = [
    'Networking',
    'ClipboardRedirection',
    'PrinterRedirection',
    'AudioInput',
    'VideoInput',
    'VGpu',
  ];
  const disabled = {};
  for (const tag of tags) {
    const m = xmlText.match(new RegExp(`<${tag}>([^<]*)</${tag}>`));
    disabled[tag] = m ? m[1].trim() : null;
  }
  const allDisabled = tags.every((t) => disabled[t] === 'Disable');
  return { disabled, allDisabled };
}

function readRegularOriginal(archiveDir, name, fsOps) {
  const fp = path.join(archiveDir, name);
  const lst = fsOps.lstatSync(fp);
  if (lst.isSymbolicLink() || !lst.isFile()) throw new Error(`unsafe-or-non-regular-file:${name}`);
  const raw = Buffer.from(fsOps.readFileSync(fp));
  return { fp, raw, text: raw.toString('utf8'), sha256: sha(raw) };
}

function parseJsonOriginal(read) {
  const obj = JSON.parse(read.text);
  if (!isPlainObject(obj)) throw new Error('json-not-object');
  return obj;
}

function validateSameBatchOuterEvidence(archiveDir, {
  expectedRunId = null,
  expectedChallenge = null,
  maxAgeMinutes = 120,
  nowMs = Date.now(),
  fsOps = fs,
} = {}) {
  const errors = [];
  const root = path.resolve(archiveDir);
  if (!Number.isFinite(nowMs)) return { ok: false, errors: ['nowMs-invalid'] };
  if (typeof maxAgeMinutes !== 'number' || !Number.isFinite(maxAgeMinutes) || maxAgeMinutes <= 0) {
    return { ok: false, errors: ['maxAgeMinutes-invalid'] };
  }

  let host; let meta; let xml; let outer;
  try { host = readRegularOriginal(root, 'host.json', fsOps); host.obj = parseJsonOriginal(host); } catch (e) { return { ok: false, errors: [`host-missing-or-invalid:${e.message}`] }; }
  try { meta = readRegularOriginal(root, 'run-meta.json', fsOps); meta.obj = parseJsonOriginal(meta); } catch (e) { return { ok: false, errors: [`run-meta-missing-or-invalid:${e.message}`] }; }
  try { xml = readRegularOriginal(root, 'config.xml', fsOps); } catch (e) { return { ok: false, errors: [`config-xml-missing-or-invalid:${e.message}`] }; }
  try { outer = readRegularOriginal(root, OUTER_EVIDENCE_NAME, fsOps); outer.obj = parseJsonOriginal(outer); } catch (e) { return { ok: false, errors: [`outer-evidence-missing-or-invalid:${e.message}`] }; }

  const h = host.obj;
  const m = meta.obj;
  const o = outer.obj;
  const runId = m.runId;
  const challenge = m.challenge;
  const runIdValid = typeof runId === 'string' && HEX32.test(runId);
  const challengeValid = typeof challenge === 'string' && HEX32.test(challenge);
  if (!runIdValid) errors.push('meta-runId-invalid');
  if (!challengeValid) errors.push('meta-challenge-invalid');

  // Host / meta producer schema and batch identity.
  if (m.schema !== META_SCHEMA) errors.push('meta-schema-invalid');
  if (h.schema !== HOST_SCHEMA) errors.push('host-schema-invalid');
  if (h.runId !== runId) errors.push('outer-runId-mismatch');
  if (h.challenge !== challenge) errors.push('outer-challenge-mismatch');
  if (expectedRunId !== null && expectedRunId !== undefined) {
    if (typeof expectedRunId !== 'string' || !HEX32.test(expectedRunId)) errors.push('expected-runId-invalid');
    else if (runId !== expectedRunId) errors.push('expected-runId-mismatch');
  }
  if (expectedChallenge !== null && expectedChallenge !== undefined) {
    if (typeof expectedChallenge !== 'string' || !HEX32.test(expectedChallenge)) errors.push('expected-challenge-invalid');
    else if (challenge !== expectedChallenge) errors.push('expected-challenge-mismatch');
  }

  // Mode is a closed enum; unknown modes are rejected at the outer stage.
  if (!VALID_MODES.has(m.mode)) errors.push('meta-mode-invalid');
  if (!VALID_MODES.has(h.mode)) errors.push('host-mode-invalid');
  if (m.mode !== h.mode) errors.push('outer-mode-mismatch');
  const mode = VALID_MODES.has(m.mode) && m.mode === h.mode ? m.mode : null;

  // Actual producer-written outer attestation original.
  if (!OUTER_SCHEMAS.has(o.schema)) errors.push('outer-schema-invalid');
  if (typeof o.source !== 'string' || o.source.trim() === '') errors.push('outer-source-invalid');
  if (o.environmentId !== runId) errors.push('outer-environmentId-mismatch');
  if (typeof o.runId !== 'string') errors.push('outer-runId-missing');
  else if (o.runId !== runId) errors.push('outer-runId-binding-mismatch');
  if (typeof o.challenge !== 'string') errors.push('outer-challenge-missing');
  else if (o.challenge !== challenge) errors.push('outer-challenge-binding-mismatch');
  if (typeof o.mode !== 'string') errors.push('outer-mode-missing');
  else if (!VALID_MODES.has(o.mode)) errors.push('outer-mode-invalid');
  else if (o.mode !== m.mode) errors.push('outer-mode-binding-mismatch');
  if (!(isWholeNumber(o.attachedNicCount) && o.attachedNicCount === 0)) errors.push('outer-attachedNicCount-not-zero');
  if (o.hostOnlyOrSharedNatEnabled !== false) errors.push('outer-hostOnlyOrSharedNatEnabled-not-false');
  if (o.hostToGuestNetworkDisabled !== true) errors.push('outer-hostToGuestNetworkDisabled-not-true');

  const xmlSha = xml.sha256;
  if (h.configSha256 !== xmlSha) errors.push('config-xml-sha256-mismatch');
  if (o.configSha256 !== xmlSha) errors.push('outer-config-sha256-mismatch');
  if (h.verify !== null && typeof h.verify === 'object' && Array.isArray(h.verify.reasons) && h.verify.reasons.length > 0) {
    errors.push('host-verify-reasons-present');
  }
  const wsb = parseWsbXmlFlags(xml.text);
  if (!wsb.allDisabled) errors.push('wsb-xml-security-flags-not-all-disable');

  // Host-recorded process/input/cleanup facts from the real run_sandbox_session producer.
  if (h.inputUnchanged !== true) errors.push('host-inputUnchanged-not-true');
  if (!isPlainObject(h.verify) || h.verify.ok !== true) errors.push('host-verify-not-ok');
  if (!(isWholeNumber(h.launcherPid) && h.launcherPid > 0)) errors.push('host-launcher-pid-missing-or-invalid');
  if (!(isWholeNumber(h.launcherExitCode) && h.launcherExitCode === 0)) errors.push('host-launcher-exit-not-zero-integer');
  if (!Array.isArray(h.clientPidsAfterWait)) errors.push('host-clientPidsAfterWait-not-array');
  else if (h.clientPidsAfterWait.length !== 0) errors.push('host-client-processes-remain');
  if (h.automaticCleanup !== true) errors.push('host-automaticCleanup-not-true');
  if (h.cleanupStatus !== 'auto-cleaned') errors.push('host-cleanupStatus-not-auto-cleaned');
  if (!isPlainObject(h.scratchCleanup) || h.scratchCleanup.cleaned !== true || h.scratchCleanup.reason !== 'ok') {
    errors.push('host-scratchCleanup-invalid');
  } else {
    if (Object.prototype.hasOwnProperty.call(h.scratchCleanup, 'receiptMode') && h.scratchCleanup.receiptMode !== 'auto') errors.push('host-scratchCleanup-receiptMode-not-auto');
    if (Object.prototype.hasOwnProperty.call(h.scratchCleanup, 'receiptSha256') && !(typeof h.scratchCleanup.receiptSha256 === 'string' && HEX64.test(h.scratchCleanup.receiptSha256))) {
      errors.push('host-scratchCleanup-receiptSha256-invalid');
    }
  }
  if (h.lateResultObserved === true) errors.push('host-late-result-observed');

  // Actual timestamps only: host.startedUtc is the observation capturedAt; no meta.createdUtc fallback.
  const metaCreatedMs = parseIsoUtc(m.createdUtc);
  if (metaCreatedMs === null) errors.push(m.createdUtc === undefined ? 'meta-createdUtc-missing' : 'meta-createdUtc-invalid');
  const hostStartedMs = parseIsoUtc(h.startedUtc);
  if (hostStartedMs === null) errors.push(h.startedUtc === undefined ? 'host-startedUtc-missing' : 'host-startedUtc-invalid');
  const hostEndedMs = parseIsoUtc(h.endedUtc);
  if (hostEndedMs === null) errors.push(h.endedUtc === undefined ? 'host-endedUtc-missing' : 'host-endedUtc-invalid');
  const outerCapturedMs = parseIsoUtc(o.capturedAt);
  if (outerCapturedMs === null) errors.push(o.capturedAt === undefined ? 'outer-capturedAt-missing' : 'outer-capturedAt-invalid');

  const freshness = (ms, label) => {
    if (ms === null) return;
    const ageMs = nowMs - ms;
    if (ageMs < -CLOCK_SKEW_MS) errors.push(`${label}-in-future`);
    else if (ageMs > maxAgeMinutes * 60 * 1000) errors.push(`${label}-stale`);
  };
  freshness(hostStartedMs, 'host-capturedAt');
  freshness(outerCapturedMs, 'outer-capturedAt');

  if (hostStartedMs !== null && hostEndedMs !== null && hostEndedMs < hostStartedMs) errors.push('host-ended-before-started');
  if (metaCreatedMs !== null && hostStartedMs !== null && metaCreatedMs > hostStartedMs + CLOCK_SKEW_MS) errors.push('host-started-before-meta-created');
  if (outerCapturedMs !== null) {
    if (metaCreatedMs !== null && outerCapturedMs < metaCreatedMs - CLOCK_SKEW_MS) errors.push('outer-capturedAt-before-meta-created');
    if (hostEndedMs !== null && outerCapturedMs > hostEndedMs + CLOCK_SKEW_MS) errors.push('outer-capturedAt-after-host-ended');
  }

  // Guest originals carrying the per-batch challenge (snapshots carry only id + capturedAtUtc).
  // The host/meta challenge must equal these same-batch guest originals, not merely be self-consistent.
  const guestBinding = {
    startedSha256: null,
    resultSha256: null,
    runtimeSha256: null,
    startedStartedUtc: null,
    resultStartedUtc: null,
    resultEndedUtc: null,
    resultEndedMs: null,
  };
  const bindGuest = (name, fn) => {
    try {
      const g = readRegularOriginal(root, name, fsOps);
      const obj = parseJsonOriginal(g);
      guestBinding[fn.key] = g.sha256;
      fn.check(obj, guestBinding);
    } catch (e) {
      errors.push(`guest-${fn.tag}-missing-or-invalid:${e.message}`);
    }
  };
  bindGuest('started.json', {
    tag: 'started', key: 'startedSha256',
    check(g, gb) {
      if (g.schema !== 'r15wsb1-started/1') errors.push('guest-started-schema-invalid');
      if (g.id !== runId) errors.push('guest-started-runId-mismatch');
      if (g.challenge !== challenge) errors.push('guest-started-challenge-mismatch');
      if (g.mode !== mode) errors.push('guest-started-mode-mismatch');
      if (g.guestUser !== 'WDAGUtilityAccount') errors.push('guest-started-guestUser-invalid');
      const ms = parseIsoUtc(g.startedUtc);
      if (ms === null) errors.push('guest-started-startedUtc-invalid');
      else {
        gb.startedStartedUtc = g.startedUtc;
        if (hostStartedMs !== null && ms < hostStartedMs - CLOCK_SKEW_MS) errors.push('guest-started-before-host-started');
        if (hostEndedMs !== null && ms > hostEndedMs + CLOCK_SKEW_MS) errors.push('guest-started-after-host-ended');
      }
    },
  });
  bindGuest('result.json', {
    tag: 'result', key: 'resultSha256',
    check(g, gb) {
      if (g.schema !== 'r15wsb1-guest-result/1') errors.push('guest-result-schema-invalid');
      if (g.id !== runId) errors.push('guest-result-runId-mismatch');
      if (g.challenge !== challenge) errors.push('guest-result-challenge-mismatch');
      if (g.mode !== mode) errors.push('guest-result-mode-mismatch');
      if (g.ok !== true || g.stage !== 'done') errors.push('guest-result-not-ok');
      const startedMs = parseIsoUtc(g.startedUtc);
      if (startedMs === null) errors.push('guest-result-startedUtc-invalid');
      else if (hostStartedMs !== null && startedMs < hostStartedMs - CLOCK_SKEW_MS) errors.push('guest-result-started-before-host-started');
      const endedMs = parseIsoUtc(g.endedUtc);
      if (endedMs === null) errors.push('guest-result-endedUtc-invalid');
      else {
        gb.resultStartedUtc = g.startedUtc;
        gb.resultEndedUtc = g.endedUtc;
        gb.resultEndedMs = endedMs;
        if (startedMs !== null && endedMs < startedMs) errors.push('guest-result-ended-before-started');
        if (hostEndedMs !== null && endedMs > hostEndedMs + CLOCK_SKEW_MS) errors.push('guest-result-ended-after-host-ended');
        if (hostEndedMs !== null && hostEndedMs < endedMs - CLOCK_SKEW_MS) errors.push('host-ended-before-guest-result-finished');
      }
    },
  });
  if (mode === 'runtime') {
    bindGuest('runtime.json', {
      tag: 'runtime', key: 'runtimeSha256',
      check(g) {
        if (g.schema !== 'r15wsb2-runtime/2') errors.push('guest-runtime-schema-invalid');
        if (g.id !== runId) errors.push('guest-runtime-runId-mismatch');
        if (g.challenge !== challenge) errors.push('guest-runtime-challenge-mismatch');
      },
    });
  }

  return {
    ok: errors.length === 0,
    errors,
    runId,
    challenge,
    mode,
    configSha256: xmlSha,
    capturedAt: typeof h.startedUtc === 'string' ? h.startedUtc : null,
    hostStartedUtc: typeof h.startedUtc === 'string' ? h.startedUtc : null,
    hostEndedUtc: typeof h.endedUtc === 'string' ? h.endedUtc : null,
    metaCreatedUtc: typeof m.createdUtc === 'string' ? m.createdUtc : null,
    outerCapturedAt: typeof o.capturedAt === 'string' ? o.capturedAt : null,
    hostStartedMs,
    hostEndedMs,
    outerCapturedMs,
    outerEvidence: {
      file: outer.fp,
      sha256: outer.sha256,
      bytes: outer.raw.length,
      capturedAt: typeof o.capturedAt === 'string' ? o.capturedAt : null,
      raw: outer.raw,
      obj: o,
    },
    rawDigests: {
      hostSha256: host.sha256,
      metaSha256: meta.sha256,
      configXmlSha256: xml.sha256,
      outerSha256: outer.sha256,
    },
    guestBinding,
    hostObj: h,
    metaObj: m,
    outerObj: o,
  };
}

// Pure adapter from raw guest snapshot to parseLiveProbeJson input.
// NEVER trusts snapshot.ok, snapshot.dns.classification, or route.isLoopbackIf alone.
function adaptGuestSnapshot(snapshot) {
  invariant(snapshot && snapshot.schema === 'r15wsb1-isolation/1', 'schema');
  invariant(HEX32.test(snapshot.id || ''), 'id');
  invariant(parseIsoUtc(snapshot.capturedAtUtc) !== null, 'capturedAtUtc');
  const dns = snapshot.dns;
  invariant(dns && typeof dns === 'object', 'dns');
  invariant(Array.isArray(snapshot.net) && Array.isArray(snapshot.routes), 'network-arrays');
  invariant(Array.isArray(dns.dotnetRecords) && Array.isArray(dns.systemRecords) && Array.isArray(dns.registryRecords), 'dns-records');
  invariant(['dotnetReadOk', 'systemReadOk', 'registryReadOk'].every((k) => typeof dns[k] === 'boolean'), 'dns-read-flags');
  invariant(typeof snapshot.adapterUpCount === 'number' && typeof snapshot.forwardingCount === 'number', 'counts');
  invariant(snapshot.proxy && typeof snapshot.proxy === 'object' && snapshot.tunnels && typeof snapshot.tunnels === 'object', 'proxy-tunnels');
  const p = snapshot.proxy;
  invariant(typeof p.envProxyCount === 'number' && typeof p.userProxyEnabled === 'boolean' && typeof p.userAutoConfigUrl === 'boolean', 'proxy-fields');
  invariant(typeof p.winhttpDirect === 'boolean' && typeof p.winhttpExitCode === 'number', 'winhttp-fields');
  invariant(typeof snapshot.tunnels.tunnelInterfaceCount === 'number', 'tunnel-count');

  const trio = new Set(SITE_LOCAL_TRIO.map(canonicalDnsAddress));
  const loopbackIp = (s) => s === '127.0.0.1' || s === '::1';
  const loopNics = snapshot.net.filter((n) => n && n.type === 'Loopback' && n.state === 'Up');
  const ownV4 = new Set(loopNics.map((n) => n.v4Index).filter((n) => Number.isInteger(n) && n > 0));
  const ownV6 = new Set(loopNics.map((n) => n.v6Index).filter((n) => Number.isInteger(n) && n > 0));
  const ownAll = new Set([...ownV4, ...ownV6]);

  const dotnetRecords = dns.dotnetRecords.map((r) => ({ ...r, addresses: Array.isArray(r.addresses) ? [...r.addresses] : r.addresses }));
  const systemRecords = dns.systemRecords.map((r) => ({ ...r, addresses: Array.isArray(r.addresses) ? [...r.addresses] : r.addresses }));
  const registryRecords = dns.registryRecords.map((r) => ({ ...r, addresses: Array.isArray(r.addresses) ? [...r.addresses] : r.addresses }));
  const allDns = [...dotnetRecords, ...systemRecords].flatMap((r) => (Array.isArray(r.addresses) ? r.addresses : []));
  const nonLoopbackDnsServers = [...new Set(allDns.map((a) => String(a).trim()).filter((a) => {
    const c = canonicalDnsAddress(a);
    return !loopbackIp(c) && !trio.has(c);
  }))];

  // Validate every route by family, dynamic loopback ifIndex, allowed prefix, and local nextHop (when present).
  const routeCheck = (r) => {
    if (!r || typeof r !== 'object') return false;
    if (typeof r.family !== 'string' || typeof r.prefix !== 'string') return false;
    const expectedOwners = r.family === 'IPv4' ? ownV4 : (r.family === 'IPv6' ? ownV6 : null);
    if (!expectedOwners || !expectedOwners.has(r.ifIndex)) return false;
    if (!ALLOWED_ROUTE_PREFIXES.has(r.prefix)) return false;
    if (r.nextHop !== undefined && r.nextHop !== null && !LOCAL_NEXT_HOPS.has(String(r.nextHop).trim())) return false;
    if (r.isLoopbackIf !== true || r.isLocalNextHop !== true) return false;
    return true;
  };
  const unsafeRoutes = snapshot.routes.filter((r) => !routeCheck(r));
  const safeRoutes = snapshot.routes.length > 0 && unsafeRoutes.length === 0;
  const v4 = unsafeRoutes.filter((r) => r && r.family === 'IPv4').map((r) => `${r.prefix}->if${r.ifIndex}`);
  const v6 = unsafeRoutes.filter((r) => r && r.family === 'IPv6').map((r) => `${r.prefix}->if${r.ifIndex}`);
  const adapters = snapshot.net.filter((n) => n.type !== 'Loopback' && n.state === 'Up').map((n) => `${n.type}:${n.v4Index}:${n.v6Index}`);
  while (adapters.length < snapshot.adapterUpCount) adapters.push(`normalized-adapter-count:${snapshot.adapterUpCount}`);
  const tunnels = [];
  while (tunnels.length < snapshot.tunnels.tunnelInterfaceCount) tunnels.push(`normalized-tunnel-count:${snapshot.tunnels.tunnelInterfaceCount}`);

  // Route safety accepts both valid empty DNS and exact site-local trio without route to trio.
  const trioReachable = dns.hasRouteToSiteLocalTrio !== false || !safeRoutes;
  const routesOk = safeRoutes && dns.hasRouteToSiteLocalTrio === false;
  const adaptersOk = ownV4.size > 0 && ownV6.size > 0
    && snapshot.net.length === 1
    && snapshot.net[0].type === 'Loopback'
    && snapshot.net[0].state === 'Up'
    && snapshot.net[0].nonLoopbackUnicastCount === 0
    && snapshot.net[0].gatewayCount === 0
    && snapshot.nonLoopbackLinks === 0
    && snapshot.activeNonLoopbackIps === 0
    && adapters.length === 0
    && tunnels.length === 0;

  return {
    schema: 'r15wsb1-to-notifier-observation/2',
    id: snapshot.id,
    phase: snapshot.phase,
    capturedAtUtc: snapshot.capturedAtUtc,
    loopbackUp: loopNics.length === 1,
    activeNonLoopbackAdapters: adapters,
    defaultRoutesV4: v4,
    defaultRoutesV6: v6,
    nonLoopbackDnsServers,
    activeTunnelsOrVpns: tunnels,
    proxyEnabled: p.envProxyCount > 0 || p.userProxyEnabled || p.userAutoConfigUrl,
    winHttpProxy: p.winhttpDirect && p.winhttpExitCode === 0 ? 'direct' : 'configured-or-unknown',
    forwardingEnabled: snapshot.forwardingCount > 0,
    dnsIsolation: {
      schema: 'r15-dns-isolation/1',
      dotnet: { ok: dns.dotnetReadOk, records: dotnetRecords },
      system: { ok: dns.systemReadOk, records: systemRecords },
      registry: { ok: dns.registryReadOk, records: registryRecords },
      routes: { ok: routesOk, trioReachable, allRoutesSafe: safeRoutes, count: snapshot.routes.length },
      adapters: {
        ok: adaptersOk,
        loopbackIndices: [...ownAll],
        activeLoopbackCount: loopNics.length,
        activeNonLoopbackCount: adapters.length,
        activeTunnelsOrVpns: tunnels,
      },
    },
  };
}

function evaluateSameBatchArchive(archiveDir, {
  nowMs = Date.now(),
  maxAgeMinutes = 120,
  fsOps = fs,
  expectedRunId = null,
  expectedChallenge = null,
} = {}) {
  const root = path.resolve(archiveDir);
  const outerCheck = validateSameBatchOuterEvidence(root, {
    nowMs, maxAgeMinutes, fsOps, expectedRunId, expectedChallenge,
  });
  if (!outerCheck.ok) {
    return {
      schema: 'r15wsb1-to-notifier-result/2',
      ok: false,
      stage: 'outer-evidence',
      errors: outerCheck.errors,
      observations: [],
    };
  }
  const {
    runId, challenge, mode, configSha256, capturedAt,
    hostStartedMs, hostEndedMs, outerEvidence, guestBinding, rawDigests,
  } = outerCheck;
  const requiredPhases = mode === 'runtime'
    ? [['initial', 'network-initial.json'], ['pre-second-launch', 'network-pre-second-launch.json'], ['final', 'network-final.json']]
    : [['initial', 'network-initial.json'], ['final', 'network-final.json']];
  const outerFile = outerEvidence.file;
  const outerRaw = outerEvidence.raw;
  const outerSha = outerEvidence.sha256;
  // Pin the gate to the actual original bytes just read and validated (no synthesized outer document).
  const pinnedOuterFs = {
    lstatSync: (p) => {
      if (path.resolve(p) !== path.resolve(outerFile)) throw new Error('outer-path-unexpected');
      return fsOps.lstatSync(p);
    },
    readFileSync: (p) => {
      if (path.resolve(p) !== path.resolve(outerFile)) throw new Error('outer-path-unexpected');
      return outerRaw;
    },
  };
  const observations = [];
  const errors = [];
  let prevTs = null;
  let finalMs = null;
  for (const [phase, fname] of requiredPhases) {
    const fp = path.join(root, fname);
    if (!fsOps.existsSync(fp)) {
      errors.push(`missing-required-phase:${phase}`);
      continue;
    }
    let rawBuf;
    try { rawBuf = Buffer.from(fsOps.readFileSync(fp)); } catch (e) { errors.push(`phase-unreadable:${phase}`); continue; }
    const rawText = rawBuf.toString('utf8');
    let snapshot;
    try { snapshot = JSON.parse(rawText); } catch (e) { errors.push(`invalid-json:${phase}`); continue; }
    if (!isPlainObject(snapshot)) { errors.push(`phase-not-object:${phase}`); continue; }
    if (snapshot.id !== runId) errors.push(`phase-runId-mismatch:${phase}`);
    if (snapshot.phase !== phase) errors.push(`phase-label-mismatch:${phase}`);
    const tsPresent = typeof snapshot.capturedAtUtc === 'string' && snapshot.capturedAtUtc.trim() !== '';
    const snapMs = parseIsoUtc(snapshot.capturedAtUtc);
    if (!tsPresent) errors.push(`phase-capturedAt-missing:${phase}`);
    else if (snapMs === null) errors.push(`phase-capturedAt-invalid:${phase}`);
    if (snapMs !== null) {
      if (prevTs !== null && snapMs < prevTs) errors.push(`phase-time-out-of-order:${phase}`);
      prevTs = snapMs;
      if (phase === 'final') finalMs = snapMs;
      if (hostStartedMs !== null && snapMs < hostStartedMs - CLOCK_SKEW_MS) errors.push(`phase-capturedAt-before-host-started:${phase}`);
      if (hostEndedMs !== null && snapMs > hostEndedMs + CLOCK_SKEW_MS) errors.push(`phase-capturedAt-after-host-ended:${phase}`);
    }
    let adapted; let live; let gate;
    try {
      adapted = adaptGuestSnapshot(snapshot);
      live = parseLiveProbeJson(JSON.stringify(adapted), snapshot.capturedAtUtc);
      const isoEv = {
        schemaVersion: 2,
        environmentId: runId,
        mode: 'no-external-nic-vm',
        capturedAt,
        userAuthorized: true,
        publicNetworkProbeSent: false,
        outerEvidence: { file: outerFile, sha256: outerSha, capturedAt: outerEvidence.capturedAt },
        network: {
          activeNonLoopbackAdapters: [],
          defaultRoutesV4: [],
          defaultRoutesV6: [],
          nonLoopbackDnsServers: [],
          activeTunnelsOrVpns: [],
          proxyEnabled: false,
          winHttpProxy: 'direct',
          forwardingEnabled: false,
          hostOrLanReachable: false,
        },
        processIsolation: {
          dedicatedTempDirs: true,
          inheritsParentCredentials: false,
          reusesExistingDshService: false,
          systemChannelDisabledPreseeded: true,
          realToastOrAudioAuthorized: false,
        },
      };
      gate = evaluateIsolationGate(isoEv, {
        nowMs,
        maxAgeMinutes,
        liveState: live,
        fsOps: pinnedOuterFs,
      });
      if (!gate.ok) errors.push(`gate-rejected:${phase}:${gate.errors.join(',')}`);
    } catch (e) {
      errors.push(`adapt-or-gate-error:${phase}:${e.message}`);
      gate = { ok: false, errors: [e.message] };
    }
    observations.push({
      name: fname.replace(/\.json$/, ''),
      phase,
      fileSha256: sha(rawBuf),
      capturedAt: typeof snapshot.capturedAtUtc === 'string' ? snapshot.capturedAtUtc : null,
      adapted,
      parsed: live ? { readable: live.readable, error: live.error, dnsIsolation: live.dnsIsolation } : null,
      gate: { ok: gate.ok, errors: gate.errors },
    });
  }

  // Final observation must finish inside the batch lifetime and before the guest result is finalized.
  const resultEndedMs = guestBinding.resultEndedMs;
  if (finalMs !== null && resultEndedMs !== null) {
    if (finalMs > resultEndedMs + CLOCK_SKEW_MS) errors.push('final-observed-after-guest-finished');
  }
  if (finalMs !== null && hostEndedMs !== null && finalMs > hostEndedMs + CLOCK_SKEW_MS) errors.push('final-observed-after-host-ended');

  return {
    schema: 'r15wsb1-to-notifier-result/2',
    ok: errors.length === 0,
    runId,
    challenge,
    mode,
    configSha256,
    capturedAt,
    hostStartedUtc: outerCheck.hostStartedUtc,
    hostEndedUtc: outerCheck.hostEndedUtc,
    outerAttestation: {
      file: path.basename(outerFile),
      sha256: outerSha,
      bytes: outerEvidence.bytes,
      capturedAt: outerEvidence.capturedAt,
      source: outerEvidence.obj.source ?? null,
    },
    outerAttestationSource: 'same-batch-outer-isolation-evidence.json+host.json+run-meta.json+config.xml',
    rawDigests,
    guestBinding,
    errors,
    observations,
  };
}

if (require.main === module) {
  const archive = path.resolve(process.argv[2] || '');
  const argValue = (name) => {
    const prefix = `--${name}=`;
    const hit = process.argv.find((a) => a.startsWith(prefix));
    return hit ? hit.slice(prefix.length) : null;
  };
  const nowArg = argValue('now-ms');
  const nowMs = nowArg !== null ? Number(nowArg) : Date.now();
  const expectedRunId = argValue('expect-run-id');
  const expectedChallenge = argValue('expect-challenge');
  if (process.argv.includes('--validate-only')) {
    const v = validateSameBatchOuterEvidence(archive, { nowMs, expectedRunId, expectedChallenge });
    const printable = { ...v, outerEvidence: v.outerEvidence ? { ...v.outerEvidence } : v.outerEvidence };
    if (printable.outerEvidence) delete printable.outerEvidence.raw;
    process.stdout.write(JSON.stringify(printable, null, 2) + '\n');
    process.exitCode = v.ok ? 0 : 1;
  } else {
    const res = evaluateSameBatchArchive(archive, { nowMs, expectedRunId, expectedChallenge });
    process.stdout.write(JSON.stringify(res, null, 2) + '\n');
    process.exitCode = res.ok ? 0 : 1;
  }
}

module.exports = {
  adaptGuestSnapshot,
  validateSameBatchOuterEvidence,
  evaluateSameBatchArchive,
  OUTER_EVIDENCE_NAME,
};
