# Durum

Bu tablo projenin şu anki gerçek durumudur; ayrıntı `docs/` altındaki proje rehberindedir.
Her sürümde ya da doğrulamada güncellenir; `tools/durum-kontrol.mjs` CI'da tutarlılığını denetler (şablon: ysfdurak.com/sablonlar/durum).

| Alan | Değer |
|---|---|
| **Sürüm** | 0.1.4 |
| **Son doğrulama** | 2026-12-17 · çok gözlü tarama düzeltmeleri (gelişim grafiği, suçlayan soru kuralı, Geri tuşu, telefonda yazı kutusu, süzgeç sayıları, üç senaryoda mantık); 66 birim testi (115 çiftlik etiketli soru kümesiyle), 40 ekran denetimi (0 bulgu; 34'ü taranan eski sürümde 28 bulgu vermişti), hoyrat testi temiz · önceki: 2026-12-14 · İngilizce sürümden "beta" etiketi kalktı (dil düğmesi "English"); 53 test, İngilizce ve telefon testleri geçti · önceki: 2026-12-14 · 166 senaryonun tamamı İngilizcede birebir: gizli bilgiler, açılma koşulları, ipucu kelimeleri, kök neden, yanıltıcı ipuçları, ideal sorular ve karakter tavrı `senaryolar-en/<id>.json`; İngilizce oturum bu senaryoyu oynar, değerlendirici çeviri yapmaz (sürüm etiketi `en-tam-`), Türkçe değerlendirme sürümü değişmedi; 53 test, İngilizce ve telefon testleri geçti · önceki: 2026-12-14 · İngilizce arayüzde "E-ticaret" süzgeci çevrildi (E-commerce); ortak i18n denetleyici işaretli veri alanlarını artık tahminle elemiyor (tireli değer kaçıyordu), `yetkinlik` kimliği denetimden çıktı; `docs/ekranlar/*-en.png` güncel (166 senaryo); 49 test · önceki: 2026-12-14 · Ekip yönetimi raporlarında "Çalışana yaklaşım" notu (gerekçe verme, soru sormaya davet, seçenek sunma; puana girmez, soru metninden kurallarla; değerlendirme sürümü değişmedi); 49 test, duman testi notu Chrome'da doğrular · önceki: 2026-12-14 · üç yeni Ekip yönetimi senaryosu (ayrılmayı düşünen çalışan, düşük performans uyarısı, yeni sisteme kaygı; her biri 3 kök neden), İngilizce özetleri; toplam 166 senaryo; 48 test · önceki: 2026-12-14 · telefonda üst çubuk taşmıyor: 320–430 px TR/EN yatay kaydırma yok (görsel fark testi 390 px'te 429 px ölçmüştü); dokunma alanları ≥ 32 px, `tests/tarayici/telefon_test.py` CI'da (TR/EN, 360 px + %125 yazı, 390, 414 px); 48 test · önceki: 2026-12-08 · senaryolar 12'şer gösteriliyor ('N senaryo daha göster'; süzgeçle birlikte çalışır): telefonda açılış sayfası 63.500 px yerine 6.800 px; ajan senaryosu yalnız görünen kartları seçer; 42 test · önceki: 2026-12-01 · GitHub proje denetim kaydı (GH-001…038) gözden geçirmesi, CI yeşil |
| **Test** | `npm test` + Chrome duman, İngilizce, telefon ve ekran testleri (`tests/ekran/`), haftalık hoyrat testi; değerlendirme seti özeti `degerlendirme/surum.json` |
| **Demo** | https://diyalog.ysfdurak.com/ |
| **Yayın** | VPS, Docker Compose + Caddy (ters vekil); elle `docker compose up -d` |
| **Bilinen sınır** | Değerlendirmeler uzman puanlı setle henüz karşılaştırılmadı. |
| **Sonraki adım** | İletişim uzmanından 20 örneklik puan seti al, karşılaştır. |

Commit bilgisi bilerek bu tabloda yok: belge kendi commit'ini yazamaz; doğrulanan commit, CI çalıştırmasının özetinde görünür.
