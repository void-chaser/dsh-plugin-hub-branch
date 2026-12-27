'use strict';
const fs = require('node:fs');
const [archive, prefix, pattern, extensions] = process.argv.slice(2);
const exts = new Set((extensions || '.js,.mjs,.cjs,.ts').split(','));
const rx = new RegExp(pattern, 'gu');
const fd = fs.openSync(archive, 'r');
let files = 0;
let matchedFiles = 0;
let hits = 0;
try {
  const head = Buffer.alloc(16);
  fs.readSync(fd, head, 0, 16, 0);
  const base = 8 + head.readUInt32LE(4);
  const json = Buffer.alloc(head.readUInt32LE(12));
  fs.readSync(fd, json, 0, json.length, 16);
  const root = JSON.parse(json.toString('utf8'));
  function walk(node, p = '') {
    for (const [name, entry] of Object.entries(node.files || {})) {
      const rel = p ? `${p}/${name}` : name;
      if (entry.files) { walk(entry, rel); continue; }
      if (!rel.startsWith(prefix) || entry.unpacked || entry.size > 12 * 1024 * 1024) continue;
      const dot = rel.lastIndexOf('.');
      if (dot < 0 || !exts.has(rel.slice(dot))) continue;
      files++;
      const buf = Buffer.alloc(entry.size);
      fs.readSync(fd, buf, 0, entry.size, base + Number(entry.offset));
      const text = buf.toString('utf8');
      let fileHits = 0;
      for (const m of text.matchAll(rx)) {
        hits++; fileHits++;
        if (fileHits <= 12) {
          const line = text.slice(0, m.index).split('\n').length;
          const start = Math.max(0, m.index - 80);
          const end = Math.min(text.length, m.index + m[0].length + 160);
          process.stdout.write(`${rel}:${line}: ${text.slice(start, end).replace(/\s+/gu, ' ')}\n`);
        }
      }
      if (fileHits > 0) matchedFiles++;
    }
  }
  walk(root);
  process.stdout.write(`SCANNED_FILES=${files} MATCHED_FILES=${matchedFiles} HITS=${hits}\n`);
} finally { fs.closeSync(fd); }
