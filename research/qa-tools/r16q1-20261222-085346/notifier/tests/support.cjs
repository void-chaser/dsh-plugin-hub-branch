'use strict';
// Independent test oracle: keys, signatures, PNG encoder and evidence events are built
// with Node primitives here, not with the kit's signing, PNG decoder, or evaluator.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const KIT = path.resolve(__dirname, '../kit');
const C = require(path.join(KIT, 'lib/constants.cjs'));
const { EvidenceLog } = require(path.join(KIT, 'lib/r16/ledger.cjs'));

const NOW = Date.parse('2026-12-22T08:00:00.000Z');
const NONCE = 'r16-independent-nonce-7f2c9a1b';
const domainSign = 'r16q1-action-grant/v2';
const domainIso = 'r16q1-isolation-attestation/v2';
const domainLedger = 'r16q1-ledger-checkpoint/v2';
function ca(n) { if (typeof n === 'number') return String(n); if (typeof n === 'string' || typeof n === 'boolean' || n === null) return JSON.stringify(n); if (Array.isArray(n)) return '[' + n.map(ca).join(',') + ']'; return '{' + Object.keys(n).sort().map((k) => JSON.stringify(k) + ':' + ca(n[k])).join(',') + '}'; }
const sha = (v) => crypto.createHash('sha256').update(v).digest('hex');
const digest = (v) => sha(Buffer.from(ca(v)));
function rsaPair() { const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519'); return { privateKey, publicKey, pem: publicKey.export({ type: 'spki', format: 'pem' }) }; }
function signRaw(domain, body, privateKey) { return crypto.sign(null, Buffer.from(domain + '\n' + ca(body)), privateKey).toString('base64url'); }
function keys() { const observer = rsaPair(), isolation = rsaPair(); return { observer, isolation, trust: { schema: 'r16q1-trust/v2', trustedKeys: { observer: { keyId: 'test-observer', pem: observer.pem }, isolation: { keyId: 'test-isolation', pem: isolation.pem } } } }; }
function clone(x) { return structuredClone(x); }
function probe() { return { schema: 'r16q1-isolation-probe/v2', probeId: 'r16-test-probe-001', environmentId: 'r16-test-env-001', kind: 'host-only-no-external-network', observedAt: new Date(NOW - 1000).toISOString(), interfaces: [{ id: 'lo', kind: 'loopback', up: true, addresses: [{ family: 'ipv4', address: '127.0.0.1' }, { family: 'ipv6', address: '::1' }] }], routes: [{ family: 'ipv4', destination: '127.0.0.0', prefix: 8, interfaceId: 'lo' }], dns: [], proxy: { autoDetect: false, pacUrl: null, httpProxy: null, httpsProxy: null }, forwarding: [{ interfaceId: 'lo', ipv4: false, ipv6: false }], firewall: { profiles: ['Domain', 'Private', 'Public'].map((name) => ({ name, enabled: true, defaultOutbound: 'block' })) } }; }
function attestation(p, isoKey) { const body = { schema: 'r16q1-isolation-attestation/v2', probeDigest: digest(p), probeId: p.probeId, environmentId: p.environmentId, nonce: NONCE, issuedAt: NOW - 500, expiresAt: NOW + 30000 }; return { ...body, keyId: 'test-isolation', signature: isoKey ? signRaw(domainIso, body, isoKey) : '' }; }
function grant(isoKey, descriptor, runId = 'r16q1-test-run-001') { const body = { schema: domainSign, grantId: crypto.randomUUID(), runId, actionId: descriptor.actionId, actionFingerprint: digest(descriptor), environmentId: 'r16-test-env-001', probeDigest: digest(probe()), nonce: NONCE, issuedAt: NOW + 500, expiresAt: NOW + 26000, singleUse: true }; return { ...body, keyId: 'test-isolation', signature: signRaw(domainSign, body, isoKey) }; }
function record(ts, title, channels, kind = 'test', message = 'message-' + title) { return { ts, kind, title, message, channels }; }
const base10 = () => Array.from({ length: 10 }, (_, i) => record(1700000000000 + i * 1000, 'Seed-' + i, [{ channelId: 'browser', status: 'ok', reason: '' }]));
function cards(records) { return records.slice(-10).reverse().map((r) => ({ title: r.title, message: r.message, channels: r.channels.map((c) => ({ channelId: c.channelId, status: c.status })) })); }
function events() {
  const runId = 'r16q1-test-run-001', p = probe(), att = attestation(p, null);
  const ev = [];
  const add = (type, payload) => ev.push([type, payload]);
  add('run.declaration', { schema: 'r16q1-evidence-bundle/v2', runId, kind: 'fixture', candidate: { package: '@wingsky-1/dsh-notifier', version: '0.2.13', tgzSha256: C.EXPECTED_TGZ_SHA256, dshVersion: C.EXPECTED_DSH_VERSION }, executionNonce: NONCE, createdAt: new Date(NOW).toISOString(), producer: { name: 'r16-notifier-evidence', version: '2.0.0' } });
  return { ev, add, runId, p, att };
}
function finalize(env, keyset) {
  const out = env.ev.map((x) => clone(x));
  // No signatures existed at construction time. Sign every attestation and grant now.
  for (const item of out) {
    if (item[0] === 'isolation.attestation') item[1].attestation.signature = signRaw(domainIso, (() => { const { keyId, signature, ...b } = item[1].attestation; return b; })(), keyset.isolation.privateKey);
    if (item[0] === 'gate.permit') item[1].signature = signRaw(domainSign, (() => { const { keyId, signature, ...b } = item[1]; return b; })(), keyset.isolation.privateKey);
  }
  return out;
}
function addGate(env, keyset, descriptor, atMs) {
  const g = grant(keyset.isolation.privateKey, descriptor, env.runId);
  g.issuedAt = NOW + 500; g.expiresAt = NOW + 26000;
  g.signature = signRaw(domainSign, (() => { const { keyId, signature, ...b } = g; return b; })(), keyset.isolation.privateKey);
  env.add('gate.permit', g);
  env.add('run.action', { ...descriptor, atMs, completedAtMs: atMs + 50, terminal: 'completed' });
}
function rawReceiver(env, id, seq, event) { env.add('receiver.event', { testId: id, event: { seq, ...event } }); }
function quiet(env, id, start, ms = 5500) { env.add('browser.quietWindow', { testId: id, openedAt: start, closedAt: start + ms, quietHoldMs: ms }); }
function view(env, id, recs, atMs, purpose) { env.add('browser.historyView', { testId: id, captureId: `view-${id}-${purpose}`, purpose, atMs, windowSize: 10, cards: cards(recs) }); }
function captures(env, id, base, fin, t0) { env.add('server.history', { testId: id, captureId: `cap-${id}-base`, purpose: 'baseline', atMs: t0 + 20, source: 'http-response-body', status: 200, records: base }); env.add('server.history', { testId: id, captureId: `cap-${id}-final`, purpose: 'final', atMs: t0 + 6000, source: 'http-response-body', status: 200, records: fin }); view(env, id, fin, t0 + 6100, 'auto'); view(env, id, fin, t0 + 6200, 'manual'); }
function post(env, id, start, end = start + 50) { env.add('browser.fetch', { testId: id, role: 'page', method: 'POST', pathname: '/api/dsh-notifier/test', startMs: start, endMs: end, status: 200, error: null }); }
function response(env, id, seq, arrival, at, status) { rawReceiver(env, id, seq, { kind: 'received', method: 'POST', url: '/hooks/notifier', arrivedAtMs: arrival }); rawReceiver(env, id, seq + 1, { kind: 'responded', url: '/hooks/notifier', arrivedAtMs: arrival, respondedAtMs: at, elapsedMs: at - arrival, status }); }
function fixtureEvents(keyset) {
  const env = events(); env.add('isolation.probe', { probe: env.p }); env.add('isolation.attestation', { attestation: env.att });
  // HIST-01..04 are deliberately at independent offsets but share one attested environment.
  for (let i = 0; i < 4; i++) {
    const id = 'HIST-0' + (i + 1), t0 = NOW + 1500 + i * 500, target = ['browser', 'webhook:wh-slow', 'webhook:wh-fail', 'webhook:wh-to'][i];
    const base = i === 0 ? base10() : [record(1700000000000, 'PriorOk', [{ channelId: target, status: 'ok', reason: '' }])];
    const ch = i === 0 ? [{ channelId: 'browser', status: 'ok', reason: '' }] : [{ channelId: 'browser', status: 'ok', reason: '' }, { channelId: target, status: i <= 1 ? 'ok' : 'failed', reason: i === 2 ? 'HTTP 500' : i === 3 ? 'timeout after 1s' : '' }];
    const rec = record(t0 + 100, 'H-' + id, ch); const fin = [...base, rec];
    addGate(env, keyset, { actionId: 'act-' + id, kind: 'ui-click', target: 'global-send-test', testId: id }, t0);
    env.add('server.history', { testId: id, captureId: `cap-${id}-base`, purpose: 'baseline', atMs: t0 + 20, source: 'http-response-body', status: 200, records: base });
    env.add('server.history', { testId: id, captureId: `cap-${id}-final`, purpose: 'final', atMs: t0 + 6000, source: 'http-response-body', status: 200, records: fin });
    view(env, id, fin, t0 + 6100, 'auto'); view(env, id, fin, t0 + 6200, 'manual');
    post(env, id, t0 + 70, t0 + 100); quiet(env, id, t0 + 1000);
    if (i === 0) {
      env.add('browser.sse', { testId: id, atMs: t0 + 120, kind: 'test', data: { kind: 'test' } });
      env.add('browser.notification', { testId: id, atMs: t0 + 130, title: 'Test', body: 'ok', silent: true });
    } else if (i === 1) response(env, id, 1, t0 + 105, t0 + 2155, 200);
    else if (i === 2) response(env, id, 1, t0 + 105, t0 + 145, 500);
    else { rawReceiver(env, id, 1, { kind: 'received', method: 'POST', url: '/hooks/notifier', arrivedAtMs: t0 + 105 }); rawReceiver(env, id, 2, { kind: 'client-closed-before-response', url: '/hooks/notifier', arrivedAtMs: t0 + 105, closedAtMs: t0 + 1105, elapsedMs: 1000, waitedTotalMs: 3000 }); }
    if (i === 0) env.add('artifact.screenshot', { artifactId: 'HIST-01-auto', testId: id, actionId: 'act-' + id, purpose: 'acceptance', path: 'artifacts/screenshots/HIST-01-auto.png', sha256: sha('placeholder'), bytes: 1 });
  }
  const b = [[record(1700000000000, 'PriorOk', [{ channelId: 'webhook:wh-b3', status: 'ok', reason: '' }])]];
  // B3-01
  {
    const id = 'B3-01', t0 = NOW + 6000, base = b[0];
    const r1 = record(t0 + 100, 'B3-01-first', [{ channelId: 'webhook:wh-b3', status: 'ok', reason: '' }]), r2 = record(t0 + 8100, 'B3-01-second', [{ channelId: 'webhook:wh-b3', status: 'failed', reason: 'HTTP 500' }]), fin = [...base, r1, r2];
    addGate(env, keyset, { actionId: 'act-B3-01-a', kind: 'ui-click', target: 'global-send-test', testId: id }, t0);
    addGate(env, keyset, { actionId: 'act-B3-01-b', kind: 'ui-click', target: 'global-send-test', testId: id }, t0 + 8000);
    env.add('server.history', { testId: id, captureId: 'cap-B3-01-base', purpose: 'baseline', atMs: t0 + 10, source: 'http-response-body', status: 200, records: base });
    env.add('server.history', { testId: id, captureId: 'cap-B3-01-final', purpose: 'final', atMs: t0 + 18000, source: 'http-response-body', status: 200, records: fin });
    view(env, id, fin, t0 + 18100, 'auto'); view(env, id, fin, t0 + 18200, 'manual'); post(env, id, t0 + 60, t0 + 100); post(env, id, t0 + 8060, t0 + 8100);
    response(env, id, 1, t0 + 100, t0 + 9100, 200); response(env, id, 3, t0 + 8100, t0 + 17100, 500);
    env.add('artifact.screenshot', { artifactId: 'B3-01-auto', testId: id, actionId: 'act-B3-01-b', purpose: 'acceptance', path: 'artifacts/screenshots/B3-01-auto.png', sha256: sha('placeholder'), bytes: 1 });
  }
  // B3-02
  {
    const id = 'B3-02', t0 = NOW + 7000, base = b[0];
    const r1 = record(t0 + 100, 'B3-02-first', [{ channelId: 'webhook:wh-b3', status: 'ok', reason: '' }]), r2 = record(t0 + 15150, 'B3-02-second', [{ channelId: 'webhook:wh-b3', status: 'failed', reason: 'HTTP 500' }]), fin = [...base, r1, r2];
    addGate(env, keyset, { actionId: 'act-B3-02-a', kind: 'ui-click', target: 'global-send-test', testId: id }, t0);
    addGate(env, keyset, { actionId: 'act-B3-02-b', kind: 'ui-click', target: 'global-send-test', testId: id }, t0 + 15000);
    env.add('server.history', { testId: id, captureId: 'cap-B3-02-base', purpose: 'baseline', atMs: t0 + 10, source: 'http-response-body', status: 200, records: base });
    env.add('server.history', { testId: id, captureId: 'cap-B3-02-final', purpose: 'final', atMs: t0 + 20000, source: 'http-response-body', status: 200, records: fin });
    view(env, id, fin, t0 + 20100, 'auto'); view(env, id, fin, t0 + 20200, 'manual'); post(env, id, t0 + 60, t0 + 100); post(env, id, t0 + 15060, t0 + 15100);
    env.add('browser.fetch', { testId: id, role: 'bypass', method: 'GET', pathname: '/api/dsh-notifier/history', startMs: t0 + 14800, endMs: t0 + 15260, status: 200, error: null, recordsSnapshot: base });
    response(env, id, 1, t0 + 100, t0 + 16100, 200); response(env, id, 3, t0 + 15150, t0 + 17150, 500);
    env.add('artifact.screenshot', { artifactId: 'B3-02-auto', testId: id, actionId: 'act-B3-02-b', purpose: 'acceptance', path: 'artifacts/screenshots/B3-02-auto.png', sha256: sha('placeholder'), bytes: 1 });
  }
  // B3-03a/b
  for (const [id, off, fails, respondedDelay] of [['B3-03a', 9000, 1, 5], ['B3-03b', 10500, 2, 105]]) {
    const t0 = NOW + off, base = b[0], rec = record(t0 + 100, 'Failed-' + id, [{ channelId: 'webhook:wh-b3', status: 'failed', reason: 'HTTP 500' }]), fin = [...base, rec];
    addGate(env, keyset, { actionId: 'act-' + id, kind: 'ui-click', target: 'global-send-test', testId: id }, t0);
    env.add('server.history', { testId: id, captureId: `cap-${id}-base`, purpose: 'baseline', atMs: t0 + 10, source: 'http-response-body', status: 200, records: base });
    env.add('server.history', { testId: id, captureId: `cap-${id}-final`, purpose: 'final', atMs: t0 + 6000, source: 'http-response-body', status: 200, records: fin });
    view(env, id, fin, t0 + 6100, 'auto'); view(env, id, fin, t0 + 6200, 'manual'); post(env, id, t0 + 60, t0 + 100);
    let fseq = 1; env.add('fault.intercept', { testId: id, seq: fseq++, atMs: t0 + 20, role: 'page-history-get', action: 'fail', url: '/api/dsh-notifier/history' });
    env.add('browser.fetch', { testId: id, role: 'page', method: 'GET', pathname: '/api/dsh-notifier/history', startMs: t0 + 20, endMs: t0 + 25, status: null, error: 'TypeError' });
    if (fails === 2) { env.add('fault.intercept', { testId: id, seq: fseq++, atMs: t0 + 200, role: 'page-history-get', action: 'fail', url: '/api/dsh-notifier/history' }); env.add('browser.fetch', { testId: id, role: 'page', method: 'GET', pathname: '/api/dsh-notifier/history', startMs: t0 + 200, endMs: t0 + 205, status: null, error: 'TypeError' }); }
    env.add('fault.intercept', { testId: id, seq: fseq++, atMs: t0 + 210 + (fails === 2 ? 290 : 0), role: 'bypass', action: 'continue-bypass', url: '/api/dsh-notifier/history' });
    env.add('fault.intercept', { testId: id, seq: fseq++, atMs: t0 + 500 + (fails === 2 ? 0 : -150), role: 'page-history-get', action: 'release-real', url: '/api/dsh-notifier/history' });
    env.add('browser.fetch', { testId: id, role: 'page', method: 'GET', pathname: '/api/dsh-notifier/history', startMs: t0 + 480, endMs: t0 + 680, status: 200, error: null, recordsSnapshot: fin });
    response(env, id, 1, t0 + 100, t0 + 100 + respondedDelay, 500);
    env.add('artifact.screenshot', { artifactId: `${id}-auto`, testId: id, actionId: 'act-' + id, purpose: 'acceptance', path: `artifacts/screenshots/${id}-auto.png`, sha256: sha('placeholder'), bytes: 1 });
  }
  env.add('runtime.cleanup', { cleanupId: 'cleanup-r16-test-001', startedAt: NOW + 28000, completedAt: NOW + 29000, runtimeRootRemoved: true, ports: [{ port: 45670, listeningAfter: false }], processes: [{ pid: 424242, stopped: true, aliveAfter: false }], errors: [] });
  return finalize(env, keyset);
}

// PNG encoder: CRC, chunk layout and zlib stream are authored independently of lib/r16/png.cjs.
const CRC = new Uint32Array(256).fill(0).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc(buf) { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) { const t = Buffer.from(type, 'ascii'), len = Buffer.alloc(4), sum = Buffer.alloc(4); len.writeUInt32BE(data.length); sum.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, sum]); }
function encodePng({ width = 320, height = 200, blank = false, bitDepth = 8, colorType = 6 } = {}) {
  if (bitDepth !== 8 || colorType !== 6) throw new Error('test encoder only RGBA8');
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  const rows = [];
  for (let y = 0; y < height; y++) { const row = Buffer.alloc(1 + width * 4); row[0] = 0; for (let x = 0; x < width; x++) { const c = blank ? [230, 230, 230, 255] : ((x + y) % 2 ? [20, 30, 70, 255] : [245, 175, 50, 255]); row.set(c, 1 + x * 4); } rows.push(row); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}

function writeBundle(dir, allEvents, options = {}) {
  const { observer, kind = 'fixture', reported = null, artifacts = true, pngOptions = {} } = options;
  fs.mkdirSync(path.join(dir, 'artifacts', 'screenshots'), { recursive: true });
  const list = clone(allEvents);
  if (list[0][1].kind !== kind) throw new Error('fixture kind mismatch');
  if (artifacts) {
    for (const item of list) if (item[0] === 'artifact.screenshot') {
      let buf = encodePng(pngOptions[item[1].artifactId] || pngOptions.default || {});
      if (options.pngMutator) buf = options.pngMutator(item[1].artifactId, buf);
      const out = path.join(dir, item[1].path);
      fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, buf);
      item[1].sha256 = sha(buf); item[1].bytes = buf.length;
    }
  }
  const log = new EvidenceLog({ runId: list[0][1].runId, observer: { keyId: 'test-observer', signCheckpoint(statement) { return signRaw(domainLedger, statement, observer.privateKey); } } });
  for (const [type, payload] of list) log.append(type, payload, new Date(NOW + 30000).toISOString());
  log.close(new Date(NOW + 31000).toISOString());
  let serialized = log.serialize();
  if (options.rawMutator) serialized = options.rawMutator(serialized);
  fs.writeFileSync(path.join(dir, 'ledger.jsonl'), serialized);
  if (options.deleteArtifact) fs.rmSync(path.join(dir, 'artifacts', 'screenshots', options.deleteArtifact + '.png'));
  if (reported) fs.writeFileSync(path.join(dir, 'reported.json'), JSON.stringify(reported));
}
module.exports = { KIT, NOW, NONCE, domainSign, domainIso, domainLedger, ca, sha, digest, keys, clone, probe, attestation, grant, record, base10, cards, events, finalize, fixtureEvents, encodePng, crc, chunk, writeBundle, signRaw };
