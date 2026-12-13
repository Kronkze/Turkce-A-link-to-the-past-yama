# The Legend of Zelda: A Link to the Past (SNES) — Türkçe Yama & Topluluk QoL Projesi

Bu proje, **The Legend of Zelda: A Link to the Past (USA v1.0, unheadered, CRC32 `777AAC2F`)** için hem **Türkçe çeviri altyapısını** hem de **4 temel Topluluk QoL (Yaşam Kalitesi)** özelliğini tek bir derlenebilir kaynak yapısında birleştirir.

> Orijinal `.sfc` ROM dosyası hiçbir aşamada değiştirilmez; tüm değişiklikler bellekte 2 MB LoROM kopyası üzerinde uygulanıp `.bps` ve `.ips` yama dosyaları olarak üretilir.

---

## Özellikler

### 1. Türkçe Çeviri Altyapısı
- **12 Türkçe VWF Font Karakteri:** `Ç, Ğ, İ, Ö, Ş, Ü, ç, ğ, ı, ö, ş, ü` glifleri orijinal 2bpp 8×16 ALTTP font estetiğine uygun çizildi ve Bank `$20:8000` adresindeki genişletilmiş font tablosuna (slot `0x66–0x71`, metin kodu `0xE9–0xF4`) eklendi. Orijinal karakterlerin hiçbiri ezilmedi.
- **24-bit Pointer Yönlendirmesi (1 MB → 2 MB LoROM):** Tüm 397 diyalog Bank `$21–$2F` alanına taşındı ve `$20:A000` adresindeki 24-bit pointer tablosu açılışta (`$0E:D3EB`) doğrudan WRAM `$7F71C0`'a kopyalanıyor. Böylece metin uzunluk sınırı ortadan kalktı.
- **Satır Genişliği Doğrulayıcı:** Derleme sırasında her Türkçe diyalog satırı gerçek VWF piksel genişlik tablosuna göre kontrol edilir (`<= 168px`).
- **Tam Türkçe Çeviri (397/397 + Menüler):** Açılış (intro) hikâyesi, tüm ana ve yan görev diyalogları (397 diyalog), Ana Menü / Kayıt Seçme ekranı (16 metin), tüm 35 Pause Menüsü eşya adı ve kutu başlıkları/eylemleri Türkçeleştirildi.

### 2. Topluluk QoL Yamaları (65816 ASM)
- **Quick Item Switch (L / R):** Zindan ve açık dünyada (`$02:88EC` & `$02:A54D`) Start menüsünü açmadan `L` ve `R` tuşlarıyla sahip olunan Y-eşyaları ve 4 şişe arasında anında geçiş yapar, HUD ikonunu anında günceller.
- **Disable Low Health Beep:** Can kritik seviyedeyken sürekli çalan bip sesini (`$0D:DC8F`) diğer ses efektlerini etkilemeden devre dışı bırakır.
- **Instant Text:** Diyalog metinlerinin satır satır anında ekrana gelmesini sağlar (`$0E:CA6C`), özel bekleme/seçim/kaydırma kodlarını korur.
- **Dash Turning (Pegasus Boots):** Pegasus Çizmeleri ile koşarken (`$07:911D`) D-Pad ile anında dik yönlere (90°) dönebilme imkânı verir; ters yöne basıldığında normal frenleme korunur.

---

## Klasör Yapısı

```text
project/
├── asm/            # 65816 ASM kaynak dosyaları (text_relocation + 4 QoL yaması)
├── font/           # 12 Türkçe karakterin piksel sanatı (turkish_glyphs.json), tablo ve önizleme
├── text/           # Düzenlenebilir metin dosyaları (dialogues.json, menu_items.json, ui_menus.json, dictionary.json)
├── tools/          # Node.js araç zinciri (derleyici, 65816 assembler, BPS/IPS üretici)
├── build/          # Derlenen test ROM'u (ALTTP_TR_QoL_Test.sfc)
└── patches/        # Dağıtıma hazır yamalar (ALTTP_TR_QoL_Test.bps & .ips)
```

---

## Kullanım ve Yeniden Derleme

### Hızlı Kurulum (Derleme Yapmadan Doğrudan Oynamak İçin)
Kod derlemekle uğraşmak istemiyorsanız **`project/patches/`** klasöründeki hazır yama dosyasını doğrudan kullanabilirsiniz:
- **Önerilen (CRC32 doğrulamalı):** `project/patches/ALTTP_TR_QoL_Test.bps`
- **Alternatif:** `project/patches/ALTTP_TR_QoL_Test.ips`

[Flips](https://www.smwcentral.net/?p=section&a=details&id=11474) veya tarayıcı tabanlı [RomPatcher.js](https://www.marcrobledo.com/RomPatcher.js/) aracılığıyla bu `.bps` yamasını temiz **USA v1.0** ROM'unuza (`CRC32: 777AAC2F`, 1.048.576 byte, headersız) uygulayıp **Snes9x**, **bsnes**, **Mesen** veya **RetroArch** ile hemen oynayabilirsiniz.

---

### Kaynaktan Kendiniz Derlemek İçin

1. **Gereksinimler:**
   - Sisteminizde **Node.js (v18 veya üzeri)** kurulu olmalıdır (`node -v` ile kontrol edebilirsiniz). Harici bir assembler veya ek paket kurulumu gerekmez.

2. **Orijinal ROM Dosyasını Yerleştirme:**
   - Telif hakları gereği orijinal ROM dosyası bu depoda yer almaz.
   - `build.js` (`project/tools/rom_utils.js` üzerinden) orijinal ROM'u **`project/` klasörüyle aynı seviyedeki ana (kök) klasörde** ve **tam olarak şu isimle** arar:
     ```text
     <depo-kök-klasörü>/
     ├── Legend of Zelda, The - A Link to the Past (USA).sfc   <-- Temiz USA v1.0 ROM buraya!
     └── project/
         ├── tools/build.js
         └── ...
     ```
   - Dosya tam olarak **No-Intro USA v1.0 (unheadered / 512-byte SMC başlıksız)** olmalıdır:
     - **Dosya adı:** `Legend of Zelda, The - A Link to the Past (USA).sfc`
     - **Boyut:** `1.048.576 byte` (1 MB)
     - **CRC32:** `777AAC2F`

3. **Çeviri veya Font Düzenleme (İsteğe Bağlı):**
   - Diyaloglar için `project/text/dialogues.json` dosyasındaki ilgili kaydın `"tr"` alanını düzenleyin.
   - Pause Menüsü eşya isimleri için `project/text/menu_items.json` (`"trTop"` / `"trBot"`, satır başına en fazla 8 karakter) ve ana menü / kutu başlıkları için `project/text/ui_menus.json` dosyasını düzenleyin.
   - Türkçe karakter piksel tasarımını değiştirmek isterseniz `project/font/turkish_glyphs.json` dosyasını düzenleyebilirsiniz.

4. **Tek Komutla Derleme ve Yama Üretme:**
   Ana (kök) klasörde terminal / PowerShell açıp şu komutu çalıştırın:
   ```bash
   node project/tools/build.js
   ```
   Bu komut orijinal ROM'u bozmadan bellekte kopyasını alır, tüm Türkçe satır genişliklerini (`<= 168px`) ve 65816 ASM hook'larını doğrular, SNES checksum'ını günceller ve bit-birebir doğrulanmış çıktıları üretir:
   - **Oynanabilir ROM:** `project/build/ALTTP_TR_QoL_Test.sfc`
   - **Yama Dosyaları:** `project/patches/ALTTP_TR_QoL_Test.bps` ve `project/patches/ALTTP_TR_QoL_Test.ips`
