const fs = require('fs');
const path = require('path');
const { lorom24ToPc, pcToLorom } = require('./rom_utils');
const { loadCharTable } = require('./extract_texts');
const { RELOC_WIDTH_ADDR } = require('./font_turkish');

const DIALOGUES_PATH = path.resolve(__dirname, '..', 'text', 'dialogues.json');
const MENU_ITEMS_PATH = path.resolve(__dirname, '..', 'text', 'menu_items.json');

const PTR_TABLE_ADDR = 0x20A000;    // $20:A000 (398 * 3 = 1194 bytes)
const TEXT_DATA_START_BANK = 0x21;  // Banks $21..$2F (up to 480 KB!)
const TEXT_DATA_MAX_BANK = 0x2F;
const MENU_ITEMS_PC = 0x06F1C9;     // $0D:F1C9

const MAX_LINE_PX = 168; // 21 tiles * 8 px

/**
 * Encode a human-readable dialogue string into ALTTP bytes.
 */
function encodeDialogue(str, tbl) {
  const bytes = [];
  let i = 0;
  while (i < str.length) {
    // 1. Curly-braced control code: {NAME}, {L2}, {SPEED:00}, {RAW:XX}
    if (str[i] === '{') {
      const close = str.indexOf('}', i + 1);
      if (close < 0) throw new Error(`Unclosed '{' in dialogue: ${str.slice(i, i + 20)}`);
      const inner = str.slice(i + 1, close);
      const [tag, argHex] = inner.split(':');
      if (tag === 'RAW') {
        bytes.push(parseInt(argHex, 16) & 0xFF);
      } else {
        const info = tbl.ctrlByName[tag];
        if (!info) throw new Error(`Unknown control tag {${inner}}`);
        bytes.push(info.code);
        if (info.args === 1) {
          if (argHex === undefined) throw new Error(`Control tag {${tag}} requires a 1-byte hex argument`);
          bytes.push(parseInt(argHex, 16) & 0xFF);
        }
      }
      i = close + 1;
      continue;
    }

    // 2. Bracketed special glyph: [...], [A], [B], [X], [Y], [UP], [HYL1], [LINK1], [H1]...
    if (str[i] === '[') {
      const close = str.indexOf(']', i + 1);
      if (close > i) {
        const token = str.slice(i, close + 1);
        if (tbl.charToByte[token] !== undefined) {
          bytes.push(tbl.charToByte[token]);
          i = close + 1;
          continue;
        }
      }
    }

    // 3. Regular single character (including Turkish Ç,Ğ,İ,Ö,Ş,Ü,ç,ğ,ı,ö,ş,ü)
    const ch = str[i];
    // Handle ellipsis Unicode char '…' gracefully as [...]
    if (ch === '…') {
      bytes.push(0x43);
      i++;
      continue;
    }
    const code = tbl.charToByte[ch];
    if (code === undefined) {
      throw new Error(`Unsupported character '${ch}' (U+${ch.charCodeAt(0).toString(16).toUpperCase()}) in dialogue: ${str.slice(Math.max(0, i - 10), i + 15)}`);
    }
    bytes.push(code);
    i++;
  }

  // Ensure every dialogue ends with 0x7F ({END})
  if (bytes.length === 0 || bytes[bytes.length - 1] !== 0x7F) {
    bytes.push(0x7F);
  }
  return bytes;
}

/**
 * Validate line pixel widths of a dialogue using the exact VWF width table in ROM ($20:9000).
 */
function checkDialogueWidths(id, bytes, romBuf) {
  const widthPc = lorom24ToPc(RELOC_WIDTH_ADDR);
  const warnings = [];
  let linePx = 0;
  let lineNum = 1;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 0x74 || b === 0x75 || b === 0x76 || b === 0x73 || b === 0x7D) {
      // L1, L2, L3, SCROLL, CLEAR reset horizontal pixel position
      if (linePx > MAX_LINE_PX) warnings.push(`Dialogue #${id} line ${lineNum} = ${linePx}px (> ${MAX_LINE_PX}px)`);
      linePx = 0;
      lineNum++;
    } else if (b === 0x6A) {
      // {NAME} can be up to 4 chars (~24px)
      linePx += 24;
    } else if (b >= 0x67 && b <= 0x7F) {
      // Skip 1-byte argument if applicable
      if (b === 0x6B || b === 0x6C || b === 0x6D || b === 0x6E || b === 0x77 || b === 0x78 || b === 0x79 || b === 0x7A) {
        i++;
      }
    } else if (b >= 0xE9 && b <= 0xF4) {
      const slot = b - 0x83;
      linePx += romBuf[widthPc + slot];
    } else if (b < 0x67) {
      linePx += romBuf[widthPc + b];
    }
  }
  if (linePx > MAX_LINE_PX) warnings.push(`Dialogue #${id} line ${lineNum} = ${linePx}px (> ${MAX_LINE_PX}px)`);
  return warnings;
}

const MENU_TR_FALLBACK = {
  'Ç': 'C', 'Ğ': 'G', 'İ': 'I', 'Ö': 'O', 'Ş': 'S', 'Ü': 'U',
  'ç': 'C', 'ğ': 'G', 'ı': 'I', 'ö': 'O', 'ş': 'S', 'ü': 'U'
};

function encodeMenuLine(lineStr) {
  const words = [];
  let i = 0;
  while (i < lineStr.length) {
    if (lineStr[i] === '{') {
      const close = lineStr.indexOf('}', i + 1);
      if (close < 0) throw new Error(`Unclosed '{' in menu item "${lineStr}"`);
      words.push(parseInt(lineStr.slice(i + 1, close), 16) & 0xFFFF);
      i = close + 1;
      continue;
    }
    let ch = lineStr[i++];
    if (MENU_TR_FALLBACK[ch]) ch = MENU_TR_FALLBACK[ch];
    ch = ch.toUpperCase();
    if (ch === ' ') {
      words.push(0x24F5);
    } else if (ch === '-') {
      words.push(0x256A);
    } else if (ch >= 'A' && ch <= 'Z') {
      words.push(0x2550 + (ch.charCodeAt(0) - 65));
    } else {
      throw new Error(`Unsupported menu item char '${ch}' in "${lineStr}"`);
    }
  }
  if (words.length > 8) {
    throw new Error(`Menu item line "${lineStr}" exceeds 8 tiles (${words.length})`);
  }
  while (words.length < 8) words.push(0x24F5);
  return words;
}

function packAllTexts(romBuf) {
  const tbl = loadCharTable();
  const dlgData = JSON.parse(fs.readFileSync(DIALOGUES_PATH, 'utf8'));
  const menuData = JSON.parse(fs.readFileSync(MENU_ITEMS_PATH, 'utf8'));

  const ptrTablePc = lorom24ToPc(PTR_TABLE_ADDR);
  let curBank = TEXT_DATA_START_BANK;
  let curAddr = 0x8000;
  let totalBytes = 0;
  let translatedDialogues = 0;
  const allWarnings = [];

  for (let i = 0; i < dlgData.dialogues.length; i++) {
    const d = dlgData.dialogues[i];
    const isTr = d.tr !== null && d.tr !== undefined && d.tr !== '';
    const srcText = isTr ? d.tr : d.en;
    if (isTr) translatedDialogues++;

    const encoded = encodeDialogue(srcText, tbl);
    if (isTr) {
      allWarnings.push(...checkDialogueWidths(d.id, encoded, romBuf));
    }

    // Never allow a single dialogue to cross a 32KB LoROM bank boundary ($FFFF -> next bank)
    if (curAddr + encoded.length > 0xFFFF) {
      curBank++;
      curAddr = 0x8000;
      if (curBank > TEXT_DATA_MAX_BANK) {
        throw new Error(`Dialogue text overflowed Bank $${TEXT_DATA_MAX_BANK.toString(16)}`);
      }
    }

    // Write 24-bit pointer into $20:A000 + i*3
    const pOff = ptrTablePc + i * 3;
    romBuf[pOff] = curAddr & 0xFF;
    romBuf[pOff + 1] = (curAddr >>> 8) & 0xFF;
    romBuf[pOff + 2] = curBank & 0xFF;

    // Write dialogue bytes into expanded ROM
    const destPc = lorom24ToPc((curBank << 16) | curAddr);
    for (let b = 0; b < encoded.length; b++) {
      romBuf[destPc + b] = encoded[b];
    }

    curAddr += encoded.length;
    totalBytes += encoded.length;
  }

  // Write sentinel pointer at index 397 (pointing to 0xFF terminator)
  const sentOff = ptrTablePc + dlgData.dialogues.length * 3;
  romBuf[sentOff] = curAddr & 0xFF;
  romBuf[sentOff + 1] = (curAddr >>> 8) & 0xFF;
  romBuf[sentOff + 2] = curBank & 0xFF;

  // Pack Pause Menu Item Names
  let translatedMenuItems = 0;
  for (const item of menuData.items) {
    if (item.trTop !== null || item.trBot !== null) {
      translatedMenuItems++;
      const topWords = encodeMenuLine(item.trTop !== null ? item.trTop : item.enTop);
      const botWords = encodeMenuLine(item.trBot !== null ? item.trBot : item.enBot);
      const pc = MENU_ITEMS_PC + item.id * 32;
      for (let k = 0; k < 8; k++) romBuf.writeUInt16LE(topWords[k], pc + k * 2);
      for (let k = 0; k < 8; k++) romBuf.writeUInt16LE(botWords[k], pc + 16 + k * 2);
    }
  }

  return {
    totalDialogues: dlgData.dialogues.length,
    translatedDialogues,
    translatedMenuItems,
    totalBytes,
    endLorom: `$${curBank.toString(16).toUpperCase()}:${curAddr.toString(16).toUpperCase().padStart(4, '0')}`,
    warnings: allWarnings
  };
}

module.exports = { encodeDialogue, packAllTexts };
