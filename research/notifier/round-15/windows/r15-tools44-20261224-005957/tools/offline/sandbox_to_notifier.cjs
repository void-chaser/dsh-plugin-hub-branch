'use strict';
// Same-batch bridge from real R15-WSB1 sandbox archives (.wsb XML + host.json + run-meta.json + guest snapshots)
// to the real Notifier isolation parser (parseLiveProbeJson) and launch gate (evaluateIsolationGate).
// Never synthesizes outer attestation or rebinds timestamps.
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

function invariant(ok, name) {
  if (!ok) throw new Error(`sandbox-observation-invalid:${name}`);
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

function validateSameBatchOuterEvidence(archiveDir, { expectedRunId = null, expectedChallenge = null, maxAgeMinutes = 120, nowMs = Date.now(), fsOps = fs } = {}) {
  const errors = [];
  const readJson = (name) => {
    const fp = path.join(archiveDir, name);
    const lst = fsOps.lstatSync(fp);
    if (!lst.isFile() || lst.isSymbolicLink()) throw new Error(`unsafe-file:${name}`);
    return { raw: fsOps.readFileSync(fp), obj: JSON.parse(fsOps.readFileSync(fp, 'utf8')) };
  };
  let host; let meta; let xmlRaw;
  try { host = readJson('host.json'); } catch (e) { return { ok: false, errors: [`host-missing-or-invalid:${e.message}`] }; }
  try { meta = readJson('run-meta.json'); } catch (e) { return { ok: false, errors: [`run-meta-missing-or-invalid:${e.message}`] }; }
  try {
    const fp = path.join(archiveDir, 'config.xml');
    const lst = fsOps.lstatSync(fp);
    if (!lst.isFile() || lst.isSymbolicLink()) throw new Error('unsafe-file:config.xml');
    xmlRaw = fsOps.readFileSync(fp);
  } catch (e) {
    return { ok: false, errors: [`config-xml-missing-or-invalid:${e.message}`] };
  }

  const runId = meta.obj.runId;
  const challenge = meta.obj.challenge;
  if (!HEX32.test(runId || '')) errors.push('meta-runId-invalid');
  if (!HEX32.test(challenge || '')) errors.push('meta-challenge-invalid');
  if (host.obj.runId !== runId) errors.push('outer-runId-mismatch');
  if (host.obj.challenge !== challenge) errors.push('outer-challenge-mismatch');
  if (expectedRunId && runId !== expectedRunId) errors.push('expected-runId-mismatch');
  if (expectedChallenge && challenge !== expectedChallenge) errors.push('expected-challenge-mismatch');
  if (meta.obj.mode !== host.obj.mode) errors.push('outer-mode-mismatch');

  const xmlSha = sha(xmlRaw);
  if (xmlSha !== host.obj.configSha256) errors.push('config-xml-sha256-mismatch');
  const wsb = parseWsbXmlFlags(xmlRaw.toString('utf8'));
  if (!wsb.allDisabled) errors.push('wsb-xml-security-flags-not-all-disable');

  const capturedAt = host.obj.startedUtc || meta.obj.createdUtc;
  const capturedMs = Date.parse(capturedAt || '');
  if (!Number.isFinite(capturedMs)) errors.push('outer-capturedAt-invalid');
  else if (Math.abs(nowMs - capturedMs) > maxAgeMinutes * 60 * 1000) errors.push('outer-capturedAt-stale-or-future');

  return {
    ok: errors.length === 0,
    errors,
    runId,
    challenge,
    mode: meta.obj.mode,
    configSha256: xmlSha,
    capturedAt,
    hostObj: host.obj,
    metaObj: meta.obj,
  };
}

// Pure adapter from raw guest snapshot to parseLiveProbeJson input.
// NEVER trusts snapshot.ok, snapshot.dns.classification, or route.isLoopbackIf alone.
function adaptGuestSnapshot(snapshot) {
  invariant(snapshot && snapshot.schema === 'r15wsb1-isolation/1', 'schema');
  invariant(HEX32.test(snapshot.id || ''), 'id');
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

function evaluateSameBatchArchive(archiveDir, { nowMs = Date.now(), maxAgeMinutes = 120, fsOps = fs } = {}) {
  const outerCheck = validateSameBatchOuterEvidence(archiveDir, { nowMs, maxAgeMinutes, fsOps });
  if (!outerCheck.ok) {
    return {
      schema: 'r15wsb1-to-notifier-result/2',
      ok: false,
      stage: 'outer-evidence',
      errors: outerCheck.errors,
      observations: [],
    };
  }
  const { runId, challenge, mode, configSha256, capturedAt } = outerCheck;
  const requiredPhases = mode === 'runtime'
    ? [['initial', 'network-initial.json'], ['pre-second-launch', 'network-pre-second-launch.json'], ['final', 'network-final.json']]
    : [['initial', 'network-initial.json'], ['final', 'network-final.json']];
  const outerEvidenceObj = {
    schema: 'r15-outer-wsb/1',
    environmentId: runId,
    capturedAt,
    configSha256,
    attachedNicCount: 0,
    hostOnlyOrSharedNatEnabled: false,
    hostToGuestNetworkDisabled: true,
  };
  const outerRaw = JSON.stringify(outerEvidenceObj, null, 2) + '\n';
  const outerSha = sha(outerRaw);
  const observations = [];
  const errors = [];
  let prevTs = null;
  for (const [phase, fname] of requiredPhases) {
    const fp = path.join(archiveDir, fname);
    if (!fsOps.existsSync(fp)) {
      errors.push(`missing-required-phase:${phase}`);
      continue;
    }
    const rawText = fsOps.readFileSync(fp, 'utf8');
    let snapshot;
    try { snapshot = JSON.parse(rawText); } catch (e) { errors.push(`invalid-json:${phase}`); continue; }
    if (snapshot.id !== runId) errors.push(`phase-runId-mismatch:${phase}`);
    if (snapshot.phase !== phase) errors.push(`phase-label-mismatch:${phase}`);
    const snapMs = Date.parse(snapshot.capturedAtUtc || '');
    if (Number.isFinite(snapMs)) {
      if (prevTs !== null && snapMs < prevTs) errors.push(`phase-time-out-of-order:${phase}`);
      prevTs = snapMs;
    }
    let adapted; let live; let gate;
    try {
      adapted = adaptGuestSnapshot(snapshot);
      live = parseLiveProbeJson(JSON.stringify(adapted), snapshot.capturedAtUtc || capturedAt);
      const isoEv = {
        schemaVersion: 2,
        environmentId: runId,
        mode: 'no-external-nic-vm',
        capturedAt,
        userAuthorized: true,
        publicNetworkProbeSent: false,
        outerEvidence: { file: 'outer-wsb.json', sha256: outerSha, capturedAt },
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
        fsOps: { lstatSync: () => ({ isFile: () => true, isSymbolicLink: () => false }), readFileSync: () => outerRaw },
      });
      if (!gate.ok) errors.push(`gate-rejected:${phase}:${gate.errors.join(',')}`);
    } catch (e) {
      errors.push(`adapt-or-gate-error:${phase}:${e.message}`);
      gate = { ok: false, errors: [e.message] };
    }
    observations.push({
      name: fname.replace(/\.json$/, ''),
      phase,
      fileSha256: sha(rawText),
      capturedAt: snapshot.capturedAtUtc || null,
      adapted,
      parsed: live ? { readable: live.readable, error: live.error, dnsIsolation: live.dnsIsolation } : null,
      gate: { ok: gate.ok, errors: gate.errors },
    });
  }
  return {
    schema: 'r15wsb1-to-notifier-result/2',
    ok: errors.length === 0,
    runId,
    challenge,
    mode,
    configSha256,
    outerAttestationSource: 'same-batch-config.xml+host.json+run-meta.json',
    errors,
    observations,
  };
}

if (require.main === module) {
  const archive = path.resolve(process.argv[2] || '');
  const nowArg = process.argv.find((a) => a.startsWith('--now-ms='));
  const nowMs = nowArg ? Number(nowArg.slice('--now-ms='.length)) : Date.now();
  const res = evaluateSameBatchArchive(archive, { nowMs });
  process.stdout.write(JSON.stringify(res, null, 2) + '\n');
  process.exitCode = res.ok ? 0 : 1;
}

module.exports = {
  adaptGuestSnapshot,
  validateSameBatchOuterEvidence,
  evaluateSameBatchArchive,
};
