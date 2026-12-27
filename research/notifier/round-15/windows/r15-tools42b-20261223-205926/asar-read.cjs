'use strict';
const fs = require('node:fs');
const path = require('node:path');
const [archive, mode, target, output] = process.argv.slice(2);
const fd = fs.openSync(archive, 'r');
try {
  const sizeBuf = Buffer.alloc(8);
  fs.readSync(fd, sizeBuf, 0, 8, 0);
  const headerPickleSize = sizeBuf.readUInt32LE(4);
  const jsonLengthBuf = Buffer.alloc(4);
  fs.readSync(fd, jsonLengthBuf, 0, 4, 12);
  const jsonBuf = Buffer.alloc(jsonLengthBuf.readUInt32LE(0));
  fs.readSync(fd, jsonBuf, 0, jsonBuf.length, 16);
  const header = JSON.parse(jsonBuf.toString('utf8'));
  const base = 8 + headerPickleSize;
  function walk(node, prefix = '') {
    for (const [name, entry] of Object.entries(node.files || {})) {
      const rel = prefix ? `${prefix}/${name}` : name;
      if (entry.files) {
        if (mode === 'children' && rel === target) process.stdout.write(`${Object.keys(entry.files).join('\n')}\n`);
        walk(entry, rel);
      }
      else if (mode === 'find') {
        if (rel.includes(target)) process.stdout.write(`${rel}\t${entry.size || 0}\n`);
      } else if (mode === 'extract' && rel === target && !entry.unpacked) {
        const buf = Buffer.alloc(entry.size);
        fs.readSync(fd, buf, 0, entry.size, base + Number(entry.offset));
        fs.mkdirSync(path.dirname(output), { recursive: true });
        fs.writeFileSync(output, buf);
        process.stdout.write(`extracted ${rel} ${entry.size}\n`);
      }
    }
  }
  walk(header);
} finally {
  fs.closeSync(fd);
}
