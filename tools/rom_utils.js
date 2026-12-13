const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROM_FILENAME = 'Legend of Zelda, The - A Link to the Past (USA).sfc';
const ORIGINAL_ROM_CANDIDATES = [
  path.resolve(__dirname, '..', ROM_FILENAME),
  path.resolve(__dirname, '..', '..', ROM_FILENAME)
];
const ORIGINAL_ROM_PATH = ORIGINAL_ROM_CANDIDATES.find(p => fs.existsSync(p)) || ORIGINAL_ROM_CANDIDATES[0];
const EXPECTED_CRC32 = 0x777AAC2F;
const EXPECTED_SIZE = 1048576; // 1 MiB (unheadered)

// Standard IEEE 802.3 CRC32 table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) {
    c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xFF] ^ (crc >>> 8);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function loromToPc(bank, addr) {
  const b = bank & 0x7F;
  if (addr < 0x8000 || addr > 0xFFFF) {
    throw new Error(`Invalid LoROM address $${bank.toString(16)}:${addr.toString(16)}`);
  }
  return b * 0x8000 + (addr - 0x8000);
}

function lorom24ToPc(addr24) {
  const bank = (addr24 >>> 16) & 0xFF;
  const addr = addr24 & 0xFFFF;
  return loromToPc(bank, addr);
}

function pcToLorom(pc) {
  const bank = Math.floor(pc / 0x8000);
  const addr = 0x8000 + (pc % 0x8000);
  return {
    bank,
    addr,
    addr24: (bank << 16) | addr,
    str: `$${bank.toString(16).toUpperCase().padStart(2, '0')}:${addr.toString(16).toUpperCase().padStart(4, '0')}`
  };
}

function loadOriginalRom(romPath = ORIGINAL_ROM_PATH) {
  const buf = fs.readFileSync(romPath);
  if (buf.length !== EXPECTED_SIZE) {
    throw new Error(`Unexpected ROM size ${buf.length}, expected ${EXPECTED_SIZE} (unheadered 1MB USA v1.0).`);
  }
  const actualCrc = crc32(buf);
  if (actualCrc !== EXPECTED_CRC32) {
    throw new Error(`ROM CRC32 mismatch: got ${actualCrc.toString(16).toUpperCase()}, expected ${EXPECTED_CRC32.toString(16).toUpperCase()}.`);
  }
  return buf;
}

/**
 * Expand 1 MiB (32 LoROM banks: $00-$1F) -> 2 MiB (64 LoROM banks: $00-$3F)
 * Fills new space with 0xFF and updates internal SNES header ROM size byte ($00:FFD7 / PC 0x7FD7) from 0x0A to 0x0B.
 */
function expandRomTo2MB(srcBuf) {
  const expanded = Buffer.alloc(2 * 1024 * 1024, 0xFF);
  srcBuf.copy(expanded, 0);
  // Update internal LoROM header ROM Size byte at PC 0x7FD7: 0x0A (1MB) -> 0x0B (2MB)
  expanded[0x7FD7] = 0x0B;
  return expanded;
}

/**
 * Recalculate and write SNES LoROM internal checksum & complement at PC 0x7FDC..0x7FDF.
 * Works accurately for any power-of-2 ROM size (1MB, 2MB, 4MB).
 */
function updateSnesChecksum(romBuf) {
  // Neutralize checksum + complement bytes so they always sum to 0x01FE (0xFF + 0xFF + 0x00 + 0x00)
  romBuf[0x7FDC] = 0xFF;
  romBuf[0x7FDD] = 0xFF;
  romBuf[0x7FDE] = 0x00;
  romBuf[0x7FDF] = 0x00;

  let sum = 0;
  for (let i = 0; i < romBuf.length; i++) {
    sum = (sum + romBuf[i]) & 0xFFFF;
  }
  const checksum = sum & 0xFFFF;
  const complement = (checksum ^ 0xFFFF) & 0xFFFF;

  romBuf.writeUInt16LE(complement, 0x7FDC);
  romBuf.writeUInt16LE(checksum, 0x7FDE);
  return { checksum, complement };
}

function sha1(buf) {
  return crypto.createHash('sha1').update(buf).digest('hex').toUpperCase();
}

module.exports = {
  ORIGINAL_ROM_PATH,
  EXPECTED_CRC32,
  EXPECTED_SIZE,
  crc32,
  sha1,
  loromToPc,
  lorom24ToPc,
  pcToLorom,
  loadOriginalRom,
  expandRomTo2MB,
  updateSnesChecksum
};
