const fs = require('fs');
const path = require('path');
const { assemble, applyAssembled } = require('./asm65816');

const ASM_DIR = path.resolve(__dirname, '..', 'asm');

const ASM_MODULES = [
  { id: 'text_relocation', file: 'text_relocation.asm', name: 'Dialogue Pointer Relocation + Turkish VWF Engine' },
  { id: 'ui_menu_headers', file: 'ui_menu_headers.asm', name: 'UI: Pause Menu Turkish Headers (ESYA / YAP)' },
  { id: 'low_health_beep', file: 'qol_low_health_beep.asm', name: 'QoL: Disable Low Health Beep' },
  { id: 'instant_text', file: 'qol_instant_text.asm', name: 'QoL: Instant Text' },
  { id: 'dash_turning', file: 'qol_dash_turning.asm', name: 'QoL: Pegasus Boots Dash Turning' },
  { id: 'quick_item_switch', file: 'qol_quick_item_switch.asm', name: 'QoL: Quick Item Switch (L/R)' }
];

function applyAllAsmPatches(romBuf, enabledIds = null) {
  const results = [];
  const writtenRanges = []; // Overlap guard!

  for (const mod of ASM_MODULES) {
    if (enabledIds && !enabledIds.includes(mod.id)) continue;
    const srcPath = path.join(ASM_DIR, mod.file);
    const src = fs.readFileSync(srcPath, 'utf8');
    const assembled = assemble(src);

    // Check for any accidental byte-range overlap across modules
    for (const blk of assembled.blocks) {
      const s1 = blk.pc;
      const e1 = blk.pc + blk.bytes.length - 1;
      for (const prev of writtenRanges) {
        if (!(e1 < prev.start || s1 > prev.end)) {
          throw new Error(
            `ASM overlap detected! ${mod.id} [0x${s1.toString(16)}-0x${e1.toString(16)}] overlaps with ${prev.mod} [0x${prev.start.toString(16)}-0x${prev.end.toString(16)}]`
          );
        }
      }
      writtenRanges.push({ mod: mod.id, start: s1, end: e1 });
    }

    const bytesWritten = applyAssembled(romBuf, assembled, mod.id);
    results.push({ id: mod.id, name: mod.name, bytesWritten, blocks: assembled.blocks.length });
  }

  return results;
}

module.exports = { ASM_MODULES, applyAllAsmPatches };
