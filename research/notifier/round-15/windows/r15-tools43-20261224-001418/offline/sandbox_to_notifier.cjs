'use strict';
// Read-only bridge from archived R15-WSB1 guest observations to the real Notifier parser and gate.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const B = path.resolve(__dirname, '..');
const K = path.join(B, 'notifier/kit');
const sha = (value) => crypto.createHash('sha256').update(value).digest('hex');
const { SITE_LOCAL_TRIO, canonicalDnsAddress } = require(path.join(K, 'lib/isolation-dns-policy.cjs'));
const { parseLiveProbeJson } = require(path.join(K, 'lib/live-isolation-probe.cjs'));
const { evaluateIsolationGate } = require(path.join(K, 'lib/env-and-gate.cjs'));

function invariant(ok, name) {
  if (!ok) throw new Error('sandbox-observation-invalid:' + name);
}

// Adapt only raw guest observations. Success flags and the DNS verdict are left to Notifier.
function adapt(snapshot) {
  invariant(snapshot && snapshot.schema === 'r15wsb1-isolation/1', 'schema');
  invariant(/^[a-f0-9]{32}$/.test(snapshot.id), 'id');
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
  const loopback = (s) => s === '127.0.0.1' || s === '::1';
  const own = new Set(snapshot.net.filter((n) => n.type === 'Loopback' && n.state === 'Up').flatMap((n) => [n.v4Index, n.v6Index]).filter((n) => Number.isInteger(n) && n > 0));
  const dotnetRecords = dns.dotnetRecords.map((r) => ({ ...r, addresses: Array.isArray(r.addresses) ? [...r.addresses] : r.addresses }));
  const systemRecords = dns.systemRecords.map((r) => ({ ...r, addresses: Array.isArray(r.addresses) ? [...r.addresses] : r.addresses }));
  const registryRecords = dns.registryRecords.map((r) => ({ ...r, addresses: Array.isArray(r.addresses) ? [...r.addresses] : r.addresses }));
  const allDns = [...dotnetRecords, ...systemRecords].flatMap((r) => (Array.isArray(r.addresses) ? r.addresses : []));
  const nonLoopbackDnsServers = [...new Set(allDns.map((a) => String(a).trim()).filter((a) => {
    const c = canonicalDnsAddress(a);
    return !loopback(c) && !trio.has(c);
  }))];
  const safeRoutes = snapshot.routes.length > 0 && snapshot.routes.every((r) => typeof r.family === 'string' && typeof r.prefix === 'string' && r.isLoopbackIf === true && r.isLocalNextHop === true);
  const defaultRoutes = snapshot.routes.filter((r) => !(r.isLoopbackIf === true && r.isLocalNextHop === true));
  const v4 = defaultRoutes.filter((r) => r.family === 'IPv4').map((r) => `${r.prefix}->if${r.ifIndex}`);
  const v6 = defaultRoutes.filter((r) => r.family === 'IPv6').map((r) => `${r.prefix}->if${r.ifIndex}`);
  const adapters = snapshot.net.filter((n) => n.type !== 'Loopback' && n.state === 'Up').map((n) => `${n.type}:${n.v4Index}:${n.v6Index}`);
  while (adapters.length < snapshot.adapterUpCount) adapters.push(`normalized-adapter-count:${snapshot.adapterUpCount}`);
  const tunnels = [];
  while (tunnels.length < snapshot.tunnels.tunnelInterfaceCount) tunnels.push(`normalized-tunnel-count:${snapshot.tunnels.tunnelInterfaceCount}`);
  const raw = {
    schema: 'r15wsb1-to-notifier-observation/1',
    capturedAtUtc: snapshot.capturedAtUtc,
    loopbackUp: snapshot.net.some((n) => n.type === 'Loopback' && n.state === 'Up'),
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
      routes: { ok: safeRoutes && dns.hasRouteToSiteLocalTrio === false && dns.classification === 'site-local-trio-no-route', trioReachable: dns.hasRouteToSiteLocalTrio !== false || defaultRoutes.length > 0, allRoutesSafe: safeRoutes, count: snapshot.routes.length },
      adapters: { ok: own.size > 0 && snapshot.net.every((n) => n.type === 'Loopback') && snapshot.nonLoopbackLinks === 0 && snapshot.activeNonLoopbackIps === 0, loopbackIndices: [...own], activeLoopbackCount: snapshot.net.filter((n) => n.type === 'Loopback' && n.state === 'Up').length, activeNonLoopbackCount: adapters.length, activeTunnelsOrVpns: tunnels },
    },
  };
  return raw;
}

const src = fs.readFileSync(path.join(K, 'selftest/run-selftest.cjs'), 'utf8');
const start = src.indexOf('  const nowIso =', src.indexOf('function buildVirtualResultDir('));
const end = src.indexOf('  const obs = opts.observations', start);
const fixture = vm.compileFunction(src.slice(start, end) + 'return {isoEv,outerRaw}', ['sha256Buffer'])(sha);

// The outer VM/process attestation is deliberately a selftest fixture, not a sandbox claim.
// Only the DNS observation and gate decision come from the archived guest evidence.
function gateAt(timestamp, liveState) {
  const iso = JSON.parse(JSON.stringify(fixture.isoEv));
  const outer = JSON.parse(fixture.outerRaw);
  iso.capturedAt = timestamp;
  outer.capturedAt = timestamp;
  const outerRaw = JSON.stringify(outer, null, 2) + '\n';
  iso.outerEvidence.sha256 = sha(outerRaw);
  iso.outerEvidence.capturedAt = timestamp;
  return evaluateIsolationGate(iso, {
    nowMs: Date.parse(timestamp),
    liveState,
    fsOps: { lstatSync: () => ({ isFile: () => true, isSymbolicLink: () => false }), readFileSync: () => outerRaw },
  });
}

const archive = path.resolve(process.argv[2]);
const names = ['network-initial', 'network-final'];
if (process.argv[3]) names.push(process.argv[3]);
const observations = [];
for (const name of names) {
  const file = path.join(archive, name + '.json');
  if (!fs.existsSync(file)) {
    if (name !== 'network-final') throw new Error('missing-observation:' + name);
    continue;
  }
  const rawText = fs.readFileSync(file, 'utf8');
  const snapshot = JSON.parse(rawText);
  const adapted = adapt(snapshot);
  const adaptedText = JSON.stringify(adapted);
  const capturedAt = snapshot.capturedAtUtc;
  const live = parseLiveProbeJson(adaptedText, capturedAt);
  const gate = gateAt(capturedAt, live);
  const control = gateAt(capturedAt, { ...live, dnsIsolation: adapted.dnsIsolation });
  observations.push({ name, fileSha256: sha(rawText), capturedAt, adapted, parsed: { readable: live.readable, error: live.error, dnsIsolation: live.dnsIsolation, reportedDnsServers: live.reportedDnsServers, hostOrLanReachable: live.hostOrLanReachable }, gate: { ok: gate.ok, errors: gate.errors, liveSummary: gate.liveSummary }, control: { ok: control.ok, errors: control.errors } });
}
const output = { schema: 'r15wsb1-to-notifier-result/1', mode: 'sandbox-observation-through-real-parser-and-gate', archive, observations, boundary: { rawGuestFilesReadOnly: true, verdictSource: 'notifier parseLiveProbeJson + evaluateIsolationGate', outerAttestation: 'selftest fixture rebound to observation timestamp; not proof of VM outer configuration', adapter: 'reads raw records/read-success booleans; never reads snapshot.ok/classification as a success flag' } };
process.stdout.write(JSON.stringify(output, null, 2) + '\n');
