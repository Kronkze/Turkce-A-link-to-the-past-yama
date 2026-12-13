const fs = require('fs');
const path = require('path');

const UI_MENUS_PATH = path.resolve(__dirname, '..', 'text', 'ui_menus.json');

// File Select 8x16 VRAM tile map (attr = 0x1800)
// Standard letters: A..P = 0x00..0x0F, Q..Z = 0x20..0x29, centered I = 0xAF (slot 0x5F)
// Turkish uppercase installed in $0E:8000 unused slots:
//   Ç=0x62(0xC2), Ğ=0x52(0xA2), İ=0x63(0xC3), Ö=0x64(0xC4), Ş=0x65(0xC5), Ü=0x53(0xA3)
const FS_TOP_TILE = {
  'A': 0x00, 'B': 0x01, 'C': 0x02, 'D': 0x03, 'E': 0x04, 'F': 0x05, 'G': 0x06, 'H': 0x07,
  'I': 0xAF, 'J': 0x09, 'K': 0x0A, 'L': 0x0B, 'M': 0x0C, 'N': 0x0D, 'O': 0x0E, 'P': 0x0F,
  'Q': 0x20, 'R': 0x21, 'S': 0x22, 'T': 0x23, 'U': 0x24, 'V': 0x25, 'W': 0x26, 'X': 0x27,
  'Y': 0x28, 'Z': 0x29,
  'Ç': 0xC2, 'Ğ': 0xA2, 'İ': 0xC3, 'Ö': 0xC4, 'Ş': 0xC5, 'Ü': 0xA3,
  '!': 0xC1, '?': 0x6F, '-': 0x80, '.': 0x81, ',': 0x82,
  '>': 0x84, '(': 0x85, ')': 0x86, '<': 0xAA, ' ': 0xA9
};

function encodeFileSelectPair(str, expectedLen) {
  let s = str;
  if (s.length > expectedLen) {
    throw new Error(`File Select string "${s}" length ${s.length} > ${expectedLen}`);
  }
  while (s.length < expectedLen) s += ' ';
  const topWords = [];
  const botWords = [];
  for (const ch of s) {
    const t = FS_TOP_TILE[ch];
    if (t === undefined) {
      throw new Error(`Unsupported File Select char '${ch}' in "${str}"`);
    }
    topWords.push(0x1800 | t);
    // Space uses 0x18A9 (or 0x18B9), all other 8x16 glyphs have botTile = topTile + 0x10
    botWords.push(ch === ' ' ? 0x18A9 : (0x1800 | (t + 0x10)));
  }
  return { topWords, botWords };
}

const PAUSE_TR_MAP = { 'Ç':'C', 'Ğ':'G', 'İ':'I', 'Ö':'O', 'Ş':'S', 'Ü':'U' };

function encodePauseTiles(str, expectedLen, letterAttr, spaceWord) {
  const words = [];
  let i = 0;
  while (i < str.length) {
    if (str[i] === '{') {
      const close = str.indexOf('}', i + 1);
      if (close < 0) throw new Error(`Unclosed '{' in "${str}"`);
      words.push(parseInt(str.slice(i + 1, close), 16) & 0xFFFF);
      i = close + 1;
      continue;
    }
    let ch = str[i++];
    if (PAUSE_TR_MAP[ch]) ch = PAUSE_TR_MAP[ch];
    ch = ch.toUpperCase();
    if (ch === ' ') {
      words.push(spaceWord);
    } else if (ch >= 'A' && ch <= 'Z') {
      words.push(letterAttr | (0x50 + (ch.charCodeAt(0) - 65)));
    } else {
      throw new Error(`Unsupported Pause Menu char '${ch}' in "${str}"`);
    }
  }
  if (words.length > expectedLen) {
    throw new Error(`Pause Menu string "${str}" length ${words.length} > ${expectedLen}`);
  }
  while (words.length < expectedLen) words.push(spaceWord);
  return words;
}

function packUiMenus(romBuf) {
  const cfg = JSON.parse(fs.readFileSync(UI_MENUS_PATH, 'utf8'));

  // 1. File Select (Ana Menü) 8x16 stripe tables in Bank $0C
  for (const entry of cfg.fileSelect) {
    const topPc = parseInt(entry.topPc, 16);
    const botPc = topPc + entry.len * 2 + 4; // 4-byte VRAM stripe header separates top & bottom rows
    // Sanity check: the 4 bytes between top and bottom must look like a VRAM stripe header ($60xx..$67xx)
    const botVram = romBuf.readUInt16BE(botPc - 4);
    if (botVram < 0x6000 || botVram > 0x67FF) {
      throw new Error(`File Select "${entry.id}" bot stripe header mismatch at PC 0x${(botPc - 4).toString(16)}: 0x${botVram.toString(16)}`);
    }
    const { topWords, botWords } = encodeFileSelectPair(entry.tr, entry.len);
    for (let i = 0; i < entry.len; i++) {
      romBuf.writeUInt16LE(topWords[i], topPc + i * 2);
      romBuf.writeUInt16LE(botWords[i], botPc + i * 2);
    }
  }

  // 2. Pause Menu DO-box actions ($0D:F93B..$0D:F9E5, attr 0x2D00, space 0x2CF5)
  for (const act of cfg.pauseDoActions) {
    const pc = parseInt(act.pc, 16);
    const words = encodePauseTiles(act.tr, act.len, 0x2D00, 0x2CF5);
    for (let i = 0; i < act.len; i++) {
      romBuf.writeUInt16LE(words[i], pc + i * 2);
    }
  }

  // 3. Pause Menu Box Headers (PENDANTS, CRYSTALS, EQUIPMENT, DUNGEON ITEMS)
  for (const hdr of cfg.pauseBoxHeaders) {
    const pc = parseInt(hdr.pc, 16);
    const words = encodePauseTiles(hdr.tr, hdr.len, 0x2500, 0x24F5);
    for (let i = 0; i < hdr.len; i++) {
      romBuf.writeUInt16LE(words[i], pc + i * 2);
    }
  }

  return {
    fileSelectCount: cfg.fileSelect.length,
    pauseDoCount: cfg.pauseDoActions.length,
    pauseHeaderCount: cfg.pauseBoxHeaders.length
  };
}

module.exports = { packUiMenus };
