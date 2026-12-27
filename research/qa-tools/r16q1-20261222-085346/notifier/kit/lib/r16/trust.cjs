'use strict';
const crypto = require('node:crypto');
const { canonical } = require('./canonical.cjs');

const DOMAINS = Object.freeze({
  CHECKPOINT: 'r16q1-ledger-checkpoint/v2',
  ISOLATION: 'r16q1-isolation-attestation/v2',
  ACTION: 'r16q1-action-grant/v2',
});
const ROLES = ['observer', 'isolation'];

function sign(domain, payload, privateKeyPem) {
  const data = Buffer.from(domain + '\n' + canonical(payload), 'utf8');
  return crypto.sign(null, data, crypto.createPrivateKey(privateKeyPem)).toString('base64url');
}

function verify(domain, payload, signature, publicKeyPem) {
  try {
    if (typeof signature !== 'string' || !/^[A-Za-z0-9_-]{80,100}$/.test(signature)) return false;
    const key = crypto.createPublicKey(publicKeyPem);
    if (key.asymmetricKeyType !== 'ed25519') return false;
    return crypto.verify(null, Buffer.from(domain + '\n' + canonical(payload), 'utf8'), key, Buffer.from(signature, 'base64url'));
  } catch (_error) { return false; }
}

function publicKeyPem(privateKeyPem) {
  return crypto.createPublicKey(privateKeyPem).export({ type: 'spki', format: 'pem' });
}

function makeTrust(privateKeys) {
  const trustedKeys = {};
  for (const role of ROLES) {
    if (!privateKeys[role]) throw new Error('missing fixture key: ' + role);
    trustedKeys[role] = { keyId: `test-${role}`, pem: crypto.createPublicKey(privateKeys[role]).export({ type: 'spki', format: 'pem' }) };
  }
  return { schema: 'r16q1-trust/v2', trustedKeys };
}

function keyFor(trust, role, keyId) {
  if (!trust || trust.schema !== 'r16q1-trust/v2' || !trust.trustedKeys) return null;
  const slot = trust.trustedKeys[role];
  if (!slot || slot.keyId !== keyId || typeof slot.pem !== 'string' || !slot.pem.includes('BEGIN PUBLIC KEY')) return null;
  return slot.pem;
}

module.exports = { DOMAINS, ROLES, sign, verify, publicKeyPem, makeTrust, keyFor };
