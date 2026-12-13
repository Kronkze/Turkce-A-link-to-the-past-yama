const fs = require('fs');
const path = require('path');
const { loadOriginalRom } = require('./rom_utils');

const CHAR_TABLE_PATH = path.resolve(__dirname, '..', 'font', 'char_table.json');
const DIALOGUES_OUT = path.resolve(__dirname, '..', 'text', 'dialogues.json');
const DICTIONARY_OUT = path.resolve(__dirname, '..', 'text', 'dictionary.json');
const MENU_ITEMS_OUT = path.resolve(__dirname, '..', 'text', 'menu_items.json');

const DICT_PTR_PC = 0x074703; // $0E:C703 (97 entries, 98 uint16 ptrs)
const DIALOGUE_BANK1_PC = 0x0E0000; // $1C:8000
const DIALOGUE_BANK2_PC = 0x075F40; // $0E:DF40
const MENU_ITEMS_PC = 0x06F1C9;     // $0D:F1C9 (35 entries * 32 bytes)

function loadCharTable() {
  const raw = JSON.parse(fs.readFileSync(CHAR_TABLE_PATH, 'utf8'));
  const byteToChar = {};
  const charToByte = {};
  for (const [hex, str] of Object.entries(raw.printable)) {
    const code = parseInt(hex, 16);
    byteToChar[code] = str;
    charToByte[str] = code;
  }
  const ctrlByCode = {};
  const ctrlByName = {};
  for (const [hex, info] of Object.entries(raw.controls)) {
    const code = parseInt(hex, 16);
    ctrlByCode[code] = info;
    ctrlByName[info.name] = { code, args: info.args };
  }
  return { byteToChar, charToByte, ctrlByCode, ctrlByName };
}

function extractDictionary(romBuf, byteToChar) {
  const entries = [];
  for (let i = 0; i < 97; i++) {
    const s = 0x070000 + (romBuf.readUInt16LE(DICT_PTR_PC + i * 2) - 0x8000);
    const e = 0x070000 + (romBuf.readUInt16LE(DICT_PTR_PC + (i + 1) * 2) - 0x8000);
    const rawBytes = Array.from(romBuf.subarray(s, e));
    const text = rawBytes.map(b => byteToChar[b] ?? `[RAW:${b.toString(16).padStart(2, '0')}]`).join('');
    entries.push({
      index: i,
      token: `0x${(0x88 + i).toString(16).toUpperCase()}`,
      text,
      bytes: rawBytes
    });
  }
  return entries;
}

function extractDialogues(romBuf, tbl, dictEntries) {
  const rawDialogues = [];
  const parseBank = (startPc, maxPc) => {
    let p = startPc;
    let cur = [];
    while (p < maxPc) {
      const b = romBuf[p++];
      if (b === 0x80 || b === 0xFF) break;
      cur.push(b);
      if (b === 0x7F) {
        rawDialogues.push(cur);
        cur = [];
      } else if (b >= 0x67 && b <= 0x7E) {
        const info = tbl.ctrlByCode[b];
        const argLen = info ? info.args : 0;
        for (let k = 0; k < argLen; k++) cur.push(romBuf[p++]);
      }
    }
  };

  parseBank(DIALOGUE_BANK1_PC, 0x0E8000);
  parseBank(DIALOGUE_BANK2_PC, 0x077FFF);

  // Decode bytes into human-editable string (expanding dictionary tokens!)
  const decoded = rawDialogues.map((bytes, id) => {
    let text = '';
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      if (b < 0x67) {
        text += tbl.byteToChar[b] ?? `{RAW:${b.toString(16).padStart(2, '0')}}`;
      } else if (b <= 0x7F) {
        const info = tbl.ctrlByCode[b];
        if (info.args === 1) {
          const arg = bytes[++i];
          text += `{${info.name}:${arg.toString(16).toUpperCase().padStart(2, '0')}}`;
        } else {
          text += `{${info.name}}`;
        }
      } else if (b >= 0x88 && b < 0x88 + 97) {
        const d = dictEntries[b - 0x88];
        text += d.text;
      } else {
        text += `{RAW:${b.toString(16).padStart(2, '0')}}`;
      }
    }
    return {
      id,
      hexId: `0x${id.toString(16).toUpperCase().padStart(3, '0')}`,
      en: text,
      tr: null
    };
  });

  return decoded;
}

const MENU_ITEM_LABELS = [
  'Bow (No Arrows)', 'Boomerang', 'Hookshot', 'Bomb', 'Mushroom',
  'Fire Rod', 'Ice Rod', 'Bombos', 'Ether', 'Quake',
  'Lamp', 'Magic Hammer', 'Shovel', 'Bug-Catching Net', 'Book of Mudora',
  'Bottle Slot (Unused)', 'Cane of Somaria', 'Cane of Byrna', 'Magic Cape', 'Mirror Slot (Unused)',
  'Bottle Slot 0 (Unused)', 'Empty Bottle', 'Red Potion (Life Medicine)', 'Green Potion (Magic Medicine)',
  'Blue Potion (Cure-All Medicine)', 'Faerie', 'Bee', 'Good Bee',
  'Magic Powder', 'Flute (Inactive)', 'Flute (Active)', 'Magic Mirror',
  'Bow & Arrows', 'Silver Bow (No Arrows)', 'Bow & Silver Arrows'
];

function decodeMenuTile(w) {
  if (w === 0x24F5) return ' ';
  const tile = w & 0x03FF;
  if (tile >= 0x150 && tile <= 0x169) return String.fromCharCode(65 + (tile - 0x150));
  if (tile === 0x16A) return '-';
  return `{${w.toString(16).toUpperCase().padStart(4, '0')}}`;
}

function extractMenuItems(romBuf) {
  const items = [];
  for (let i = 0; i < 35; i++) {
    const pc = MENU_ITEMS_PC + i * 32;
    let top = '', bot = '';
    for (let c = 0; c < 8; c++) top += decodeMenuTile(romBuf.readUInt16LE(pc + c * 2));
    for (let c = 8; c < 16; c++) bot += decodeMenuTile(romBuf.readUInt16LE(pc + c * 2));
    items.push({
      id: i,
      label: MENU_ITEM_LABELS[i] || `Item ${i}`,
      pcOffset: `0x${pc.toString(16).toUpperCase()}`,
      enTop: top,
      enBot: bot,
      trTop: null,
      trBot: null
    });
  }
  return items;
}

function runExtract(preserveExisting = true) {
  const romBuf = loadOriginalRom();
  const tbl = loadCharTable();
  const dict = extractDictionary(romBuf, tbl.byteToChar);
  const dialogues = extractDialogues(romBuf, tbl, dict);
  const menuItems = extractMenuItems(romBuf);

  // Preserve existing Turkish translations if files already exist
  if (preserveExisting && fs.existsSync(DIALOGUES_OUT)) {
    const old = JSON.parse(fs.readFileSync(DIALOGUES_OUT, 'utf8'));
    const oldMap = new Map(old.dialogues.map(d => [d.id, d.tr]));
    for (const d of dialogues) {
      if (oldMap.has(d.id) && oldMap.get(d.id) !== null) d.tr = oldMap.get(d.id);
    }
  }
  if (preserveExisting && fs.existsSync(MENU_ITEMS_OUT)) {
    const old = JSON.parse(fs.readFileSync(MENU_ITEMS_OUT, 'utf8'));
    const oldMap = new Map(old.items.map(it => [it.id, [it.trTop, it.trBot]]));
    for (const it of menuItems) {
      if (oldMap.has(it.id)) {
        const [t, b] = oldMap.get(it.id);
        if (t !== null) it.trTop = t;
        if (b !== null) it.trBot = b;
      }
    }
  }

  fs.mkdirSync(path.dirname(DIALOGUES_OUT), { recursive: true });
  fs.writeFileSync(DICTIONARY_OUT, JSON.stringify({ count: dict.length, entries: dict }, null, 2), 'utf8');
  fs.writeFileSync(DIALOGUES_OUT, JSON.stringify({
    description: 'ALTTP USA v1.0 Dialogues (397 entries). Set "tr" to a Turkish string to override "en". Supports Ç,Ğ,İ,Ö,Ş,Ü,ç,ğ,ı,ö,ş,ü and all {CONTROL} tags.',
    count: dialogues.length,
    dialogues
  }, null, 2), 'utf8');
  fs.writeFileSync(MENU_ITEMS_OUT, JSON.stringify({
    description: 'ALTTP Pause Menu Item Names (35 entries, 2 lines x 8 chars max each). Set trTop/trBot (max 8 uppercase chars A-Z, space, -) to translate.',
    count: menuItems.length,
    items: menuItems
  }, null, 2), 'utf8');

  console.log(`Extracted ${dialogues.length} dialogues, ${dict.length} dictionary entries, ${menuItems.length} menu item names.`);
}

if (require.main === module) {
  runExtract(true);
}

module.exports = { loadCharTable, extractDictionary, extractDialogues, extractMenuItems, runExtract };
