const { lorom24ToPc } = require('./rom_utils');

// Complete 65816 opcode table: mnemonic -> { mode: opcode }
// Modes: imp, acc, imm, dp, dpx, dpy, abs, absx, absy, long, longx,
//        dpi, dpix, dpiy, dpil, dpily, sr, sriy, absi, absix, absi_long, rel8, rel16, bm
const OPCODES = {
  ADC: { dpix:0x61, sr:0x63, dp:0x65, dpil:0x67, imm:0x69, abs:0x6D, long:0x6F, dpiy:0x71, dpi:0x72, sriy:0x73, dpx:0x75, dpily:0x77, absy:0x79, absx:0x7D, longx:0x7F },
  AND: { dpix:0x21, sr:0x23, dp:0x25, dpil:0x27, imm:0x29, abs:0x2D, long:0x2F, dpiy:0x31, dpi:0x32, sriy:0x33, dpx:0x35, dpily:0x37, absy:0x39, absx:0x3D, longx:0x3F },
  ASL: { dp:0x06, imp:0x0A, acc:0x0A, abs:0x0E, dpx:0x16, absx:0x1E },
  BCC: { rel8:0x90 }, BCS: { rel8:0xB0 }, BEQ: { rel8:0xF0 }, BMI: { rel8:0x30 },
  BNE: { rel8:0xD0 }, BPL: { rel8:0x10 }, BRA: { rel8:0x80 }, BRL: { rel16:0x82 },
  BVC: { rel8:0x50 }, BVS: { rel8:0x70 },
  BIT: { dp:0x24, abs:0x2C, dpx:0x34, absx:0x3C, imm:0x89 },
  BRK: { imm:0x00, imp:0x00 },
  CLC: { imp:0x18 }, CLD: { imp:0xD8 }, CLI: { imp:0x58 }, CLV: { imp:0xB8 },
  CMP: { dpix:0xC1, sr:0xC3, dp:0xC5, dpil:0xC7, imm:0xC9, abs:0xCD, long:0xCF, dpiy:0xD1, dpi:0xD2, sriy:0xD3, dpx:0xD5, dpily:0xD7, absy:0xD9, absx:0xDD, longx:0xDF },
  COP: { imm:0x02 },
  CPX: { imm:0xE0, dp:0xE4, abs:0xEC },
  CPY: { imm:0xC0, dp:0xC4, abs:0xCC },
  DEC: { imp:0x3A, acc:0x3A, dp:0xC6, abs:0xCE, dpx:0xD6, absx:0xDE },
  DEX: { imp:0xCA }, DEY: { imp:0x88 },
  EOR: { dpix:0x41, sr:0x43, dp:0x45, dpil:0x47, imm:0x49, abs:0x4D, long:0x4F, dpiy:0x51, dpi:0x52, sriy:0x53, dpx:0x55, dpily:0x57, absy:0x59, absx:0x5D, longx:0x5F },
  INC: { imp:0x1A, acc:0x1A, dp:0xE6, abs:0xEE, dpx:0xF6, absx:0xFE },
  INX: { imp:0xE8 }, INY: { imp:0xC8 },
  JMP: { abs:0x4C, absi:0x6C, absix:0x7C },
  JML: { long:0x5C, absi_long:0xDC },
  JSR: { abs:0x20, absix:0xFC },
  JSL: { long:0x22 },
  LDA: { dpix:0xA1, sr:0xA3, dp:0xA5, dpil:0xA7, imm:0xA9, abs:0xAD, long:0xAF, dpiy:0xB1, dpi:0xB2, sriy:0xB3, dpx:0xB5, dpily:0xB7, absy:0xB9, absx:0xBD, longx:0xBF },
  LDX: { imm:0xA2, dp:0xA6, abs:0xAE, dpy:0xB6, absy:0xBE },
  LDY: { imm:0xA0, dp:0xA4, abs:0xAC, dpx:0xB4, absx:0xBC },
  LSR: { dp:0x46, imp:0x4A, acc:0x4A, abs:0x4E, dpx:0x56, absx:0x5E },
  MVN: { bm:0x54 }, MVP: { bm:0x44 },
  NOP: { imp:0xEA },
  ORA: { dpix:0x01, sr:0x03, dp:0x05, dpil:0x07, imm:0x09, abs:0x0D, long:0x0F, dpiy:0x11, dpi:0x12, sriy:0x13, dpx:0x15, dpily:0x17, absy:0x19, absx:0x1D, longx:0x1F },
  PEA: { abs:0xF4 }, PEI: { dpi:0xD4 }, PER: { rel16:0x62 },
  PHA: { imp:0x48 }, PHB: { imp:0x8B }, PHD: { imp:0x0B }, PHK: { imp:0x4B },
  PHP: { imp:0x08 }, PHX: { imp:0xDA }, PHY: { imp:0x5A },
  PLA: { imp:0x68 }, PLB: { imp:0xAB }, PLD: { imp:0x2B }, PLP: { imp:0x28 },
  PLX: { imp:0xFA }, PLY: { imp:0x7A },
  REP: { imm:0xC2 },
  ROL: { dp:0x26, imp:0x2A, acc:0x2A, abs:0x2E, dpx:0x36, absx:0x3E },
  ROR: { dp:0x66, imp:0x6A, acc:0x6A, abs:0x6E, dpx:0x76, absx:0x7E },
  RTI: { imp:0x40 }, RTL: { imp:0x6B }, RTS: { imp:0x60 },
  SBC: { dpix:0xE1, sr:0xE3, dp:0xE5, dpil:0xE7, imm:0xE9, abs:0xED, long:0xEF, dpiy:0xF1, dpi:0xF2, sriy:0xF3, dpx:0xF5, dpily:0xF7, absy:0xF9, absx:0xFD, longx:0xFF },
  SEC: { imp:0x38 }, SED: { imp:0xF8 }, SEI: { imp:0x78 },
  SEP: { imm:0xE2 },
  STA: { dpix:0x81, sr:0x83, dp:0x85, dpil:0x87, abs:0x8D, long:0x8F, dpiy:0x91, dpi:0x92, sriy:0x93, dpx:0x95, dpily:0x97, absy:0x99, absx:0x9D, longx:0x9F },
  STP: { imp:0xDB },
  STX: { dp:0x86, abs:0x8E, dpy:0x96 },
  STY: { dp:0x84, abs:0x8C, dpx:0x94 },
  STZ: { dp:0x64, dpx:0x74, abs:0x9C, absx:0x9E },
  TAX: { imp:0xAA }, TAY: { imp:0xA8 }, TCD: { imp:0x5B }, TCS: { imp:0x1B },
  TDC: { imp:0x7B }, TRB: { dp:0x14, abs:0x1C }, TSB: { dp:0x04, abs:0x0C },
  TSC: { imp:0x3B }, TSX: { imp:0xBA }, TXA: { imp:0x8A }, TXS: { imp:0x9A },
  TXY: { imp:0x9B }, TYA: { imp:0x98 }, TYX: { imp:0xBB },
  WAI: { imp:0xCB }, WDM: { imm:0x42 }, XBA: { imp:0xEB }, XCE: { imp:0xFB }
};

const IMM_X_OPS = new Set(['CPX', 'CPY', 'LDX', 'LDY']);
const IMM_8_OPS = new Set(['REP', 'SEP', 'BRK', 'COP', 'WDM']);

function parseNumber(tok) {
  tok = tok.trim();
  if (/^\$[0-9a-fA-F]+:[0-9a-fA-F]+$/.test(tok)) {
    const [b, a] = tok.slice(1).split(':');
    return (parseInt(b, 16) << 16) | parseInt(a, 16);
  }
  if (/^\$[0-9a-fA-F]+$/.test(tok)) return parseInt(tok.slice(1), 16);
  if (/^0x[0-9a-fA-F]+$/i.test(tok)) return parseInt(tok.slice(2), 16);
  if (/^%[01]+$/.test(tok)) return parseInt(tok.slice(1), 2);
  if (/^\d+$/.test(tok)) return parseInt(tok, 10);
  return null;
}

function evalExpr(expr, symbols, curGlobal, allowUnresolved) {
  expr = expr.trim();
  // Support simple + and - binary expressions
  const parts = [];
  let cur = '';
  let sign = 1;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if ((ch === '+' || ch === '-') && cur.trim().length > 0) {
      parts.push({ sign, term: cur.trim() });
      cur = '';
      sign = (ch === '-') ? -1 : 1;
    } else {
      cur += ch;
    }
  }
  if (cur.trim().length > 0) parts.push({ sign, term: cur.trim() });

  let total = 0;
  let unresolved = false;
  for (const p of parts) {
    let term = p.term;
    let val = parseNumber(term);
    if (val === null) {
      if (term.startsWith('.')) term = `${curGlobal}${term}`;
      if (Object.prototype.hasOwnProperty.call(symbols, term)) {
        val = symbols[term];
      } else if (allowUnresolved) {
        unresolved = true;
        val = 0;
      } else {
        throw new Error(`Undefined symbol: ${p.term} (resolved name: ${term})`);
      }
    }
    total += p.sign * val;
  }
  return { value: total, unresolved };
}

function stripComment(line) {
  const idx = line.indexOf(';');
  return (idx >= 0 ? line.slice(0, idx) : line).trim();
}

/**
 * Assemble 65816 source text into a list of { pc, addr24, bytes } blocks, plus assertions.
 */
function assemble(source, externalSymbols = {}) {
  const rawLines = source.split(/\r?\n/);
  const symbols = { ...externalSymbols };

  function runPass(passNum) {
    let addr24 = null;
    let m8 = true;
    let x8 = true;
    let curGlobal = '__root';
    const blocks = [];
    const asserts = [];
    let curBlock = null;

    const emit = (bytes) => {
      if (addr24 === null) throw new Error('Code emitted before `org` directive');
      if (!curBlock || curBlock.pc + curBlock.bytes.length !== lorom24ToPc(addr24)) {
        curBlock = { pc: lorom24ToPc(addr24), addr24, bytes: [] };
        blocks.push(curBlock);
      }
      for (const b of bytes) curBlock.bytes.push(b & 0xFF);
      // Advance LoROM address (handle bank wrap cleanly)
      let lo = (addr24 & 0xFFFF) + bytes.length;
      let bk = (addr24 >>> 16) & 0xFF;
      while (lo > 0xFFFF) { lo -= 0x8000; bk++; }
      addr24 = (bk << 16) | lo;
    };

    for (let lineNo = 0; lineNo < rawLines.length; lineNo++) {
      let line = stripComment(rawLines[lineNo]);
      if (!line) continue;

      // Handle label definition (possibly followed by instruction on same line)
      const lblMatch = line.match(/^([A-Za-z_.][A-Za-z0-9_.]*):(.*)$/);
      if (lblMatch) {
        let lbl = lblMatch[1];
        if (lbl.startsWith('.')) {
          lbl = `${curGlobal}${lbl}`;
        } else {
          curGlobal = lbl;
        }
        if (addr24 === null) throw new Error(`Line ${lineNo+1}: label ${lbl} before org`);
        symbols[lbl] = addr24;
        line = lblMatch[2].trim();
        if (!line) continue;
      }

      // Constant definition: NAME = expr
      const eqMatch = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/);
      if (eqMatch) {
        const res = evalExpr(eqMatch[2], symbols, curGlobal, passNum === 1);
        if (!res.unresolved) symbols[eqMatch[1]] = res.value;
        continue;
      }

      const tokMatch = line.match(/^([A-Za-z_.][A-Za-z0-9_.]*)(?:\s+(.*))?$/);
      if (!tokMatch) throw new Error(`Line ${lineNo+1}: cannot parse "${line}"`);
      const opRaw = tokMatch[1];
      let opUpper = opRaw.toUpperCase();
      let forcedWidth = null;
      if (opUpper.endsWith('.B')) { forcedWidth = 1; opUpper = opUpper.slice(0, -2); }
      else if (opUpper.endsWith('.W')) { forcedWidth = 2; opUpper = opUpper.slice(0, -2); }
      else if (opUpper.endsWith('.L')) { forcedWidth = 3; opUpper = opUpper.slice(0, -2); }
      const op = opUpper;
      const argStr = (tokMatch[2] || '').trim();

      // Directives
      if (op === 'ORG') {
        const res = evalExpr(argStr, symbols, curGlobal, false);
        addr24 = res.value;
        curBlock = null;
        continue;
      }
      if (op === '.M8') { m8 = true; continue; }
      if (op === '.M16') { m8 = false; continue; }
      if (op === '.X8') { x8 = true; continue; }
      if (op === '.X16') { x8 = false; continue; }
      if (op === '.MX8') { m8 = true; x8 = true; continue; }
      if (op === '.MX16') { m8 = false; x8 = false; continue; }

      if (op === 'ASSERT_ORIG') {
        if (passNum === 2) {
          const parts = argStr.split(',').map(s => s.trim());
          const targetAddr = evalExpr(parts[0], symbols, curGlobal, false).value;
          const expBytes = parts.slice(1).map(s => evalExpr(s, symbols, curGlobal, false).value & 0xFF);
          asserts.push({ pc: lorom24ToPc(targetAddr), addr24: targetAddr, bytes: expBytes });
        }
        continue;
      }

      if (op === 'DB' || op === 'DW' || op === 'DL') {
        const items = argStr.split(',').map(s => s.trim()).filter(Boolean);
        for (const item of items) {
          const res = evalExpr(item, symbols, curGlobal, passNum === 1);
          const v = res.value;
          if (op === 'DB') emit([v & 0xFF]);
          else if (op === 'DW') emit([v & 0xFF, (v >>> 8) & 0xFF]);
          else if (op === 'DL') emit([v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF]);
        }
        continue;
      }

      // Instruction
      const table = OPCODES[op];
      if (!table) throw new Error(`Line ${lineNo+1}: unknown mnemonic/directive "${opRaw}"`);

      // Implied / Accumulator
      if (!argStr || argStr.toUpperCase() === 'A') {
        const mode = !argStr ? 'imp' : 'acc';
        if (table[mode] === undefined) throw new Error(`Line ${lineNo+1}: invalid implied/acc for ${op}`);
        emit([table[mode]]);
        continue;
      }

      // Block move (MVN / MVP dst, src)
      if (table.bm !== undefined) {
        const parts = argStr.split(',').map(s => s.trim());
        const dst = evalExpr(parts[0], symbols, curGlobal, passNum === 1).value;
        const src = evalExpr(parts[1], symbols, curGlobal, passNum === 1).value;
        emit([table.bm, dst & 0xFF, src & 0xFF]);
        continue;
      }

      // Branches (rel8 / rel16)
      if (table.rel8 !== undefined) {
        const res = evalExpr(argStr, symbols, curGlobal, passNum === 1);
        let diff = 0;
        if (passNum === 2) {
          diff = (res.value & 0xFFFF) - ((addr24 & 0xFFFF) + 2);
          if (diff < -128 || diff > 127) {
            throw new Error(`Line ${lineNo+1}: branch ${op} ${argStr} out of range (${diff})`);
          }
        }
        emit([table.rel8, diff & 0xFF]);
        continue;
      }
      if (table.rel16 !== undefined) {
        const res = evalExpr(argStr, symbols, curGlobal, passNum === 1);
        let diff = 0;
        if (passNum === 2) {
          diff = (res.value & 0xFFFF) - ((addr24 & 0xFFFF) + 3);
          if (diff < -32768 || diff > 32767) {
            throw new Error(`Line ${lineNo+1}: BRL ${argStr} out of range (${diff})`);
          }
        }
        emit([table.rel16, diff & 0xFF, (diff >>> 8) & 0xFF]);
        continue;
      }

      // Immediate (#expr)
      if (argStr.startsWith('#')) {
        if (table.imm === undefined) throw new Error(`Line ${lineNo+1}: ${op} does not support immediate`);
        const res = evalExpr(argStr.slice(1), symbols, curGlobal, passNum === 1);
        const v = res.value;
        let is16 = false;
        if (IMM_8_OPS.has(op)) is16 = false;
        else if (IMM_X_OPS.has(op)) is16 = !x8;
        else is16 = !m8;

        if (op === 'REP') { if (v & 0x20) m8 = false; if (v & 0x10) x8 = false; }
        if (op === 'SEP') { if (v & 0x20) m8 = true; if (v & 0x10) x8 = true; }

        if (is16) emit([table.imm, v & 0xFF, (v >>> 8) & 0xFF]);
        else emit([table.imm, v & 0xFF]);
        continue;
      }

      // Parse addressing modes
      let m;
      // [dp],Y
      if ((m = argStr.match(/^\[(.+)\]\s*,\s*Y$/i))) {
        const v = evalExpr(m[1], symbols, curGlobal, passNum === 1).value;
        emit([table.dpily, v & 0xFF]); continue;
      }
      // [dp] or [abs] (JML)
      if ((m = argStr.match(/^\[(.+)\]$/))) {
        const v = evalExpr(m[1], symbols, curGlobal, passNum === 1).value;
        if (table.absi_long !== undefined) {
          emit([table.absi_long, v & 0xFF, (v >>> 8) & 0xFF]); continue;
        }
        emit([table.dpil, v & 0xFF]); continue;
      }
      // (dp,S),Y
      if ((m = argStr.match(/^\((.+),\s*S\)\s*,\s*Y$/i))) {
        const v = evalExpr(m[1], symbols, curGlobal, passNum === 1).value;
        emit([table.sriy, v & 0xFF]); continue;
      }
      // (dp),Y
      if ((m = argStr.match(/^\((.+)\)\s*,\s*Y$/i))) {
        const v = evalExpr(m[1], symbols, curGlobal, passNum === 1).value;
        emit([table.dpiy, v & 0xFF]); continue;
      }
      // (dp,X) or (abs,X)
      if ((m = argStr.match(/^\((.+),\s*X\)$/i))) {
        const v = evalExpr(m[1], symbols, curGlobal, passNum === 1).value;
        if (table.absix !== undefined && (v > 0xFF || table.dpix === undefined)) {
          emit([table.absix, v & 0xFF, (v >>> 8) & 0xFF]); continue;
        }
        emit([table.dpix, v & 0xFF]); continue;
      }
      // (dp) or (abs)
      if ((m = argStr.match(/^\((.+)\)$/))) {
        const v = evalExpr(m[1], symbols, curGlobal, passNum === 1).value;
        if (table.absi !== undefined && (v > 0xFF || table.dpi === undefined)) {
          emit([table.absi, v & 0xFF, (v >>> 8) & 0xFF]); continue;
        }
        emit([table.dpi, v & 0xFF]); continue;
      }
      // sr: expr,S
      if ((m = argStr.match(/^(.+),\s*S$/i))) {
        const v = evalExpr(m[1], symbols, curGlobal, passNum === 1).value;
        emit([table.sr, v & 0xFF]); continue;
      }
      // Indexed ,X or ,Y
      let idxReg = null;
      let inner = argStr;
      if ((m = argStr.match(/^(.+),\s*([XY])$/i))) {
        inner = m[1].trim();
        idxReg = m[2].toUpperCase();
      }

      const res = evalExpr(inner, symbols, curGlobal, passNum === 1);
      const v = res.value;

      // Determine width (1=dp, 2=abs, 3=long)
      const hexLit = inner.match(/^\$([0-9a-fA-F:]+)$/);
      let width = 2;
      if (forcedWidth !== null) {
        width = forcedWidth;
      } else if (op === 'JSL' || op === 'JML') {
        width = 3;
      } else if (op === 'JMP' || op === 'JSR' || op === 'PEA') {
        width = 2;
      } else if (hexLit) {
        const raw = hexLit[1].replace(':', '');
        if (raw.length <= 2) width = 1;
        else if (raw.length <= 4) width = 2;
        else width = 3;
      } else if (v > 0xFFFF || (res.unresolved && table.long !== undefined && (op === 'JSL' || op === 'JML'))) {
        width = 3;
      } else if (!res.unresolved && v <= 0xFF && table.dp !== undefined) {
        width = 1;
      } else {
        width = 2;
      }

      // If indexed X/Y and width=1 not available, promote to 2
      const pickMode = (w, idx) => {
        if (idx === 'X') return w === 1 ? 'dpx' : w === 2 ? 'absx' : 'longx';
        if (idx === 'Y') return w === 1 ? 'dpy' : 'absy';
        return w === 1 ? 'dp' : w === 2 ? 'abs' : 'long';
      };

      let mode = pickMode(width, idxReg);
      if (table[mode] === undefined && width === 1) { width = 2; mode = pickMode(2, idxReg); }
      if (table[mode] === undefined && width === 2 && !idxReg && table.long !== undefined) { width = 3; mode = 'long'; }
      if (table[mode] === undefined) {
        throw new Error(`Line ${lineNo+1}: unsupported addressing mode ${mode} for ${op} ${argStr}`);
      }

      if (width === 1) emit([table[mode], v & 0xFF]);
      else if (width === 2) emit([table[mode], v & 0xFF, (v >>> 8) & 0xFF]);
      else emit([table[mode], v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF]);
    }

    return { blocks, asserts, symbols };
  }

  // Run convergence passes so symbol addresses stabilize even with forward long refs
  let prevSnap = '';
  for (let p = 1; p <= 5; p++) {
    runPass(1);
    const snap = JSON.stringify(symbols);
    if (snap === prevSnap) break;
    prevSnap = snap;
  }
  return runPass(2);
}

function applyAssembled(romBuf, result, label = 'asm') {
  for (const a of result.asserts) {
    for (let i = 0; i < a.bytes.length; i++) {
      const actual = romBuf[a.pc + i];
      if (actual !== a.bytes[i]) {
        throw new Error(
          `[${label}] Vanilla byte mismatch at PC 0x${(a.pc + i).toString(16)} ($${a.addr24.toString(16)}+${i}): expected 0x${a.bytes[i].toString(16)}, got 0x${actual.toString(16)}`
        );
      }
    }
  }
  let totalBytes = 0;
  for (const b of result.blocks) {
    for (let i = 0; i < b.bytes.length; i++) {
      romBuf[b.pc + i] = b.bytes[i];
    }
    totalBytes += b.bytes.length;
  }
  return totalBytes;
}

module.exports = { assemble, applyAssembled };
