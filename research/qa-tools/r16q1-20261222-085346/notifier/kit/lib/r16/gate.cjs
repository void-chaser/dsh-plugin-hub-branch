'use strict';
const crypto = require('node:crypto');
const { canonical, digest, isDigest } = require('./canonical.cjs');
const { DOMAINS, sign, verify, keyFor } = require('./trust.cjs');
const { pass, blocked } = require('./outcome.cjs');

const PROBE_SCHEMA = 'r16q1-isolation-probe/v2';
const ATTESTATION_SCHEMA = 'r16q1-isolation-attestation/v2';
const GRANT_SCHEMA = 'r16q1-action-grant/v2';
const MAX_GRANT_MS = 30000;
const LOOPBACK_V4 = /^127\.(25[0-5]|2[0-4]\d|1?\d?\d)\.(25[0-5]|2[0-4]\d|1?\d?\d)\.(25[0-5]|2[0-4]\d|1?\d?\d)$/;

function exactKeys(obj, keys) {
  return obj && typeof obj === 'object' && !Array.isArray(obj) && Object.keys(obj).sort().join(',') === [...keys].sort().join(',');
}

function inspectProbe(probe) {
  const bad = (code) => ({ ok: false, status: 'BLOCKED', code });
  if (!exactKeys(probe, ['schema', 'probeId', 'environmentId', 'kind', 'observedAt', 'interfaces', 'routes', 'dns', 'proxy', 'forwarding', 'firewall'])) return bad('PROBE_SHAPE');
  if (probe.schema !== PROBE_SCHEMA || typeof probe.probeId !== 'string' || !/^[A-Za-z0-9._-]{6,100}$/.test(probe.probeId)) return bad('PROBE_ID');
  if (typeof probe.environmentId !== 'string' || probe.environmentId.length < 6 || !Number.isFinite(Date.parse(probe.observedAt))) return bad('PROBE_ENVIRONMENT_OR_TIME');
  if (probe.kind !== 'host-only-no-external-network') return bad('UNSUPPORTED_ENVIRONMENT_KIND');
  if (!Array.isArray(probe.interfaces) || probe.interfaces.length === 0 || probe.interfaces.length > 64) return bad('PROBE_INTERFACES');
  let upLoopback = 0;
  const ids = new Set();
  for (const iface of probe.interfaces) {
    if (!exactKeys(iface, ['id', 'kind', 'up', 'addresses']) || typeof iface.id !== 'string' || !iface.id || ids.has(iface.id) || typeof iface.up !== 'boolean' || !Array.isArray(iface.addresses)) return bad('PROBE_INTERFACE_SHAPE');
    ids.add(iface.id);
    if (iface.kind !== 'loopback' || iface.up) {
      if (iface.kind !== 'loopback') return bad('NON_LOOPBACK_INTERFACE_PRESENT');
      upLoopback++;
    }
    for (const a of iface.addresses) {
      if (!exactKeys(a, ['family', 'address']) || !['ipv4', 'ipv6'].includes(a.family) || typeof a.address !== 'string') return bad('PROBE_ADDRESS_SHAPE');
      if (a.family === 'ipv4' && !LOOPBACK_V4.test(a.address)) return bad('NON_LOOPBACK_ADDRESS');
      if (a.family === 'ipv6' && !/^(::1|0*:0*:0*:0*:0*:0*:0*:1)$/i.test(a.address)) return bad('NON_LOOPBACK_ADDRESS');
    }
  }
  if (upLoopback === 0) return bad('LOOPBACK_INTERFACE_NOT_UP');
  if (!Array.isArray(probe.routes) || !Array.isArray(probe.dns) || !Array.isArray(probe.forwarding)) return bad('PROBE_NETWORK_SHAPE');
  for (const r of probe.routes) {
    if (!exactKeys(r, ['family', 'destination', 'prefix', 'interfaceId']) || !['ipv4', 'ipv6'].includes(r.family) || !ids.has(r.interfaceId) || !Number.isInteger(r.prefix)) return bad('PROBE_ROUTE_SHAPE');
    const loop = r.family === 'ipv4' ? (LOOPBACK_V4.test(r.destination) && r.prefix >= 8 && r.prefix <= 32) : (/^(::1|0*:0*:0*:0*:0*:0*:0*:1)$/i.test(r.destination) && r.prefix === 128);
    if (!loop) return bad('NON_LOOPBACK_ROUTE');
  }
  if (probe.dns.length !== 0) return bad('DNS_SERVER_PRESENT');
  if (!exactKeys(probe.proxy, ['autoDetect', 'pacUrl', 'httpProxy', 'httpsProxy']) || probe.proxy.autoDetect !== false || probe.proxy.pacUrl !== null || probe.proxy.httpProxy !== null || probe.proxy.httpsProxy !== null) return bad('PROXY_NOT_DIRECT');
  for (const id of ids) {
    const matches = probe.forwarding.filter((f) => exactKeys(f, ['interfaceId', 'ipv4', 'ipv6']) && f.interfaceId === id && typeof f.ipv4 === 'boolean' && typeof f.ipv6 === 'boolean');
    if (matches.length !== 1 || matches[0].ipv4 || matches[0].ipv6) return bad('FORWARDING_NOT_DISABLED');
  }
  if (probe.forwarding.length !== ids.size) return bad('FORWARDING_COVERAGE');
  if (!exactKeys(probe.firewall, ['profiles']) || !Array.isArray(probe.firewall.profiles) || probe.firewall.profiles.length < 3) return bad('FIREWALL_PROFILE_COUNT');
  const profiles = new Set();
  for (const p of probe.firewall.profiles) {
    if (!exactKeys(p, ['name', 'enabled', 'defaultOutbound']) || typeof p.name !== 'string' || p.enabled !== true || p.defaultOutbound !== 'block' || profiles.has(p.name)) return bad('FIREWALL_NOT_BLOCKING');
    profiles.add(p.name);
  }
  return { ok: true, ...pass('ISOLATION_PROBE_SATISFIES_RAW_POLICY') };
}

function attestProbe(probe, { privateKeyPem, keyId, nonce, issuedAt, ttlMs = 15000 }) {
  if (!inspectProbe(probe).ok) throw new Error('refusing to attest a probe that fails raw policy');
  const body = { schema: ATTESTATION_SCHEMA, probeDigest: digest(probe), probeId: probe.probeId, environmentId: probe.environmentId, nonce, issuedAt, expiresAt: issuedAt + ttlMs };
  return { ...body, keyId, signature: sign(DOMAINS.ISOLATION, body, privateKeyPem) };
}

function verifyAttestation(probe, attestation, trust, { nowMs, nonce }) {
  if (!attestation || typeof attestation !== 'object' || attestation.schema !== ATTESTATION_SCHEMA) return blocked('ISOLATION_NOT_ADMITTED', { reason: 'attestation schema missing' });
  if (typeof nonce !== 'string' || nonce.length < 16 || attestation.nonce !== nonce) return blocked('ISOLATION_NOT_ADMITTED', { reason: 'nonce mismatch' });
  if (attestation.probeDigest !== digest(probe) || attestation.environmentId !== probe.environmentId || attestation.probeId !== probe.probeId) return blocked('ISOLATION_NOT_ADMITTED', { reason: 'probe binding mismatch' });
  const pem = keyFor(trust, 'isolation', attestation.keyId);
  const { keyId, signature, ...body } = attestation;
  if (!pem || !verify(DOMAINS.ISOLATION, body, signature, pem)) return blocked('ISOLATION_NOT_ADMITTED', { reason: 'attestation signature not trusted' });
  if (!Number.isFinite(attestation.issuedAt) || !Number.isFinite(attestation.expiresAt) || attestation.expiresAt <= attestation.issuedAt || attestation.expiresAt - attestation.issuedAt > 60000) return blocked('ISOLATION_NOT_ADMITTED', { reason: 'attestation lifetime invalid' });
  if (!Number.isFinite(nowMs) || nowMs < attestation.issuedAt || nowMs >= attestation.expiresAt) return blocked('ISOLATION_NOT_ADMITTED', { reason: 'attestation stale or future' });
  const observed = Date.parse(probe.observedAt);
  if (observed > nowMs + 1000 || nowMs - observed > 10000) return blocked('ISOLATION_NOT_ADMITTED', { reason: 'probe outside freshness window' });
  return inspectProbe(probe);
}

function issueGrant({ privateKeyPem, keyId, runId, actionId, descriptor, environmentId, probeDigest, nonce, issuedAt, ttlMs = 5000 }) {
  if (!/^[A-Za-z0-9._-]{6,100}$/.test(runId) || !/^[A-Za-z0-9._-]{3,80}$/.test(actionId) || !Number.isInteger(ttlMs) || ttlMs < 1 || ttlMs > MAX_GRANT_MS) throw new Error('invalid grant request');
  const body = { schema: GRANT_SCHEMA, grantId: crypto.randomUUID(), runId, actionId, actionFingerprint: digest(descriptor), environmentId, probeDigest, nonce, issuedAt, expiresAt: issuedAt + ttlMs, singleUse: true };
  return { ...body, keyId, signature: sign(DOMAINS.ACTION, body, privateKeyPem) };
}

class ActionGate {
  constructor({ runId, environmentId, probe, attestation, trust, nowMs, nonce }) {
    this.runId = runId;
    this.environmentId = environmentId;
    this.probe = probe;
    this.attestation = attestation;
    this.trust = trust;
    this.nowMs = nowMs;
    this.nonce = nonce;
    this.consumed = new Set();
  }

  admission() {
    if (this.environmentId !== this.probe?.environmentId) return blocked('ISOLATION_NOT_ADMITTED', { reason: 'environment binding mismatch' });
    return verifyAttestation(this.probe, this.attestation, this.trust, { nowMs: this.nowMs, nonce: this.nonce });
  }

  async execute(descriptor, grant, operation) {
    const denied = (reason) => ({ invoked: false, verdict: blocked('ACTION_NOT_ADMITTED', { reason }) });
    const admission = this.admission();
    if (admission.status !== 'PASS') return { invoked: false, verdict: admission };
    if (!exactKeys(descriptor, ['actionId', 'kind', 'target', 'testId']) || typeof descriptor.actionId !== 'string' || typeof descriptor.kind !== 'string' || typeof descriptor.target !== 'string' || typeof descriptor.testId !== 'string') return denied('descriptor shape');
    if (!/^[A-Za-z0-9._-]{3,80}$/.test(descriptor.actionId)) return denied('action id');
    if (!grant || typeof grant !== 'object' || grant.schema !== GRANT_SCHEMA || !grant.singleUse) return denied('grant shape');
    const expectedKeys = 'actionFingerprint,actionId,environmentId,expiresAt,grantId,issuedAt,keyId,nonce,probeDigest,runId,schema,signature,singleUse,ttlMs';
    const actualKeys = Object.keys(grant).filter((k) => k !== 'ttlMs').sort().join(',');
    if (actualKeys !== expectedKeys.split(',').filter((k) => k !== 'ttlMs').sort().join(',')) return denied('grant fields');
    const pem = keyFor(this.trust, 'isolation', grant.keyId);
    const { keyId, signature, ...body } = grant;
    if (!pem || !verify(DOMAINS.ACTION, body, signature, pem)) return denied('grant signature untrusted');
    if (grant.runId !== this.runId || grant.environmentId !== this.environmentId || grant.nonce !== this.nonce || grant.probeDigest !== this.attestation.probeDigest) return denied('grant binding');
    if (grant.actionId !== descriptor.actionId || grant.actionFingerprint !== digest(descriptor)) return denied('action binding');
    if (!isDigest(grant.probeDigest) || typeof grant.grantId !== 'string' || !grant.grantId) return denied('grant identity');
    if (this.consumed.has(grant.grantId)) return denied('grant already consumed');
    if (!Number.isFinite(this.nowMs) || this.nowMs < grant.issuedAt || this.nowMs >= grant.expiresAt || grant.expiresAt - grant.issuedAt > MAX_GRANT_MS) return denied('grant expired, future, or overlong');
    if (typeof operation !== 'function') return denied('operation missing');
    this.consumed.add(grant.grantId);
    const receipt = Object.freeze({ actionId: descriptor.actionId, grantId: grant.grantId, actionFingerprint: grant.actionFingerprint, admittedAt: this.nowMs, nonce: this.nonce, probeDigest: grant.probeDigest });
    return { invoked: true, receipt, value: await operation(receipt) };
  }
}

module.exports = { PROBE_SCHEMA, ATTESTATION_SCHEMA, GRANT_SCHEMA, inspectProbe, attestProbe, verifyAttestation, issueGrant, ActionGate };
