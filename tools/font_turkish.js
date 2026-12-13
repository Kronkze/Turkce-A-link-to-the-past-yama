const fs = require('fs');
const path = require('path');
const { lorom24ToPc } = require('./rom_utils');

const FONT_GLYPHS_PATH = path.resolve(__dirname, '..', 'font', 'turkish_glyphs.json');
const PREVIEW_PATH = path.resolve(__dirname, '..', 'font', 'turkish_preview.txt');

// Relocated dialogue font in Bank $20
const RELOC_FONT_ADDR = 0x208000;   // PC 0x100000 (4096 bytes = 128 8x16 glyphs)
const RELOC_WIDTH_ADDR = 0x209000;  // PC 0x101000 (128 bytes = VWF widths)

const ORIG_FONT_PC = 0x070000;      // $0E:8000
const ORIG_WIDTH_PC = 0x074ADF;     // $0E:CADF

const PIXEL_MAP = { '.': 0, ':': 1, '#': 2, '@': 3 };

function encode2bppTile(rows8) {
  if (rows8.length !== 8) throw new Error(`Expected 8 rows, got ${rows8.length}`);
  const out = Buffer.alloc(16, 0);
  for (let y = 0; y < 8; y++) {
    const line = rows8[y];
    if (line.length !== 8) throw new Error(`Expected 8 pixels in row ${y}, got "${line}" (len ${line.length})`);
    let bp0 = 0, bp1 = 0;
    for (let x = 0; x < 8; x++) {
      const v = PIXEL_MAP[line[x]];
      if (v === undefined) throw new Error(`Invalid pixel char "${line[x]}"`);
      const bit = 7 - x;
      if (v & 1) bp0 |= (1 << bit);
      if (v & 2) bp1 |= (1 << bit);
    }
    out[y * 2] = bp0;
    out[y * 2 + 1] = bp1;
  }
  return out;
}

function decode2bppTile(buf, offset) {
  const rows = [];
  for (let y = 0; y < 8; y++) {
    const bp0 = buf[offset + y * 2];
    const bp1 = buf[offset + y * 2 + 1];
    let s = '';
    for (let x = 7; x >= 0; x--) {
      const v = ((bp0 >> x) & 1) | (((bp1 >> x) & 1) << 1);
      s += ['.', ':', '#', '@'][v];
    }
    rows.push(s);
  }
  return rows;
}

/**
 * Install relocated dialogue font + 12 Turkish glyphs + VWF width table into expanded ROM.
 * Leaves original $0E:8000 font (and 8x8 credits/map font at $0E:8C60) 100% untouched.
 */
function buildTurkishFont(romBuf) {
  const fontPc = lorom24ToPc(RELOC_FONT_ADDR);
  const widthPc = lorom24ToPc(RELOC_WIDTH_ADDR);

  // 1. Copy vanilla 4KB font sheet and clear slots 0x66..0x7F in the Bank $20 copy
  romBuf.copy(romBuf, fontPc, ORIG_FONT_PC, ORIG_FONT_PC + 0x1000);
  for (let slot = 0x66; slot <= 0x7F; slot++) {
    const row = slot >> 4;
    const col = slot & 0x0F;
    const topOff = fontPc + row * 0x200 + col * 16;
    const botOff = topOff + 0x100;
    romBuf.fill(0x00, topOff, topOff + 16);
    romBuf.fill(0x00, botOff, botOff + 16);
  }

  // 2. Copy vanilla VWF width table (0x00..0x65 = 102 bytes) and default rest to 6
  romBuf.fill(6, widthPc, widthPc + 128);
  romBuf.copy(romBuf, widthPc, ORIG_WIDTH_PC, ORIG_WIDTH_PC + 0x66);

  // 3. Encode and install the 12 Turkish glyphs
  const spec = JSON.parse(fs.readFileSync(FONT_GLYPHS_PATH, 'utf8'));
  const previewLines = ['=== ALTTP Türkçe 8x16 2bpp VWF Font Önizlemesi ===', ''];

  for (const g of spec.glyphs) {
    const slot = parseInt(g.fontSlot, 16);
    const textCode = parseInt(g.textCode, 16);
    if (g.pixels.length !== 16) {
      throw new Error(`Glyph '${g.char}' must have 16 pixel rows, got ${g.pixels.length}`);
    }
    const topTile = encode2bppTile(g.pixels.slice(0, 8));
    const botTile = encode2bppTile(g.pixels.slice(8, 16));

    const row = slot >> 4;
    const col = slot & 0x0F;
    const topOff = fontPc + row * 0x200 + col * 16;
    const botOff = topOff + 0x100;

    topTile.copy(romBuf, topOff);
    botTile.copy(romBuf, botOff);
    romBuf[widthPc + slot] = g.width;

    // Verify round-trip decode
    const decTop = decode2bppTile(romBuf, topOff);
    const decBot = decode2bppTile(romBuf, botOff);
    const decAll = [...decTop, ...decBot];
    for (let y = 0; y < 16; y++) {
      if (decAll[y] !== g.pixels[y]) {
        throw new Error(`Round-trip mismatch on glyph '${g.char}' row ${y}`);
      }
    }

    previewLines.push(`Char '${g.char}' | TextCode 0x${textCode.toString(16).toUpperCase()} | FontSlot 0x${slot.toString(16).toUpperCase()} | Width ${g.width}px`);
    previewLines.push(...decAll.map(r => '  ' + r));
    previewLines.push('');
  }

  fs.writeFileSync(PREVIEW_PATH, previewLines.join('\n'), 'utf8');

  // 4. Also install 6 uppercase Turkish glyphs (Ç, Ğ, İ, Ö, Ş, Ü) into unused File Select slots of $0E:8000
  //    (Dialogues read from Bank $20:8000, Credits/Map 8x8 font starts at 0x66, File Select uses 0x00-0x51, 0x59-0x61, 0x76-0x7F)
  //    Slots used: 0x62=Ç, 0x52=Ğ, 0x63=İ (centered), 0x64=Ö, 0x65=Ş, 0x53=Ü
  const fsSlotMap = { 'Ç': 0x62, 'Ğ': 0x52, 'İ': 0x63, 'Ö': 0x64, 'Ş': 0x65, 'Ü': 0x53 };
  const centeredI = [
    '..:::...',
    '..:#:...',
    '..:::...',
    '..:#:...',
    '..:#:...',
    '..:#:...',
    '..:#:...',
    '..:#:...',
    '..:#:...',
    '..:#:...',
    '..:#:...',
    '..:#:...',
    '..:#:...',
    '..:::...',
    '........',
    '........'
  ];
  for (const g of spec.glyphs) {
    const fsSlot = fsSlotMap[g.char];
    if (fsSlot === undefined) continue;
    const rows = g.char === 'İ' ? centeredI : g.pixels;
    const topTile = encode2bppTile(rows.slice(0, 8));
    const botTile = encode2bppTile(rows.slice(8, 16));
    const row = fsSlot >> 4;
    const col = fsSlot & 0x0F;
    const topOff = ORIG_FONT_PC + row * 0x200 + col * 16;
    const botOff = topOff + 0x100;
    topTile.copy(romBuf, topOff);
    botTile.copy(romBuf, botOff);
  }

  return {
    glyphCount: spec.glyphs.length,
    fontAddr: RELOC_FONT_ADDR,
    widthAddr: RELOC_WIDTH_ADDR
  };
}

module.exports = {
  RELOC_FONT_ADDR,
  RELOC_WIDTH_ADDR,
  buildTurkishFont,
  encode2bppTile,
  decode2bppTile
};
