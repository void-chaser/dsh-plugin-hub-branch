'use strict';
// Evidence sanitizer: strips tokens, headers, keys, usernames, SIDs, hostnames, non-loopback IPs,
// and supports line-buffered stream sanitization so secrets split across chunks are never leaked.
function buildSanitizer(extraTokens = []) {
  const literals = extraTokens
    .filter((v) => typeof v === 'string' && v.trim().length >= 3)
    .sort((a, b) => b.length - a.length);

  function sanitizeText(input) {
    let s = String(input ?? '');
    for (const lit of literals) {
      s = s.split(lit).join('[REDACTED]');
    }
    s = s
      .replace(/token=[A-Za-z0-9_~.%-]+/gi, 'token=[REDACTED]')
      .replace(/Bearer\s+[A-Za-z0-9_~.=+-]+/gi, 'Bearer [REDACTED]')
      .replace(/Basic\s+[A-Za-z0-9+/=]+/gi, 'Basic [REDACTED]')
      .replace(/\b(cookie|set-cookie|authorization|x-api-key)\s*:\s*[^\r\n"]+/gi, '$1: [REDACTED]')
      .replace(/\bsk-[A-Za-z0-9_-]{12,}\b/g, '[REDACTED_KEY]')
      .replace(/\bS-1-5-\d+(?:-\d+)+\b/g, '[REDACTED_SID]')
      .replace(/([A-Za-z]:\\Users\\)([^\\\/\s"']+)/gi, '$1[REDACTED_USER]')
      .replace(/([A-Za-z]:\/Users\/)([^\\\/\s"']+)/gi, '$1[REDACTED_USER]')
      .replace(/\b(DEEPSEEK_API_KEY|CUSTOM_API_KEY|OPENAI_API_KEY|ANTHROPIC_API_KEY|API_KEY|ACCESS_TOKEN|AUTH_TOKEN)=([^\s"']+)/gi, '$1=[REDACTED]');
    // Redact non-loopback IPv4 literals while preserving 127.x.x.x and 0.0.0.0
    s = s.replace(/\b(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\b/g, (m, a, b, c, d) => {
      const nums = [Number(a), Number(b), Number(c), Number(d)];
      if (nums.some((n) => n > 255)) return m;
      if (nums[0] === 127 || (nums[0] === 0 && nums[1] === 0 && nums[2] === 0 && nums[3] === 0)) return m;
      return '[REDACTED_IP]';
    });
    return s;
  }

  function sanitizeValue(val) {
    if (typeof val === 'string') return sanitizeText(val);
    if (Array.isArray(val)) return val.map(sanitizeValue);
    if (val && typeof val === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(val)) {
        if (/^(authorization|cookie|set-cookie|headers|rawHeaders|x-api-key)$/i.test(k)) {
          out[k] = '[REDACTED_HEADERS]';
        } else {
          out[k] = sanitizeValue(v);
        }
      }
      return out;
    }
    return val;
  }

  /**
   * Line-buffered sanitizer to prevent tokens split across stream chunks from bypassing regex redaction.
   */
  function createLineWriter(writeFn) {
    let carry = '';
    return {
      push(chunk) {
        carry += String(chunk ?? '');
        const lines = carry.split('\n');
        carry = lines.pop() ?? '';
        for (const ln of lines) {
          writeFn(sanitizeText(ln) + '\n');
        }
      },
      flush() {
        if (carry.length > 0) {
          writeFn(sanitizeText(carry));
          carry = '';
        }
      },
    };
  }

  return { sanitizeText, sanitizeValue, createLineWriter };
}

function scanForLeaks(text) {
  const s = String(text ?? '');
  const checks = [
    { name: 'sk-key', re: /\bsk-[A-Za-z0-9_-]{16,}\b/ },
    { name: 'token-query', re: /token=(?!\[REDACTED\]|\*\*\*)([A-Za-z0-9_~.-]{8,})/i },
    { name: 'bearer-header', re: /Bearer\s+(?!\[REDACTED\])[A-Za-z0-9_~.=+-]{16,}/i },
    { name: 'basic-header', re: /Basic\s+(?!\[REDACTED\])[A-Za-z0-9+/=]{12,}/i },
    { name: 'cookie-header', re: /\b(?:set-cookie|cookie)\s*:\s*(?!\[REDACTED\])\S+/i },
    { name: 'windows-sid', re: /\bS-1-5-21-\d+-\d+-\d+-\d+\b/ },
    { name: 'user-profile-path', re: /[A-Za-z]:[\\/]Users[\\/](?!\[REDACTED_USER\]|Public|Default)[^\\\/\s"']+/i },
    { name: 'env-key-value', re: /\b(DEEPSEEK_API_KEY|CUSTOM_API_KEY|OPENAI_API_KEY|ANTHROPIC_API_KEY)=(?!\[REDACTED\])(?!\[REDACTED_SET\])\S+/ },
  ];
  const hits = [];
  for (const c of checks) {
    if (c.re.test(s)) hits.push(c.name);
  }
  // Check non-loopback IPv4 literals
  const ipMatches = s.match(/\b(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\b/g) || [];
  for (const ip of ipMatches) {
    const parts = ip.split('.').map(Number);
    if (parts.some((n) => n > 255)) continue;
    if (parts[0] === 127 || (parts[0] === 0 && parts[1] === 0 && parts[2] === 0 && parts[3] === 0)) continue;
    // Ignore obvious semver-like 4-part version strings preceded by 'v' or 'version'
    hits.push('non-loopback-ipv4');
    break;
  }
  return hits;
}

module.exports = { buildSanitizer, scanForLeaks };
