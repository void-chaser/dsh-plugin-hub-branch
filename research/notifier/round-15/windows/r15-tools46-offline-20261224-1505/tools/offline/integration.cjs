'use strict';
// Offline interface integration for R15-Tools 40.1. Pure synthetic data; never launches
// Windows Sandbox, DSH, Edge, or any network service. Run with Node --permission.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const KIT = path.resolve(__dirname, '..', 'notifier', 'kit');
const C = require(path.join(KIT, 'lib', 'constants.cjs'));
const { evaluateDnsIsolation } = require(path.join(KIT, 'lib', 'isolation-dns-policy.cjs'));
const { collectWindowsLiveIsolationState, parseLiveProbeJson } = require(path.join(KIT, 'lib', 'live-isolation-probe.cjs'));
const cdp = require(path.join(KIT, 'lib', 'cdp.cjs'));
const orch = require(path.join(KIT, 'lib', 'orchestrator.cjs'));
const { readTgzBuffer } = require(path.join(KIT, 'lib', 'tar-pure.cjs'));
const { sha256Buffer } = require(path.join(KIT, 'lib', 'manifest.cjs'));
const TGZ = path.join(KIT, C.TGZ_REL_PATH);

const TRIO = ['fec0:0:0:ffff::1', 'fec0:0:0:ffff::2', 'fec0:0:0:ffff::3'];
const clone = (x) => JSON.parse(JSON.stringify(x));

function captureProbeScript() {
  let captured = null;
  const result = collectWindowsLiveIsolationState({
    sourceEnv: { SystemRoot: 'C:\\Windows', WINDIR: 'C:\\Windows' },
    runtimeRoot: 'C:\\offline-runtime', cwd: 'C:\\offline-cwd',
    nowFn: () => Date.UTC(2026, 11, 23),
    spawnSyncFn(file, args, options) {
      captured = { file, args: Array.from(args), options };
      return { status: 0, stdout: '{}', stderr: '' };
    },
  });
  if (!captured || captured.args.length !== 4 || captured.args[2] !== '-Command' || typeof captured.args[3] !== 'string') {
    throw new Error('probe-spawn-not-intercepted');
  }
  return { captured, result };
}

function probeScriptShape() {
  const { captured } = captureProbeScript();
  const script = captured.args[3];
  const checks = {
    spawnInterceptedNoNewProcess: captured.args[2] === '-Command',
    noInvalidSupportsCall: !script.includes('Supports(') && !/\.Supports\s*\(/.test(script),
    readsIpv4AndIpv6Properties: script.includes('GetIPv4Properties().Index') && script.includes('GetIPv6Properties().Index'),
    serializationDepth: /ConvertTo-Json\s+-Depth\s+10\s+-Compress/.test(script),
    externalDnsSummaryUsesObservedValue: /\$nonLoopbackDnsServers=\$dns/.test(script.replace(/\s+/g, '')) || !script.includes('$nonLoopbackDnsServers='),
    activeLoopbackCountFromRecords: script.includes('activeLoopbackCount = @($activeLoopbacks).Count'),
    noHardcodedEmptyDnsSummary: !/\$dns\s*=\s*@\(\)\s*;?\s*\$dnsIsolation/.test(script),
  };
  return { checks, scriptLength: script.length, powershellExe: captured.file };
}

function baseScenario(mode) {
  const addrs = mode === 'trio' ? [...TRIO] : [];
  const cls = mode === 'trio' ? 'site-local-trio-no-route' : 'none';
  const snap = {
    schema: 'r15wsb1-isolation/1', id: 'synthetic-run', phase: 'initial', ok: true, reasons: [], errors: [],
    guestIdentity: { isWdag: true, profileIsWdag: true },
    net: [{ type: 'Loopback', state: 'Up', v4Index: 200, v6Index: 200, nonLoopbackUnicastCount: 0, gatewayCount: 0, dns: [...addrs] }],
    routes: [
      { family: 'IPv4', ifIndex: 200, isLoopbackIf: true, isLocalNextHop: true, prefix: '127.0.0.0/8' },
      { family: 'IPv6', ifIndex: 200, isLoopbackIf: true, isLocalNextHop: true, prefix: '::1/128' },
    ],
    dns: {
      dotnetAddresses: [...addrs], systemAddresses: [...addrs],
      dotnetRecords: [{ interfaceIndex: 200, interfaceType: 'Loopback', state: 'Up', addresses: [...addrs] }],
      systemRecords: [{ interfaceIndex: 200, addresses: [...addrs] }],
      registryRecords: mode === 'trio' ? [{ source: 'manual', addresses: addrs.map((x) => x.toUpperCase()) }] : [],
      dotnetReadOk: true, systemReadOk: true, registryReadOk: true, sourcesMatch: true,
      classification: cls, hasRouteToSiteLocalTrio: false, externalRegistryCount: 0, legacyR15a4Compatible: mode === 'none',
    },
    activeNonLoopbackIps: 0, nonLoopbackLinks: 0, adapterUpCount: 0, forwardingCount: 0,
    proxy: { envProxyCount: 0, userProxyEnabled: false, userAutoConfigUrl: false, winhttpExitCode: 0, winhttpDirect: true },
    tunnels: { tunnelInterfaceCount: 0 },
  };
  return { snap, neutral: { routesSafe: true, trioReachable: false, activeLoopbackCount: 1, activeLoopbackIndices: [200], activeNonLoopbackCount: 0, activeTunnels: [], readsOk: { dotnet: true, system: true, registry: true, routes: true, adapters: true } } };
}

function toNotifierEvidence(scenario) {
  const s = scenario.snap; const n = scenario.neutral; const d = s.dns;
  return {
    schema: 'r15-dns-isolation/1',
    dotnet: { ok: d.dotnetReadOk && n.readsOk.dotnet, records: clone(d.dotnetRecords) },
    system: { ok: d.systemReadOk && n.readsOk.system, records: clone(d.systemRecords) },
    registry: { ok: d.registryReadOk && n.readsOk.registry, records: clone(d.registryRecords) },
    routes: { ok: n.readsOk.routes, allRoutesSafe: n.routesSafe, trioReachable: n.trioReachable, count: s.routes.length },
    adapters: { ok: n.readsOk.adapters, loopbackIndices: [...n.activeLoopbackIndices], activeLoopbackCount: n.activeLoopbackCount, activeNonLoopbackCount: n.activeNonLoopbackCount, activeTunnelsOrVpns: [...n.activeTunnels] },
  };
}

function buildDnsCases() {
  const cases = [];
  const add = (name, expectedOk, mutate) => {
    const scenario = baseScenario(name.startsWith('empty') ? 'none' : 'trio');
    mutate(scenario.snap, scenario.neutral);
    cases.push({ name, expectedOk, snapshot: scenario.snap, notifierEvidence: toNotifierEvidence(scenario) });
  };
  add('empty_dns_loopback_only', true, () => {});
  add('trio_valid', true, () => {});
  add('trio_uppercase_registry_records', true, (s) => { s.dns.registryRecords[0].addresses = s.dns.registryRecords[0].addresses.map((x) => `[${x.toUpperCase()}]`); });
  add('trio_single_address_only', false, (s) => { s.dns.dotnetRecords[0].addresses = [TRIO[0]]; s.dns.systemRecords[0].addresses = [TRIO[0]]; s.dns.dotnetAddresses = [TRIO[0]]; s.dns.systemAddresses = [TRIO[0]]; s.net[0].dns = [TRIO[0]]; s.dns.classification = 'unknown-or-mismatch'; });
  add('trio_two_of_three_addresses', false, (s) => { const x = TRIO.slice(0, 2); s.dns.dotnetRecords[0].addresses = [...x]; s.dns.systemRecords[0].addresses = [...x]; s.dns.dotnetAddresses = [...x]; s.dns.systemAddresses = [...x]; s.net[0].dns = [...x]; s.dns.registryRecords = []; s.dns.classification = 'unknown-or-mismatch'; });
  add('trio_external_manual_registry', false, (s) => { s.dns.registryRecords.push({ source: 'manual', addresses: ['8.8.8.8'] }); });
  add('trio_registry_external_without_raw_records', false, (s) => { s.dns.registryRecords = [{ source: 'dhcp', addresses: ['8.8.8.8'] }]; });
  add('trio_dotnet_wrong_interface', false, (s) => { s.dns.dotnetRecords[0].interfaceIndex = 999; });
  add('trio_system_wrong_interface', false, (s) => { s.dns.systemRecords[0].interfaceIndex = 999; });
  add('trio_both_wrong_interface', false, (s) => { s.dns.dotnetRecords[0].interfaceIndex = 999; s.dns.systemRecords[0].interfaceIndex = 999; });
  add('trio_dotnet_record_not_loopback', false, (s) => { s.dns.dotnetRecords[0].interfaceType = 'Ethernet'; });
  add('trio_dotnet_record_not_active', false, (s) => { s.dns.dotnetRecords[0].state = 'Disconnected'; });
  add('trio_dotnet_read_error', false, (s) => { s.dns.dotnetReadOk = false; });
  add('trio_system_read_error', false, (s) => { s.dns.systemReadOk = false; });
  add('trio_registry_read_error', false, (s) => { s.dns.registryReadOk = false; });
  add('trio_dns_sources_disagree', false, (s) => { s.dns.systemRecords[0].addresses = TRIO.slice(0, 2); s.dns.systemAddresses = TRIO.slice(0, 2); s.dns.sourcesMatch = false; s.dns.classification = 'unknown-or-mismatch'; });
  add('trio_route_non_loopback_ifindex', false, (s, n) => { s.routes[0].ifIndex = 999; s.routes[0].isLoopbackIf = false; n.routesSafe = false; n.trioReachable = true; });
  add('trio_route_unsafe_prefix', false, (s, n) => { s.routes[1].prefix = '::/0'; n.routesSafe = false; n.trioReachable = true; });
  add('trio_routes_empty', false, (s, n) => { s.routes = []; n.routesSafe = false; n.trioReachable = true; });
  add('trio_declared_site_local_reachable', false, (s, n) => { s.dns.hasRouteToSiteLocalTrio = true; n.routesSafe = false; n.trioReachable = true; });
  add('trio_tunnel_present', false, (s, n) => { s.tunnels.tunnelInterfaceCount = 1; n.activeTunnels = ['SyntheticVPN']; });
  add('trio_non_loopback_adapter_present', false, (s, n) => { s.activeNonLoopbackIps = 1; s.nonLoopbackLinks = 1; s.adapterUpCount = 1; s.net[0].nonLoopbackUnicastCount = 1; n.activeNonLoopbackCount = 1; });
  add('empty_dns_with_external_manual_registry', false, (s) => { s.dns.registryRecords = [{ source: 'manual', addresses: ['8.8.8.8'] }]; });
  add('empty_dns_with_registry_only_trio', false, (s) => { s.dns.registryRecords = [{ source: 'manual', addresses: [TRIO[0]] }]; });
  add('empty_dns_with_empty_registry_record', false, (s) => { s.dns.registryRecords = [{ source: 'manual', addresses: [] }]; });
  add('empty_dns_with_unsafe_route', false, (s, n) => { s.routes[0].ifIndex = 999; s.routes[0].isLoopbackIf = false; n.routesSafe = false; n.trioReachable = true; });
  add('empty_dns_with_tunnel', false, (s, n) => { s.tunnels.tunnelInterfaceCount = 1; n.activeTunnels = ['SyntheticVPN']; });
  add('empty_dns_with_non_loopback_adapter', false, (s, n) => { s.activeNonLoopbackIps = 1; s.nonLoopbackLinks = 1; s.adapterUpCount = 1; s.net[0].nonLoopbackUnicastCount = 1; n.activeNonLoopbackCount = 1; });
  return cases;
}

function evaluateDnsOnly() {
  return buildDnsCases().map((c) => {
    const verdict = evaluateDnsIsolation(c.notifierEvidence);
    const accepted = verdict.ok === true && (verdict.mode === 'none' || verdict.mode === 'site-local-trio-no-route');
    return { name: c.name, expectedOk: c.expectedOk, verdict: { ok: verdict.ok, mode: verdict.mode, reasons: verdict.reasons }, pass: accepted === c.expectedOk };
  });
}

function analyzeProbeDirectory(dir) {
  const variants = {};
  for (const [name, file] of Object.entries({ empty: 'probe-empty.json', trio: 'probe-trio.json', single: 'probe-single.json', full3: 'probe-trio-full3.json' })) {
    const raw = fs.readFileSync(path.join(dir, file), 'utf8');
    const d = JSON.parse(raw);
    const parsed = parseLiveProbeJson(raw, '2026-12-23T00:00:00.000Z');
    const nested = d.dnsIsolation;
    const registryRecords = nested.registry.records;
    variants[name] = {
      powershellTopLevelArrays: { dns: Array.isArray(d.nonLoopbackDnsServers), adapters: Array.isArray(d.activeNonLoopbackAdapters), routes4: Array.isArray(d.defaultRoutesV4) },
      powershellNestedArrays: { dotnetAddresses: Array.isArray(nested.dotnet.records[0].addresses), systemAddresses: Array.isArray(nested.system.records[0].addresses), registryRecords: Array.isArray(registryRecords), registryAddresses: registryRecords.length === 0 ? null : Array.isArray(registryRecords[0].addresses), dotnetRecords: Array.isArray(nested.dotnet.records), loopbackIndices: Array.isArray(nested.adapters.loopbackIndices) },
      parsedReadable: parsed.readable === true,
      nonLoopbackDnsServers: parsed.nonLoopbackDnsServers,
      parsedDns: parsed.dnsIsolation ? { ok: parsed.dnsIsolation.ok, mode: parsed.dnsIsolation.mode, reasons: parsed.dnsIsolation.reasons } : null,
      parsedHostOrLanReachable: parsed.hostOrLanReachable,
      actualRecordAddresses: nested.dotnet.records[0].addresses,
      actualRegistryRecordCount: registryRecords.length,
    };
    variants[name].pass = parsed.readable === true && Object.values(variants[name].powershellTopLevelArrays).every(Boolean) && Object.values(variants[name].powershellNestedArrays).every((v) => v === null || v === true) && Array.isArray(d.nonLoopbackDnsServers) && Array.isArray(nested.dotnet.records[0].addresses) && Array.isArray(nested.system.records[0].addresses) && Array.isArray(nested.adapters.loopbackIndices) && JSON.stringify(parsed.nonLoopbackDnsServers) === JSON.stringify(d.nonLoopbackDnsServers) && JSON.stringify(parsed.activeNonLoopbackAdapters) === JSON.stringify(d.activeNonLoopbackAdapters) && parsed.proxyEnabled === false && parsed.winHttpProxy === 'direct' && parsed.forwardingEnabled === false;
  }
  return variants;
}

function sha256(data) { return crypto.createHash('sha256').update(data).digest('hex'); }
function prepareModuleSource(rawBuffer) {
  let source = Buffer.from(rawBuffer).toString('utf8');
  source = source.replace(/(?:\r?\n)?\/\/# sourceURL=([^\r\n]+)(?:\r?\n)?$/, '');
  source = source.replace(/(?:\r?\n)?\/\/# sourceMappingURL=[^\r\n]*(?:\r?\n)?$/, '');
  if (!source.endsWith('\n')) source += '\n';
  return source;
}
function buildCombo({ entries, payloadOrder = entries, raws, rev = 'synthetic-r15' }) {
  const url = `http://127.0.0.1:43123/plugins/??${entries.map((x) => `${x}/client.js`).join(',')}&rev=${rev}`;
  const payload = Buffer.from(payloadOrder.map((x) => `${prepareModuleSource(raws[x])};\n`).join(''), 'utf8');
  const trailer = Buffer.from(`//# sourceMappingURL=??${entries.map((x) => `${x}/client.js.map`).join(',')}&rev=${rev}\n`, 'utf8');
  const body = Buffer.concat([payload, trailer]);
  return { url, status: 200, mimeType: 'text/javascript; charset=utf-8', bodyBase64: body.toString('base64'), bytes: body.length, sha256: sha256(body) };
}
function makeCaptureResource(body) {
  return { url: body.url, status: body.status, mimeType: body.mimeType, bodyBase64: body.bodyBase64, bytes: body.bytes, sha256: body.sha256 };
}

function runCdpTests() {
  const results = [];
  const t = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail });
  const frozenRaw = readTgzBuffer(fs.readFileSync(TGZ)).files.get('package/lib/client.js');
  const frozenDigest = sha256Buffer(frozenRaw);
  t('frozen_package_raw_sha_matches_pinned_constant', frozenDigest === C.EXPECTED_CLIENT_JS_SHA256, { frozenDigest, expected: C.EXPECTED_CLIENT_JS_SHA256, bytes: frozenRaw.length });
  const NOT = '@wingsky-1/dsh-notifier';
  const OTHER = '@synthetic/other-plugin';
  const THIRD = 'plain-third-plugin';
  const raws = {
    [NOT]: frozenRaw,
    [OTHER]: Buffer.from("window.__ModuleLoader__.load({ id: '@synthetic/other-plugin', factory: () => ({ ok: true }) });\n", 'utf8'),
    [THIRD]: Buffer.from("window.__ModuleLoader__.load({ id: 'plain-third-plugin', factory: () => ({ n: 1 }) });\n", 'utf8'),
  };
  const notifierOnly = buildCombo({ entries: [NOT], raws });
  const rSingle = makeCaptureResource(notifierOnly);
  t('real_capture_shape_has_no_self_reported_expected_digest', !Object.keys(rSingle).some((k) => /expected/i.test(k)) && Object.keys(rSingle).length === 6, Object.keys(rSingle));
  const single = cdp.inspectNotifierClientResources([rSingle], frozenRaw);
  t('single_package_resource_verified', single.audit.verified === true && single.matched === rSingle && single.audit.selectedModuleIndex === 0 && single.audit.reasons.length === 0, { audit: { verified: single.audit.verified, reasons: single.audit.reasons, selected: single.audit.selectedModuleIndex } });
  t('single_package_digest_bound_to_frozen', single.audit.resources[0].expectedModuleSha256 === C.EXPECTED_CLIENT_JS_SHA256 && single.audit.resources[0].actualResponseSha256 === sha256(Buffer.from(notifierOnly.bodyBase64, 'base64')), single.audit.resources[0]);

  for (const [label, entries] of [['notifier_first', [NOT, OTHER]], ['notifier_middle', [OTHER, NOT, THIRD]], ['notifier_last', [OTHER, THIRD, NOT]]]) {
    const body = buildCombo({ entries, raws });
    const r = makeCaptureResource(body);
    const out = cdp.inspectNotifierClientResources([r], frozenRaw);
    t(`multi_package_${label}_found_and_audited`, out.audit.verified === true && out.matched === r && out.audit.resources[0].moduleCount === entries.length && out.audit.resources[0].targetIndex === entries.indexOf(NOT) && out.audit.resources[0].moduleRegistrations.every((x) => x.registrations > 0) && out.audit.resources[0].moduleRegistrations.map((x) => x.id).join(',') === entries.join(','), { targetIndex: out.audit.resources[0].targetIndex, moduleCount: out.audit.resources[0].moduleCount, reasons: out.audit.reasons, registrations: out.audit.resources[0].moduleRegistrations });
  }

  // Wrong wire order: URL advertises [other, notifier] but actual payload put notifier first.
  const wrongOrderBody = buildCombo({ entries: [OTHER, NOT], payloadOrder: [NOT, OTHER], raws });
  const wrongOrder = cdp.inspectNotifierClientResources([makeCaptureResource(wrongOrderBody)], frozenRaw);
  t('reject_wrong_module_order_on_wire', wrongOrder.audit.verified === false && wrongOrder.matched === null, wrongOrder.audit.resources[0].reasons);

  // Target bytes changed in the delivered response (length preserved) while URL/status/MIME stay intact.
  const tampered = clone(rSingle);
  const tamperedBody = Buffer.from(tampered.bodyBase64, 'base64');
  const marker = Buffer.from('__ModuleLoader__');
  const pos = tamperedBody.indexOf(marker);
  if (pos < 0) throw new Error('fixture-marker-missing');
  tamperedBody[pos] = 0x5f; // '_' -> '_' same; flip first 'M' instead below
  const mpos = tamperedBody.indexOf('ModuleLoader');
  tamperedBody[mpos] = 0x6d; // M -> m: invalid registration and changed target bytes
  tampered.bodyBase64 = tamperedBody.toString('base64'); tampered.bytes = tamperedBody.length; tampered.sha256 = sha(tamperedBody);
  const tamperedOut = cdp.inspectNotifierClientResources([tampered], frozenRaw);
  t('reject_target_bytes_modified', tamperedOut.audit.verified === false && tamperedOut.matched === null && tamperedOut.audit.resources[0].reasons.includes('notifier-module-exact-content-not-found-uniquely'), tamperedOut.audit.resources[0].reasons);
  t('target_bytes_modified_response_itself_remains_internally_consistent', tampered.sha256 === sha256(Buffer.from(tampered.bodyBase64, 'base64')) && tampered.bytes === Buffer.from(tampered.bodyBase64, 'base64').length, { bytes: tampered.bytes });

  const noBody = clone(rSingle); delete noBody.bodyBase64;
  const noBodyOut = cdp.inspectNotifierClientResources([noBody], frozenRaw);
  t('reject_missing_body', noBodyOut.audit.verified === false && noBodyOut.audit.resources[0].reasons.includes('client-response-body-missing-or-noncanonical'), noBodyOut.audit.resources[0].reasons);

  const noncanonical = clone(rSingle); noncanonical.bodyBase64 = noncanonical.bodyBase64 + '\n';
  const noncanonicalOut = cdp.inspectNotifierClientResources([noncanonical], frozenRaw);
  t('reject_noncanonical_base64', noncanonicalOut.audit.verified === false && noncanonicalOut.audit.resources[0].reasons.includes('client-response-body-missing-or-noncanonical'), noncanonicalOut.audit.resources[0].reasons);

  const badMime = clone(rSingle); badMime.mimeType = 'text/html';
  const badMimeOut = cdp.inspectNotifierClientResources([badMime], frozenRaw);
  t('reject_wrong_mime', badMimeOut.audit.verified === false && badMimeOut.audit.resources[0].reasons.includes('client-response-mime-not-javascript'), badMimeOut.audit.resources[0].reasons);

  const badStatus = clone(rSingle); badStatus.status = 404;
  const badStatusOut = cdp.inspectNotifierClientResources([badStatus], frozenRaw);
  t('reject_non_200', badStatusOut.audit.verified === false && badStatusOut.audit.resources[0].reasons.includes('client-response-status-not-200'), badStatusOut.audit.resources[0].reasons);

  const rSingleCopy = makeCaptureResource(notifierOnly);
  const dupOut = cdp.inspectNotifierClientResources([rSingle, rSingleCopy], frozenRaw);
  t('reject_multiple_verified_resources', dupOut.audit.verified === false && dupOut.matched === null && dupOut.audit.reasons.includes('client-module-not-verified-uniquely') && dupOut.audit.diagnosticReasons.includes('client-module-match-not-unique') && dupOut.audit.verifiedModuleCount === 2, { reasons: dupOut.audit.reasons, diagnostics: dupOut.audit.diagnosticReasons });

  const validPlusInvalid = cdp.inspectNotifierClientResources([rSingle, badMime], frozenRaw);
  t('reject_valid_resource_accompanied_by_extra', validPlusInvalid.audit.verified === false && validPlusInvalid.matched === null && validPlusInvalid.audit.diagnosticReasons.includes('client-module-match-not-unique'), { reasons: validPlusInvalid.audit.reasons, diagnostics: validPlusInvalid.audit.diagnosticReasons });

  const emptyOut = cdp.inspectNotifierClientResources([], frozenRaw);
  t('reject_no_resource_observed', emptyOut.audit.verified === false && emptyOut.matched === null && emptyOut.audit.diagnosticReasons.includes('client-module-resource-not-observed'), { reasons: emptyOut.audit.reasons, diagnostics: emptyOut.audit.diagnosticReasons });

  const wrongBind = cdp.inspectNotifierClientResources([rSingle], frozenRaw, '0'.repeat(64));
  t('reject_expected_digest_not_bound_to_frozen_package', wrongBind.audit.verified === false && wrongBind.matched === null && wrongBind.audit.diagnosticReasons.includes('expected-module-digest-not-bound-to-frozen-package'), { reasons: wrongBind.audit.reasons, diagnostics: wrongBind.audit.diagnosticReasons });

  const selfClaimWrong = clone(rSingle); selfClaimWrong.expectedModuleSha256 = 'b'.repeat(64);
  const selfClaimWrongOut = cdp.inspectNotifierClientResources([selfClaimWrong], frozenRaw);
  t('optional_self_reported_digest_contradiction_still_rejected', selfClaimWrongOut.audit.verified === false && selfClaimWrongOut.matched === null, selfClaimWrongOut.audit.resources[0].reasons);

  const rawCopy = Buffer.from(frozenRaw); const rawCopyOther = Buffer.from(rawCopy);
  rawCopyOther[Math.floor(rawCopyOther.length / 2)] ^= 1;
  const notFound = cdp.inspectNotifierClientResources([rSingle], rawCopyOther);
  t('reject_when_frozen_source_differs_from_response_target', notFound.audit.verified === false && notFound.matched === null, notFound.audit.resources[0].reasons);

  return { results, failures: results.filter((x) => !x.pass).length };
}

function sha(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }

async function runWaitTests() {
  const out = [];
  const t = (name, pass, detail) => out.push({ name, pass: Boolean(pass), detail });
  const frozenRaw = readTgzBuffer(fs.readFileSync(TGZ)).files.get('package/lib/client.js');
  const NOT = '@wingsky-1/dsh-notifier';
  const notifierOnly = buildCombo({ entries: [NOT], raws: { [NOT]: frozenRaw } });
  const valid = makeCaptureResource(notifierOnly);
  const fakeClock = () => { let now = 1000; return { now: () => now, sleep: async (ms) => { now += ms; } }; };
  try {
    const clock = fakeClock();
    const cdpObj = { clientResources: [valid] };
    const first = await orch.waitForVerifiedNotifierClientResource(cdpObj, frozenRaw, { clock, label: 'verified-client-module', timeoutMs: 1000 });
    t('wait_first_launch_accepts_verified_real_shape', first.audit.verified === true && first.matched === valid && first.sourceResources === cdpObj.clientResources, { verified: first.audit.verified, selected: first.audit.selectedModuleIndex, observed: first.audit.observedResourceCount });
    const restartCdp = { clientResources: [makeCaptureResource(notifierOnly)] };
    const second = await orch.waitForVerifiedNotifierClientResource(restartCdp, frozenRaw, { clock: fakeClock(), label: 'h2-verified-client-module', timeoutMs: 1000 });
    t('wait_restart_accepts_verified_real_shape', second.audit.verified === true && second.matched && second.audit.selectedModuleIndex === 0, { verified: second.audit.verified, selected: second.audit.selectedModuleIndex });

    const profileDir = path.join(KIT, '__offline_nonexistent_profile__');
    const baseArgs = { profileDir, tgzPath: TGZ, tgzMemberHashes: {}, sysDisabledVerified: true, browserSoundMutedVerified: true, browserObserverAliveVerified: true, hostVersion: C.EXPECTED_DSH_VERSION, hostVersionVerifiedByRuntime: true, expectedHostPid: 4242 };
    const firstAudit = orch.auditProfileInstall({ ...baseArgs, clientResources: cdpObj.clientResources, verifiedClientInspection: first });
    t('install_audit_reuses_first_wait_inspection_identity', firstAudit.clientModuleResponseAudit === first.audit && firstAudit.loadedClientResourceVerified === true && firstAudit.loadedClientScriptSha256 === C.EXPECTED_CLIENT_JS_SHA256, { verified: firstAudit.loadedClientResourceVerified, sameAuditObject: firstAudit.clientModuleResponseAudit === first.audit, observed: firstAudit.clientModuleResponseAudit.observedResourceCount, serverEntryReason: firstAudit.serverRuntimeLoadEvidence.reasons });
    const restartAudit = orch.auditProfileInstall({ ...baseArgs, clientResources: restartCdp.clientResources, verifiedClientInspection: second });
    t('install_audit_reuses_restart_wait_inspection_identity', restartAudit.clientModuleResponseAudit === second.audit && restartAudit.loadedClientResourceVerified === true, { verified: restartAudit.loadedClientResourceVerified, sameAuditObject: restartAudit.clientModuleResponseAudit === second.audit });
    const uncachedAudit = orch.auditProfileInstall({ ...baseArgs, clientResources: cdpObj.clientResources, verifiedClientInspection: null });
    t('install_audit_without_wait_still_verifies_from_frozen_tgz', uncachedAudit.clientModuleResponseAudit !== first.audit && uncachedAudit.loadedClientResourceVerified === true && uncachedAudit.clientModuleResponseAudit.observedResourceCount === 1, { verified: uncachedAudit.loadedClientResourceVerified, reused: uncachedAudit.clientModuleResponseAudit === first.audit });
    const changedSourceAudit = orch.auditProfileInstall({ ...baseArgs, clientResources: restartCdp.clientResources, verifiedClientInspection: first });
    t('install_audit_recomputes_when_source_identity_changed', changedSourceAudit.clientModuleResponseAudit !== first.audit && changedSourceAudit.loadedClientResourceVerified === true && changedSourceAudit.clientModuleResponseAudit.verifiedModuleCount === 1, { reused: changedSourceAudit.clientModuleResponseAudit === first.audit, verified: changedSourceAudit.loadedClientResourceVerified });
    const forged = { sourceResources: cdpObj.clientResources, audit: { ...first.audit, observedResourceCount: 2 } };
    const forgedAudit = orch.auditProfileInstall({ ...baseArgs, clientResources: cdpObj.clientResources, verifiedClientInspection: forged });
    t('install_audit_rejects_inconsistent_cached_audit_and_recomputes', forgedAudit.clientModuleResponseAudit !== forged.audit && forgedAudit.loadedClientResourceVerified === true && forgedAudit.clientModuleResponseAudit.observedResourceCount === 1, { reusedForged: forgedAudit.clientModuleResponseAudit === forged.audit, observed: forgedAudit.clientModuleResponseAudit.observedResourceCount, verified: forgedAudit.loadedClientResourceVerified });
    const badBody = clone(notifierOnly); const badBytes = Buffer.from(badBody.bodyBase64, 'base64'); const marker = badBytes.indexOf('ModuleLoader'); if (marker < 0) throw new Error('marker'); badBytes[marker] ^= 1; badBody.bodyBase64 = badBytes.toString('base64'); badBody.bytes = badBytes.length; badBody.sha256 = sha(badBytes);
    cdpObj.clientResources[0] = badBody;
    const mutatedAudit = orch.auditProfileInstall({ ...baseArgs, clientResources: cdpObj.clientResources, verifiedClientInspection: first });
    t('install_audit_does_not_reuse_cache_after_in_place_source_tamper', mutatedAudit.clientModuleResponseAudit !== first.audit && mutatedAudit.loadedClientResourceVerified === false, { reusedStale: mutatedAudit.clientModuleResponseAudit === first.audit, verified: mutatedAudit.loadedClientResourceVerified });
  } catch (e) {
    t('positive_wait_or_audit_unexpected_throw', false, { name: e.name, message: e.message, stack: String(e.stack || '').split('\n').slice(0, 4) });
  }

  try {
    const clock = fakeClock();
    await orch.waitForVerifiedNotifierClientResource({ clientResources: [] }, frozenRaw, { clock, label: 'verified-client-module', timeoutMs: 30, intervalMs: 10 });
    t('wait_timeout_must_throw', false, 'resolved');
  } catch (e) {
    t('wait_timeout_throws_explicit_reason', e.code === 'CLIENT_MODULE_NOT_VERIFIED' && /^CLIENT_MODULE_VERIFICATION_FAILED:verified-client-module:/.test(e.message) && e.inspection && e.inspection.verified === false && e.inspection.diagnosticReasons.includes('client-module-resource-not-observed'), { code: e.code, message: e.message });
  }
  try {
    const body = clone(notifierOnly); const b = Buffer.from(body.bodyBase64, 'base64'); const i = b.indexOf('ModuleLoader'); if (i < 0) throw new Error('marker'); b[i] = 0x6d;
    body.bodyBase64 = b.toString('base64'); body.bytes = b.length; body.sha256 = sha(b);
    await orch.waitForVerifiedNotifierClientResource({ clientResources: [body] }, frozenRaw, { clock: fakeClock(), label: 'h2-verified-client-module', timeoutMs: 20, intervalMs: 5 });
    t('wait_target_modified_must_throw', false, 'resolved');
  } catch (e) {
    t('wait_target_modified_throws_and_blocks', e.code === 'CLIENT_MODULE_NOT_VERIFIED' && /h2-verified-client-module/.test(e.message) && /notifier-module-exact-content-not-found-uniquely/.test(e.message), { code: e.code, message: e.message.slice(0, 260) });
  }
  try {
    const r = makeCaptureResource(notifierOnly);
    await orch.waitForVerifiedNotifierClientResource({ clientResources: [r, makeCaptureResource(notifierOnly)] }, frozenRaw, { clock: fakeClock(), label: 'verified-client-module', timeoutMs: 20, intervalMs: 5 });
    t('wait_ambiguous_must_throw', false, 'resolved');
  } catch (e) {
    t('wait_multiple_matches_throws_explicit_reason', e.code === 'CLIENT_MODULE_NOT_VERIFIED' && /client-module-match-not-unique/.test(e.message), { code: e.code, message: e.message.slice(0, 220) });
  }
  return { results: out, failures: out.filter((x) => !x.pass).length };
}

(async () => {
  const mode = process.argv[2] || 'run';
  if (mode === 'dump-script') {
    process.stdout.write(captureProbeScript().captured.args[3]);
    return;
  }
  if (mode === 'run') {
    const probeDirArg = process.argv.find((x) => x.startsWith('--probe-dir='));
    const permissionChecks = process.permission && typeof process.permission.has === 'function'
      ? Object.fromEntries(['fs.read', 'fs.write', 'child', 'worker', 'addons', 'net'].map((flag) => [flag, process.permission.has(flag)]))
      : null;
    const report = { schema: 'r15tools41-offline-integration/1', node: process.version, permissionRestricted: Boolean(permissionChecks) && Object.values(permissionChecks).every((v) => v === false), probeApiHas: typeof process.permission?.has === 'function', permissionChecks, cdp: runCdpTests(), wait: await runWaitTests() };
    const probeDir = probeDirArg ? probeDirArg.slice('--probe-dir='.length) : null;
    report.probeScriptShape = probeScriptShape();
    report.dnsNotifier = evaluateDnsOnly();
    report.probeSerialization = probeDir ? analyzeProbeDirectory(probeDir) : null;
    const failedDns = report.dnsNotifier.filter((x) => !x.pass).length;
    const failedShape = Object.values(report.probeScriptShape.checks).filter((v) => v !== true).length;
    const failedSerialization = report.probeSerialization ? Object.values(report.probeSerialization).filter((v) => v.pass !== true).length : 0;
    report.failedShape = failedShape;
    report.failedSerialization = failedSerialization;
    report.failures = report.cdp.failures + report.wait.failures + failedDns + failedShape + failedSerialization;
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
    process.exitCode = report.failures === 0 ? 0 : 1;
    return;
  }
  if (mode === 'emit-cases') {
    const cases = buildDnsCases().map(({ name, expectedOk, snapshot }) => ({ name, expectedOk, snapshot }));
    process.stdout.write(JSON.stringify({ schema: 'r15tools41-sandbox-cases/1', cases }) + '\n');
    return;
  }
  throw new Error(`unknown mode: ${mode}`);
})().catch((e) => { process.stderr.write(String(e.stack || e) + '\n'); process.exit(2); });
