'use strict';

const SITE_LOCAL_TRIO = Object.freeze(['fec0:0:0:ffff::1', 'fec0:0:0:ffff::2', 'fec0:0:0:ffff::3']);

function canonicalDnsAddress(raw) {
  if (typeof raw !== 'string') return null;
  const compact = raw.trim().toLowerCase().replace(/%.*$/, '').replace(/^\[|\]$/g, '');
  if (!compact) return null;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(compact)) {
    const octets = compact.split('.');
    if (octets.some((part) => Number(part) > 255)) return null;
    return octets.map(Number).join('.');
  }
  if (!compact.includes(':')) return null;
  try { return new URL(`http://[${compact}]/`).hostname.replace(/^\[|\]$/g, '').toLowerCase(); } catch { return null; }
}

function sameSet(actual, expected) {
  return actual.length === expected.length && [...actual].sort().join(',') === [...expected].sort().join(',');
}

/**
 * Accept only the canonical WDAG site-local resolver trio when both Windows DNS views
 * prove identical values owned exclusively by active loopback interfaces; otherwise
 * only two successful empty reads are accepted. Registry sources may not add any
 * value outside the same trio, and every ActiveStore route is supplied to the proof.
 */
function evaluateDnsIsolation(evidence) {
  const reasons = [];
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence) ||
      evidence.schema !== 'r15-dns-isolation/1') {
    return { ok: false, mode: 'unverified', reasons: ['dns-evidence-schema-missing'], trio: [] };
  }
  const sections = ['dotnet', 'system', 'registry', 'routes', 'adapters'];
  for (const name of sections) {
    const section = evidence[name];
    if (!section || typeof section !== 'object' || Array.isArray(section) || typeof section.ok !== 'boolean') {
      reasons.push(`dns-${name}-read-status-missing`);
    }
  }
  if (reasons.length) return { ok: false, mode: 'unverified', reasons, trio: [] };

  const dotnet = evidence.dotnet;
  const system = evidence.system;
  const registry = evidence.registry;
  const routes = evidence.routes;
  const adapters = evidence.adapters;
  for (const [name, section] of [['dotnet', dotnet], ['system', system], ['registry', registry]]) {
    if (!section.ok) reasons.push(`dns-${name}-read-error`);
    if (!Array.isArray(section.records)) reasons.push(`dns-${name}-records-missing`);
  }
  if (!routes.ok) reasons.push('dns-routes-read-error');
  if (!adapters.ok) reasons.push('dns-adapters-read-error');
  if (!Array.isArray(adapters.loopbackIndices) || adapters.loopbackIndices.length === 0 ||
      adapters.loopbackIndices.some((idx) => !Number.isSafeInteger(idx) || idx <= 0)) {
    reasons.push('dns-loopback-ownership-unverified');
  }
  if (adapters.activeLoopbackCount !== 1) reasons.push('dns-loopback-ownership-unverified');
  if (adapters.activeNonLoopbackCount !== 0) reasons.push('dns-non-loopback-adapter-active');
  if (!Array.isArray(adapters.activeTunnelsOrVpns) || adapters.activeTunnelsOrVpns.length !== 0) {
    reasons.push('dns-tunnel-or-external-interface-active');
  }
  if (routes.trioReachable !== false || routes.allRoutesSafe !== true ||
      !Number.isSafeInteger(routes.count) || routes.count <= 0) {
    reasons.push('dns-route-safety-unproven');
  }
  if (reasons.length) return { ok: false, mode: 'unverified', reasons: [...new Set(reasons)], trio: [] };

  const owners = new Set(adapters.loopbackIndices);
  function readRecords(section, name) {
    const addresses = [];
    for (const record of section.records) {
      if (!record || typeof record !== 'object' || Array.isArray(record) ||
          !Array.isArray(record.addresses) || !Number.isSafeInteger(record.interfaceIndex) ||
          !owners.has(record.interfaceIndex)) {
        reasons.push(`dns-${name}-record-ownership-unproven`);
        continue;
      }
      if (name === 'dotnet' && record.interfaceType !== 'Loopback') {
        reasons.push('dns-dotnet-record-not-loopback');
      }
      if (name === 'dotnet' && record.state !== 'Up') {
        reasons.push('dns-dotnet-record-not-active');
      }
      for (const raw of record.addresses) {
        const canonical = canonicalDnsAddress(raw);
        if (canonical === null) reasons.push('dns-address-unparseable');
        else addresses.push(canonical);
      }
    }
    return [...new Set(addresses)].sort();
  }
  const dotnetAddresses = readRecords(dotnet, 'dotnet');
  const systemAddresses = readRecords(system, 'system');
  const outsideTrio = [...new Set([...dotnetAddresses, ...systemAddresses])].filter((x) => !SITE_LOCAL_TRIO.includes(x));
  if (outsideTrio.length) reasons.push('dns-non-site-local-address-present');
  for (const record of registry.records) {
    if (!record || typeof record !== 'object' || Array.isArray(record) ||
        !['manual', 'dhcp'].includes(record.source) || !Array.isArray(record.addresses) || record.addresses.length === 0) {
      reasons.push('dns-registry-record-invalid');
      continue;
    }
    for (const raw of record.addresses) {
      const canonical = canonicalDnsAddress(raw);
      if (canonical === null || !SITE_LOCAL_TRIO.includes(canonical)) {
        reasons.push('external-dns-registry-present');
      }
    }
  }
  if (!sameSet(dotnetAddresses, systemAddresses)) reasons.push('dns-sources-disagree');
  if (dotnetAddresses.length === 0) {
    if (registry.records.length > 0) reasons.push('dns-registry-present-with-empty-sources');
    if (reasons.length) return { ok: false, mode: 'unverified', reasons: [...new Set(reasons)], trio: [] };
    return { ok: true, mode: 'none', trio: [], addresses: [] };
  }
  if (!sameSet(dotnetAddresses, SITE_LOCAL_TRIO)) reasons.push('dns-not-exact-site-local-trio');
  if (reasons.length) return { ok: false, mode: 'unverified', reasons: [...new Set(reasons)], trio: [] };
  return { ok: true, mode: 'site-local-trio-no-route', trio: [...SITE_LOCAL_TRIO], addresses: dotnetAddresses };
}

module.exports = { SITE_LOCAL_TRIO, canonicalDnsAddress, evaluateDnsIsolation };
