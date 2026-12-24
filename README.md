# Diyalog Atölyesi

Yöneticiler için **doğru soru sorma pratiği**. Bir senaryo seçersin; karşındaki karakter bildiğini ancak doğru soruya anlatır. 5 soru hakkın var. Sonunda kök nedeni tahmin edersin ve soruların tek tek değerlendirilir.

Ticari olmayan bir portföy projesidir. Arayüz Türkçe ve İngilizcedir.

| Oturum | Rapor |
|---|---|
| ![Oturum ekranı](docs/ekranlar/oturum.png) | ![Rapor ekranı](docs/ekranlar/rapor.png) |


**Projeyi anlatırken:** Mülakatta sorulabilecek 10 soru, kısa cevaplar ve verilen kararlar (sorun → karar → bedel): [docs/MULAKAT.md](docs/MULAKAT.md).

## Genel bir sohbet botundan farkı

- **Bilgi kazanılır.** Karakterin gizli bilgileri vardır ve her birinin bir açılma koşulu vardır. Evet/hayır sorusu kısa cevap alır, suçlayan soru savunma alır.
- **Her oturum aynı rubrikle puanlanır.** Beş boyut: açık uçlu soru, derinleşme, varsayımsız soru, bilgi keşfi, sonuç. Üçü kodla hesaplanır, ikisini model yazılı ölçütlere göre puanlar. Ekip yönetimi senaryolarında rapora ayrıca puana girmeyen bir "Çalışana yaklaşım" notu eklenir: gerekçe verdin mi, soru sormaya davet ettin mi, seçenek sundun mu. Senaryodaki uygulama mevzuata aykırıysa rapor bunu doğru kural ve kaynağıyla bir "Mevzuat notu"nda yazar (puana girmez).
- **Ezber işe yaramaz.** Senaryoların farklı kök nedenleri (varyantları) var; tekrar oynayınca oynamadığın biri gelir. Öğrenilen şey cevap değil, soru kalıbı olur.
- **Gelişim görünür.** Her varyantın ilk denemesi grafiğe girer; tekrar oynanan senaryo skoru şişirmez.

## Yapı

```
senaryolar/*.json ─▶ çekirdek (src/cekirdek): oturum kuralları, karakter ve değerlendirici istemleri, puanlama
                        ├─ web kapısı  /api  ─▶ web/ (düz HTML, JS, CSS)
                        └─ MCP kapısı  /mcp  ─▶ Claude ve diğer MCP istemcileri
```

Kurallar tek yerdedir; iki kapı da aynı üç komutu çağırır: `baslat`, `soruSor`, `degerlendir`.

## Kendi bilgisayarında dene

Node.js 22.13 ya da üstü gerekir.

```bash
npm install
npm run start:dev      # yapay zekâsız deneme modu: http://localhost:8080
npm test               # birim ve sunucu testleri (sahte model, ücretsiz)
```

Gerçek modelle çalıştırmak için `.env.example` dosyasını `.env` olarak kopyala ve `ANTHROPIC_API_KEY` değerini yaz.

## Dil / Language

Uygulama İngilizce de kullanılır: sağ üstteki **English** düğmesi ya da adresin sonuna `?lang=en`. Arayüz, 166 senaryonun tamamı ve rapor İngilizcedir.
The app is available in English: use the **English** button at the top right, or add `?lang=en` to the address. The interface, all 166 scenarios and the report are in English.

Nasıl çalışır:

- **Arayüz metinleri** anahtar tabanlı çeviriyle: kodda `__('Türkçe metin', [değer])`, İngilizcesi `web/i18n-en.js`. Ortak araç `ysfdurak.com/araclar/i18n`; `web/i18n.js` ve `server/i18n-sunucu.mjs` kopyalarını elle değiştirme, `esitle.sh` ile güncelle.
- **Sunucu iletileri:** `server/i18n.js` aynı kataloğu kullanır; istek dili `X-Dil` başlığından (`AsyncLocalStorage`). Yazma istekleri Türkçe çalışır, ileti ekranda `__d()` ile çevrilir. Senaryo alan, yetkinlik ve sektör adları veri değeridir (`i18n.json` `harici_json`).
- **Eksik çeviri denetimi:** `python3 tools/i18n/i18n_kontrol.py`. CI de çalıştırır.
  - Yalnız site sahibine giden bildirimler ve MCP iletileri bilerek Türkçe kalır (`__()` ile sarılmaz).
- **Senaryolar:** 166 senaryonun tamamı İngilizcede birebir var.
  - Başlık, açılış, rol, karakterin İngilizce adı, karakter rolü ve ilk söz `senaryolar-en/ozet.json` dosyasında.
  - Karakter tavrı, yanıltıcı ipuçları, ideal sorular ve her varyantın gizli bilgileri, açılma koşulları, ipucu kelimeleri ve kök nedeni `senaryolar-en/<id>.json` dosyasında.
  - İngilizce dosya yalnız metin taşır; kimlikler, önem, zorluk ve soru hakkı Türkçe dosyadan gelir. Açılışta ikisi birleşir ve aynı doğrulamadan geçer; kimliği ya da sayısı tutmayan dosyayla sunucu başlamaz.
  - Yeni senaryo eklenince iki İngilizce dosya da yazılır; yazılmazsa `npm test` kırmızıya düşer (eksik dosya, sayı farkı, Türkçe kalmış metin).
- **Yapay zekâ:** İngilizce oturumda karakter İngilizce senaryoyu oynar ve İngilizce konuşur.
  - Değerlendirici raporu İngilizce yazar; senaryo metinleri zaten İngilizce olduğu için çeviri istenmez. İngilizce raporun sürüm etiketi `en-tam-` ile başlar.
  - İngilizce dosyası olmayan bir senaryo olursa eski yol çalışır: değerlendirici kök neden, gizli bilgi ve ideal soruların İngilizcesini aynı araç çağrısında (`cevir` alanı) verir, sürüm etiketi `en-` ile başlar.
  - Türkçe istem ve araç değişmedi (sürüm özeti aynı).
- **Denemeler:**
  - `python3 tests/tarayici/ingilizce_test.py --ekran` ana sayfayı, oturumu ve raporu açar. Her ekranda çevrilmemiş metin kalmadığını denetler ve `docs/ekranlar/*-en.png` görüntülerini üretir.
  - `python3 tests/ekran/ekran_testleri.py --adres <yerel adres> --ayar tests/ekran/ekran.json` aynı sayının her ekranda ve iki dilde tuttuğunu, yarım sorunun kaybolmadığını ve rastgele kullanımda kuralların bozulmadığını denetler (sunucu komutu: `.github/workflows/test.yml`).
  - `python3 tests/tarayici/telefon_test.py` aynı ekranları Türkçe ve İngilizce, 360 px (%125 yazı), 390 ve 414 px telefonda açar: sayfa yana taşmamalı, her düğme ve bağlantı en az 32 px olmalı.

Bilinen sınırlar:

- **İngilizce değerlendirme uzman setiyle doğrulanmadı.** Türkçe değerlendirmenin uzman puanlarıyla karşılaştırması (`degerlendirme/`) İngilizce için yapılmadı; puanlar yön gösterir.
- İngilizce senaryolar çeviridir; işin sahadaki karşılığı Türkiye'deki depo düzenine göre yazıldı (tutarlar TL olarak korunur).
- Yapay zekâsız deneme modunda (`MODEL_MODE=mock`) sahte karakter İngilizce soruda İngilizce ipucu kelimelerine bakar; basit eşleştirmedir.
- API alan adları (`baslik`, `kokNeden`…), MCP aracı ve gizlilik sayfası Türkçe.

## Belgeler

- [Proje dokümanı](docs/PROJE.md): kararlar, mimari, kod turu, testler, mülakat ve alıştırma (yaşayan rehber)
- [Nasıl çalışır](docs/NASIL_CALISIR.md): mimari, puanlama, maliyet, gizlilik ve "sorulursa ne derim" notları
- [Sunucu kurulumu](docs/SUNUCU_KURULUMU.md): diyalog.ysfdurak.com adresinde yayın
- [MCP](docs/MCP.md): Claude'a bağlama
- [Senaryo yazma](docs/SENARYO_YAZMA.md): yeni senaryo ekleme

## Lisans

Bu proje [PolyForm Shield 1.0.0](LICENSE.md) lisansıyla yayınlanır. Kaynak kodu açıktır, ancak resmi anlamda bir "açık kaynak" lisansı değildir.

- **Serbest:** Kişiler, okullar ve şirketler kendi işlerinde ücretsiz kullanabilir, değiştirebilir ve kendi bilgisayarlarına ya da sunucularına kurabilir. İzin almak gerekmez.
- **Yazılı izin gerekir:** Yazılımı satmak, adını değiştirip ürün gibi sunmak ya da bununla (ücretsiz olsa bile) rakip bir ürün veya hizmet sunmak.
- **Garanti yok:** Yazılım olduğu gibi sunulur. Bağlayıcı olan İngilizce lisans metnidir.
- Üçüncü taraf bileşenler kendi lisanslarına tabidir.

Kurumunuzda kullanıyorsanız haber verirseniz sevinirim: kurulumda yardımcı olabilir, kurumunuza özel ihtiyaçları birlikte değerlendirebiliriz. İletişim: iletisim@ysfdurak.com

### License (English)

Released under [PolyForm Shield 1.0.0](LICENSE.md). The source is available, but this is not an OSI "open source" licence.

- **Free:** individuals, schools and companies may use it in their own work, change it and run it on their own computers or servers. No permission needed.
- **Needs written permission:** selling it, rebranding it as a product, or providing a product or service that competes with it (even free of charge).
- **No warranty:** provided as is. The English licence text is binding.
- Third-party components keep their own licences.

Using it in your organisation? I'd be glad to hear from you: I can help with setup and look at your organisation's needs together. Contact: contact@ysfdurak.com

