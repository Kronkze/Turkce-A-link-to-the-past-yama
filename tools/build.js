const fs = require('fs');
const path = require('path');
const {
  loadOriginalRom,
  expandRomTo2MB,
  updateSnesChecksum,
  crc32,
  sha1
} = require('./rom_utils');
const { buildTurkishFont } = require('./font_turkish');
const { packAllTexts } = require('./pack_texts');
const { packUiMenus } = require('./pack_ui_menus');
const { applyAllAsmPatches } = require('./qol_patches');
const {
  createBpsPatch,
  applyBpsPatch,
  createIpsPatch,
  applyIpsPatch
} = require('./patch_gen');

const BUILD_DIR = path.resolve(__dirname, '..', 'build');
const PATCH_DIR = path.resolve(__dirname, '..', 'patches');

const OUT_ROM = path.join(BUILD_DIR, 'ALTTP_TR_QoL_Test.sfc');
const OUT_BPS = path.join(PATCH_DIR, 'ALTTP_TR_QoL_Test.bps');
const OUT_IPS = path.join(PATCH_DIR, 'ALTTP_TR_QoL_Test.ips');

function build() {
  console.log('=================================================================');
  console.log(' ALTTP (USA v1.0) - Türkçe Yama + Topluluk QoL Derleyici');
  console.log('=================================================================');

  // 1. Load untouched original ROM & verify CRC32
  const origRom = loadOriginalRom();
  console.log(`[1/6] Orijinal ROM doğrulandı: ${origRom.length} byte | CRC32: ${crc32(origRom).toString(16).toUpperCase()}`);

  // 2. Expand memory copy 1MB -> 2MB LoROM (Original file is NEVER touched)
  const rom = expandRomTo2MB(origRom);
  console.log(`[2/6] Çalışma kopyası genişletildi: 1 MB -> 2 MB LoROM (Header $00:FFD7 = 0x${rom[0x7FD7].toString(16).toUpperCase()})`);

  // 3. Build & install relocated Turkish VWF dialogue font (Bank $20:8000 + $20:9000)
  const fontRes = buildTurkishFont(rom);
  console.log(`[3/6] Türkçe VWF font eklendi: ${fontRes.glyphCount} karakter ($${fontRes.fontAddr.toString(16).toUpperCase()}, genişlik $${fontRes.widthAddr.toString(16).toUpperCase()})`);

  // 4. Pack all 397 dialogues (24-bit pointer table at $20:A000, data at $21:8000+) & 35 menu items + File Select / Pause UI
  const textRes = packAllTexts(rom);
  const uiRes = packUiMenus(rom);
  console.log(`[4/6] Metinler paketlendi: ${textRes.totalDialogues} diyalog (${textRes.translatedDialogues} Türkçe), ${textRes.translatedMenuItems} menü eşyası`);
  console.log(`      Ana Menü & Eşya Menüsü UI: ${uiRes.fileSelectCount} ana menü metni, ${uiRes.pauseDoCount} eylem, ${uiRes.pauseHeaderCount} kutu başlığı`);
  console.log(`      Toplam metin verisi: ${textRes.totalBytes} byte (son konum: ${textRes.endLorom})`);
  if (textRes.warnings.length > 0) {
    console.log(`      [UYARI] ${textRes.warnings.length} satır genişlik uyarısı (> 168px):`);
    for (const w of textRes.warnings) console.log(`        - ${w}`);
  } else {
    console.log('      Satır genişlik doğrulaması: TAMAM (tüm Türkçe satırlar <= 168px)');
  }

  // 5. Assemble & apply all 65816 ASM modules (Text Relocation + 4 QoL features)
  const asmRes = applyAllAsmPatches(rom);
  console.log(`[5/6] 65816 ASM yamaları uygulandı (${asmRes.length} modül):`);
  for (const r of asmRes) {
    console.log(`      - ${r.name}: ${r.bytesWritten} byte (${r.blocks} blok)`);
  }

  // 6. Recalculate SNES internal checksum & complement, write ROM + BPS/IPS patches
  const { checksum, complement } = updateSnesChecksum(rom);
  if (((checksum + complement) & 0xFFFF) !== 0xFFFF) {
    throw new Error('Internal SNES checksum + complement verification failed');
  }

  fs.mkdirSync(BUILD_DIR, { recursive: true });
  fs.mkdirSync(PATCH_DIR, { recursive: true });
  fs.writeFileSync(OUT_ROM, rom);

  const bpsBuf = createBpsPatch(origRom, rom);
  fs.writeFileSync(OUT_BPS, bpsBuf);

  const ipsBuf = createIpsPatch(origRom, rom);
  fs.writeFileSync(OUT_IPS, ipsBuf);

  // Strict round-trip verification of both .bps and .ips against untouched original ROM!
  const bpsVerified = applyBpsPatch(origRom, bpsBuf);
  if (!bpsVerified.equals(rom)) {
    throw new Error('CRITICAL: BPS round-trip patched ROM does not match target ROM!');
  }
  const ipsVerified = applyIpsPatch(origRom, ipsBuf);
  if (!ipsVerified.equals(rom)) {
    throw new Error('CRITICAL: IPS round-trip patched ROM does not match target ROM!');
  }

  console.log(`[6/6] Çıktılar üretildi ve bit-birebir doğrulandı:`);
  console.log(`      Test ROM : ${OUT_ROM}`);
  console.log(`                 Boyut: ${rom.length} B | SNES Checksum: 0x${checksum.toString(16).toUpperCase().padStart(4,'0')} (Comp: 0x${complement.toString(16).toUpperCase().padStart(4,'0')}) | CRC32: ${crc32(rom).toString(16).toUpperCase()}`);
  console.log(`      BPS Yama : ${OUT_BPS} (${bpsBuf.length} byte) [DOĞRULANDI]`);
  console.log(`      IPS Yama : ${OUT_IPS} (${ipsBuf.length} byte) [DOĞRULANDI]`);
  console.log('=================================================================');
}

if (require.main === module) {
  build();
}

module.exports = { build };
