'use strict';
// Single source of truth for pinned R14 candidate fingerprints and R15A.3 contract.
const BUILTIN_CHANNELS = Object.freeze({ browser: 'browser', system: 'system' });

function isBuiltinChannelType(type) {
  return type === 'browser' || type === 'system';
}

/**
 * Aligns with R14 packages/dsh-notifier/src/shared/channels.ts:42-50.
 * Builtin channels use bare type ('browser' | 'system'); instance channels use 'type:id' (e.g. 'webhook:wh-b3').
 */
function canonicalChannelId(channel) {
  if (typeof channel === 'string') {
    const s = channel.trim();
    if (isBuiltinChannelType(s)) return s;
    if (s.includes(':')) return s;
    return s;
  }
  if (!channel || typeof channel !== 'object') return '';
  const type = String(channel.type || '').trim();
  if (isBuiltinChannelType(type)) return type;
  const id = String(channel.id || '').trim();
  if (!type || !id) return '';
  return `${type}:${id}`;
}

module.exports = Object.freeze({
  SUITE_ID: 'r15a4-notifier-offline-qa',
  SUITE_VERSION: '1.4.0',
  EXPECTED_DSH_VERSION: '0.3.0-rc.5',
  EXPECTED_ABB3_TREE: '9da97e682fd1dace8d1806e495689bcb2cbaf188',
  TGZ_REL_PATH: 'artifacts/wingsky-1-dsh-notifier-0.2.13.tgz',
  EXPECTED_TGZ_BYTES: 413808,
  EXPECTED_TGZ_SHA256: 'd4a0357c120c01e4447478aafc4dc4ab0ae731baf4b5500db3c7b30e27460e87',
  EXPECTED_TGZ_MEMBERS: 172,
  EXPECTED_CLIENT_JS_SHA256: 'c7f0e845b4ddc13e62775554625a5017aac6d78e6710f429e0e4c279348c7e0f',
  EXPECTED_INDEX_JS_SHA256: '39ebc3b8a37924f895c83a55dd318db5a3d56a04aa539d91be48284c0b1ff0e4',
  BYPASS_HEADER_NAME: 'x-r15-bypass',
  BYPASS_HEADER_VALUE: '1',
  HISTORY_DOM_WINDOW_SIZE: 10,
  HISTORY_SERVER_MAX_RECORDS: 200,
  ISOLATION_MAX_AGE_MINUTES: 120,
  BUILTIN_CHANNELS,
  isBuiltinChannelType,
  canonicalChannelId,
  REQUIRED_ITEMS: Object.freeze([
    'INST-01',
    'HIST-01',
    'HIST-02',
    'HIST-03',
    'HIST-04',
    'B3-01',
    'B3-02',
    'B3-03a',
    'B3-03b',
    'CFG-01',
    'MULTI-01',
    'MULTI-02',
    'MULTI-03',
    'MULTI-04',
    'MULTI-05',
    'RST-01',
  ]),
  EXIT: Object.freeze({
    OK: 0,
    ASSERT_FAIL: 1,
    PRECONDITION_FAIL: 2,
    ISOLATION_BLOCKED: 3,
    USAGE: 4,
  }),
  SAFE_ENV_PASSTHROUGH_KEYS: Object.freeze([
    'SystemRoot',
    'WINDIR',
    'ComSpec',
    'PATHEXT',
    'OS',
    'NUMBER_OF_PROCESSORS',
    'PROCESSOR_ARCHITECTURE',
    'ProgramFiles',
    'ProgramFiles(x86)',
    'ProgramData',
    'SystemDrive',
    'PUBLIC',
  ]),
});
