'use strict';
const crypto = require('node:crypto');

function canonical(value) {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('non-finite number is not evidence');
    return Object.is(value, -0) ? '0' : JSON.stringify(value);
  }
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (typeof value === 'object') {
    if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) {
      throw new TypeError('non-plain object is not evidence');
    }
    return '{' + Object.keys(value).sort().filter((k) => value[k] !== undefined)
      .map((k) => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  }
  throw new TypeError('unsupported evidence value: ' + typeof value);
}

function sha256(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function digest(value) {
  return sha256(Buffer.from(canonical(value), 'utf8'));
}

function isDigest(v) {
  return typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
}

module.exports = { canonical, sha256, digest, isDigest };
