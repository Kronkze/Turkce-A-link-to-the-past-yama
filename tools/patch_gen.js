const { crc32 } = require('./rom_utils');

// =============================================================================
// BPS (Beat Patch System v1) Encoder & Decoder (Official byuu/near spec)
// =============================================================================

function writeBpsNumber(out, data) {
  let n = data;
  while (true) {
    const x = n & 0x7F;
    n = Math.floor(n / 128);
    if (n === 0) {
      out.push(0x80 | x);
      break;
    }
    out.push(x);
    n -= 1;
  }
}

function readBpsNumber(buf, state) {
  let data = 0;
  let shift = 1;
  while (true) {
    const x = buf[state.pos++];
    data += (x & 0x7F) * shift;
    if (x & 0x80) break;
    shift *= 128;
    data += shift;
  }
  return data;
}

/**
 * Create a compact, spec-compliant BPS v1 patch from sourceBuf -> targetBuf.
 * Uses SourceRead (0), TargetRead (1), and TargetCopy (3) for RLE runs.
 */
function createBpsPatch(sourceBuf, targetBuf) {
  const out = [0x42, 0x50, 0x53, 0x31]; // "BPS1"
  writeBpsNumber(out, sourceBuf.length);
  writeBpsNumber(out, targetBuf.length);
  writeBpsNumber(out, 0); // 0 metadata for maximum patcher/emulator compatibility

  let targetPos = 0;
  let targetRelOffset = 0;
  const targetLen = targetBuf.length;
  const sourceLen = sourceBuf.length;

  while (targetPos < targetLen) {
    // 1. SourceRead run (bytes identical to source at same offset)
    if (targetPos < sourceLen && targetBuf[targetPos] === sourceBuf[targetPos]) {
      let run = 0;
      while (targetPos + run < targetLen && targetPos + run < sourceLen &&
             targetBuf[targetPos + run] === sourceBuf[targetPos + run]) {
        run++;
      }
      writeBpsNumber(out, ((run - 1) * 4) | 0); // Action 0: SourceRead
      targetPos += run;
      continue;
    }

    // 2. Check for 1-byte RLE run via TargetCopy (only if targetPos > 0 and repeating previous byte >= 8 times)
    if (targetPos > 0 && targetBuf[targetPos] === targetBuf[targetPos - 1]) {
      let rle = 0;
      const val = targetBuf[targetPos - 1];
      while (targetPos + rle < targetLen && targetBuf[targetPos + rle] === val) {
        rle++;
      }
      if (rle >= 8) {
        const desiredOffset = targetPos - 1;
        const delta = desiredOffset - targetRelOffset;
        writeBpsNumber(out, ((rle - 1) * 4) | 3); // Action 3: TargetCopy
        const encodedDelta = delta < 0 ? ((-delta) * 2) | 1 : (delta * 2);
        writeBpsNumber(out, encodedDelta);
        targetRelOffset = desiredOffset + rle;
        targetPos += rle;
        continue;
      }
    }

    // 3. TargetRead literal run until a worthwhile SourceRead (>= 6 bytes) or RLE (>= 12 bytes) appears
    const start = targetPos;
    targetPos++;
    while (targetPos < targetLen) {
      // Stop if SourceRead match of >= 6 bytes begins here
      if (targetPos < sourceLen && targetBuf[targetPos] === sourceBuf[targetPos]) {
        let m = 0;
        while (m < 6 && targetPos + m < targetLen && targetPos + m < sourceLen &&
               targetBuf[targetPos + m] === sourceBuf[targetPos + m]) {
          m++;
        }
        if (m >= 6) break;
      }
      // Stop if RLE run of >= 12 bytes begins here
      if (targetBuf[targetPos] === targetBuf[targetPos - 1]) {
        let r = 0;
        const val = targetBuf[targetPos - 1];
        while (r < 12 && targetPos + r < targetLen && targetBuf[targetPos + r] === val) {
          r++;
        }
        if (r >= 12) break;
      }
      targetPos++;
    }
    const litLen = targetPos - start;
    writeBpsNumber(out, ((litLen - 1) * 4) | 1); // Action 1: TargetRead
    for (let i = start; i < targetPos; i++) out.push(targetBuf[i]);
  }

  // Footer: sourceCRC32, targetCRC32, patchCRC32
  const patchBody = Buffer.alloc(out.length + 12);
  for (let i = 0; i < out.length; i++) patchBody[i] = out[i];
  patchBody.writeUInt32LE(crc32(sourceBuf), out.length);
  patchBody.writeUInt32LE(crc32(targetBuf), out.length + 4);
  const patchCrc = crc32(patchBody.subarray(0, out.length + 8));
  patchBody.writeUInt32LE(patchCrc, out.length + 8);
  return patchBody;
}

/**
 * Apply and strictly verify a BPS v1 patch in memory.
 */
function applyBpsPatch(sourceBuf, patchBuf) {
  if (patchBuf.subarray(0, 4).toString('ascii') !== 'BPS1') {
    throw new Error('Invalid BPS magic header');
  }
  const footerStart = patchBuf.length - 12;
  const expectedPatchCrc = patchBuf.readUInt32LE(footerStart + 8);
  const actualPatchCrc = crc32(patchBuf.subarray(0, footerStart + 8));
  if (actualPatchCrc !== expectedPatchCrc) {
    throw new Error('BPS patch CRC32 check failed');
  }
  const expectedSrcCrc = patchBuf.readUInt32LE(footerStart);
  if (crc32(sourceBuf) !== expectedSrcCrc) {
    throw new Error('BPS source ROM CRC32 mismatch');
  }

  const state = { pos: 4 };
  const srcSize = readBpsNumber(patchBuf, state);
  const dstSize = readBpsNumber(patchBuf, state);
  const metaSize = readBpsNumber(patchBuf, state);
  state.pos += metaSize;

  if (srcSize !== sourceBuf.length) {
    throw new Error(`BPS source size mismatch (${sourceBuf.length} vs ${srcSize})`);
  }

  const target = Buffer.alloc(dstSize);
  let outputOffset = 0;
  let sourceRelOffset = 0;
  let targetRelOffset = 0;

  while (state.pos < footerStart) {
    const data = readBpsNumber(patchBuf, state);
    const command = data & 3;
    const length = Math.floor(data / 4) + 1;

    if (command === 0) { // SourceRead
      for (let i = 0; i < length; i++) {
        target[outputOffset] = sourceBuf[outputOffset];
        outputOffset++;
      }
    } else if (command === 1) { // TargetRead
      for (let i = 0; i < length; i++) {
        target[outputOffset++] = patchBuf[state.pos++];
      }
    } else if (command === 2) { // SourceCopy
      const d = readBpsNumber(patchBuf, state);
      sourceRelOffset += (d & 1 ? -1 : 1) * Math.floor(d / 2);
      for (let i = 0; i < length; i++) {
        target[outputOffset++] = sourceBuf[sourceRelOffset++];
      }
    } else { // TargetCopy
      const d = readBpsNumber(patchBuf, state);
      targetRelOffset += (d & 1 ? -1 : 1) * Math.floor(d / 2);
      for (let i = 0; i < length; i++) {
        target[outputOffset++] = target[targetRelOffset++];
      }
    }
  }

  const expectedDstCrc = patchBuf.readUInt32LE(footerStart + 4);
  if (crc32(target) !== expectedDstCrc) {
    throw new Error('BPS target ROM CRC32 mismatch after patching');
  }
  return target;
}

// =============================================================================
// IPS Encoder & Decoder (with RLE support and EOF-offset guard)
// =============================================================================

function createIpsPatch(sourceBuf, targetBuf) {
  if (targetBuf.length > 0xFFFFFF) {
    throw new Error('Target exceeds IPS 16MB maximum size');
  }
  const chunks = [Buffer.from('PATCH', 'ascii')];
  const srcLen = sourceBuf.length;
  const dstLen = targetBuf.length;

  let pos = 0;
  while (pos < dstLen) {
    // Skip identical bytes (only inside source range)
    if (pos < srcLen && targetBuf[pos] === sourceBuf[pos]) {
      pos++;
      continue;
    }

    // Check RLE run (useful for large 0xFF expanded space!)
    const val = targetBuf[pos];
    let rle = 0;
    while (pos + rle < dstLen && targetBuf[pos + rle] === val && rle < 0xFFFF) {
      rle++;
    }
    if (rle >= 16) {
      let off = pos;
      // Guard against IPS "EOF" magic offset 0x454F46
      if (off === 0x454F46) {
        const hdr = Buffer.alloc(6);
        hdr[0] = ((off - 1) >>> 16) & 0xFF;
        hdr[1] = ((off - 1) >>> 8) & 0xFF;
        hdr[2] = (off - 1) & 0xFF;
        hdr.writeUInt16BE(1, 3);
        hdr[5] = targetBuf[off - 1];
        chunks.push(hdr);
        pos++;
        continue;
      }
      const rec = Buffer.alloc(8);
      rec[0] = (off >>> 16) & 0xFF;
      rec[1] = (off >>> 8) & 0xFF;
      rec[2] = off & 0xFF;
      rec.writeUInt16BE(0, 3);      // size=0 -> RLE record
      rec.writeUInt16BE(rle, 5);    // count
      rec[7] = val;
      chunks.push(rec);
      pos += rle;
      continue;
    }

    // Normal diff record (up to 0xFFFF bytes, stopping on >= 8 identical bytes or >= 16 RLE bytes)
    let start = pos;
    if (start === 0x454F46) start--; // Guard EOF offset
    pos++;
    while (pos < dstLen && (pos - start) < 0xFFFE) {
      if (pos < srcLen && targetBuf[pos] === sourceBuf[pos]) {
        let same = 0;
        while (same < 8 && pos + same < srcLen && pos + same < dstLen &&
               targetBuf[pos + same] === sourceBuf[pos + same]) {
          same++;
        }
        if (same >= 8) break;
      }
      let r = 0;
      const v = targetBuf[pos];
      while (r < 16 && pos + r < dstLen && targetBuf[pos + r] === v) r++;
      if (r >= 16) break;
      pos++;
    }
    const len = pos - start;
    const hdr = Buffer.alloc(5);
    hdr[0] = (start >>> 16) & 0xFF;
    hdr[1] = (start >>> 8) & 0xFF;
    hdr[2] = start & 0xFF;
    hdr.writeUInt16BE(len, 3);
    chunks.push(hdr, targetBuf.subarray(start, pos));
  }

  chunks.push(Buffer.from('EOF', 'ascii'));
  return Buffer.concat(chunks);
}

function applyIpsPatch(sourceBuf, patchBuf) {
  if (patchBuf.subarray(0, 5).toString('ascii') !== 'PATCH') {
    throw new Error('Invalid IPS header');
  }
  // First pass to compute target size
  let maxLen = sourceBuf.length;
  let p = 5;
  while (p + 3 <= patchBuf.length) {
    if (patchBuf[p] === 0x45 && patchBuf[p + 1] === 0x4F && patchBuf[p + 2] === 0x46) break;
    const off = (patchBuf[p] << 16) | (patchBuf[p + 1] << 8) | patchBuf[p + 2];
    const size = patchBuf.readUInt16BE(p + 3);
    p += 5;
    if (size === 0) {
      const rleLen = patchBuf.readUInt16BE(p);
      p += 3;
      if (off + rleLen > maxLen) maxLen = off + rleLen;
    } else {
      p += size;
      if (off + size > maxLen) maxLen = off + size;
    }
  }

  const out = Buffer.alloc(maxLen, 0);
  sourceBuf.copy(out, 0);

  p = 5;
  while (p + 3 <= patchBuf.length) {
    if (patchBuf[p] === 0x45 && patchBuf[p + 1] === 0x4F && patchBuf[p + 2] === 0x46) break;
    const off = (patchBuf[p] << 16) | (patchBuf[p + 1] << 8) | patchBuf[p + 2];
    const size = patchBuf.readUInt16BE(p + 3);
    p += 5;
    if (size === 0) {
      const rleLen = patchBuf.readUInt16BE(p);
      const val = patchBuf[p + 2];
      p += 3;
      out.fill(val, off, off + rleLen);
    } else {
      patchBuf.copy(out, off, p, p + size);
      p += size;
    }
  }
  return out;
}

module.exports = { createBpsPatch, applyBpsPatch, createIpsPatch, applyIpsPatch };
