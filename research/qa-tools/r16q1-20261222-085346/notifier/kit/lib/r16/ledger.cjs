'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { canonical, digest, sha256 } = require('./canonical.cjs');
const { DOMAINS, sign, verify, keyFor } = require('./trust.cjs');

const GENESIS_DOMAIN = 'r16q1-ledger-genesis/v2';

class EvidenceLog {
  constructor({ runId, observer = null }) {
    if (typeof runId !== 'string' || !/^[A-Za-z0-9._-]{6,100}$/.test(runId)) throw new Error('invalid runId');
    this.runId = runId;
    this.observer = observer;
    this.events = [];
    this.closed = false;
    this.genesis = digest({ domain: GENESIS_DOMAIN, runId });
  }

  get head() {
    const last = this.events[this.events.length - 1];
    return { seq: last ? last.seq : -1, hash: last ? last.hash : this.genesis };
  }

  append(type, payload, at = new Date().toISOString()) {
    if (this.closed) throw new Error('ledger is closed');
    if (typeof type !== 'string' || !/^[a-z][A-Za-z0-9.-]+$/.test(type)) throw new Error('invalid event type');
    if (type === 'attestation.checkpoint') throw new Error('reserved event type');
    if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) throw new Error('event payload must be an object');
    if (!Number.isFinite(Date.parse(at))) throw new Error('invalid event timestamp');
    const prev = this.head.hash;
    const seq = this.events.length;
    const body = { seq, prev, at, type, payload };
    const ev = { ...body, hash: digest(body) };
    canonical(ev);
    this.events.push(ev);
    return ev;
  }

  close(issuedAt = new Date().toISOString()) {
    if (this.closed) throw new Error('ledger already closed');
    if (!this.observer || typeof this.observer.signCheckpoint !== 'function') throw new Error('trusted observer unavailable');
    const head = this.head;
    const statement = { domain: DOMAINS.CHECKPOINT, runId: this.runId, headSeq: head.seq, headHash: head.hash, issuedAt };
    const signature = this.observer.signCheckpoint(statement);
    const prev = head.hash;
    const seq = this.events.length;
    const body = { seq, prev, at: issuedAt, type: 'attestation.checkpoint', payload: { headSeq: head.seq, headHash: head.hash, issuedAt, keyId: this.observer.keyId, signature } };
    const ev = { ...body, hash: digest(body) };
    canonical(ev);
    this.events.push(ev);
    this.closed = true;
    return ev;
  }

  serialize() {
    if (!this.closed) throw new Error('ledger must be closed before serialization');
    return this.events.map((ev) => canonical(ev) + '\n').join('');
  }
}

function readLedgerFile(filePath, maxBytes = 32 * 1024 * 1024) {
  const stat = fs.lstatSync(filePath);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('ledger must be a regular file');
  if (stat.size > maxBytes) throw new Error('ledger exceeds size limit');
  const text = fs.readFileSync(filePath, 'utf8');
  if (!text.endsWith('\n')) throw new Error('ledger lacks final newline');
  const lines = text.slice(0, -1).split('\n');
  if (lines.some((line) => !line)) throw new Error('blank ledger line');
  return lines;
}

function verifyLedger(lines, { runId, trust }) {
  if (!Array.isArray(lines) || lines.length < 2) return { ok: false, code: 'LEDGER_TOO_SHORT', events: [] };
  const events = [];
  const seenHashes = new Set();
  let prev = digest({ domain: GENESIS_DOMAIN, runId });
  let consumedNonces = new Set();
  let lastCheckpointIndex = -1;
  for (let i = 0; i < lines.length; i++) {
    let ev;
    try { ev = JSON.parse(lines[i]); } catch (_e) { return { ok: false, code: `LEDGER_JSON_LINE_${i + 1}` }; }
    const keys = ev && typeof ev === 'object' ? Object.keys(ev).sort().join(',') : '';
    if (keys !== 'at,hash,payload,prev,seq,type' || ev.seq !== i || ev.prev !== prev) return { ok: false, code: `LEDGER_CHAIN_LINE_${i + 1}` };
    let recomputed;
    try { recomputed = digest({ seq: ev.seq, prev: ev.prev, at: ev.at, type: ev.type, payload: ev.payload }); } catch (_e) { return { ok: false, code: `LEDGER_CANONICAL_LINE_${i + 1}` }; }
    if (recomputed !== ev.hash || seenHashes.has(ev.hash) || !Number.isFinite(Date.parse(ev.at))) return { ok: false, code: `LEDGER_HASH_LINE_${i + 1}` };
    seenHashes.add(ev.hash);
    if (ev.type === 'attestation.checkpoint') {
      const p = ev.payload || {};
      const expectedKeys = 'headHash,headSeq,issuedAt,keyId,signature';
      const pem = keyFor(trust, 'observer', p.keyId);
      const signed = { domain: DOMAINS.CHECKPOINT, runId, headSeq: p.headSeq, headHash: p.headHash, issuedAt: p.issuedAt };
      if (Object.keys(p).sort().join(',') !== expectedKeys || p.headSeq !== i - 1 || p.headHash !== prev || p.issuedAt !== ev.at || !pem || !verify(DOMAINS.CHECKPOINT, signed, p.signature, pem)) {
        return { ok: false, code: `LEDGER_CHECKPOINT_INVALID_LINE_${i + 1}` };
      }
      if (lastCheckpointIndex !== -1) {
        const before = events.length - 1;
        if (before <= lastCheckpointIndex) return { ok: false, code: 'LEDGER_EMPTY_CHECKPOINT_INTERVAL' };
      }
      lastCheckpointIndex = i;
      events.push({ ...ev, checked: true });
    } else {
      events.push(ev);
    }
    prev = ev.hash;
  }
  const last = events[events.length - 1];
  if (last.type !== 'attestation.checkpoint' || last.payload.headSeq !== events.length - 2) return { ok: false, code: 'LEDGER_FINAL_CHECKPOINT_MISSING' };
  if (events.filter((e) => e.type === 'attestation.checkpoint').length < 1) return { ok: false, code: 'LEDGER_UNATTESTED' };
  return { ok: true, code: 'LEDGER_INTACT_AND_ATTESTED', events };
}

function writeFileExclusive(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, data, { flag: 'wx' });
  return { path: filePath, bytes: Buffer.byteLength(data), sha256: sha256(Buffer.from(data)) };
}

module.exports = { GENESIS_DOMAIN, EvidenceLog, readLedgerFile, verifyLedger, writeFileExclusive };
