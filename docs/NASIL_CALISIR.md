# Nasıl çalışır

Bu belge projeyi anlatabilmen için yazıldı. Kod okumadan da takip edilebilir; her bölümün sonunda ilgili dosya adı var.

## Bir oturumun yolu

```
1. Ziyaretçi senaryo seçer        → sunucu limite bakar, oturum açar (hak ilk soruda düşer)
2. Soru sorar (en fazla 5)        → karakter çağrısı: cevap + hangi gizli bilgilerin açıldığı
3. Kök neden tahminini yazar      → değerlendirici çağrısı: soru etiketleri + iki boyutun puanı
4. Sunucu skoru hesaplar          → rapor ekrana gelir, anonim özet kaydedilir
```

Bir oturum en fazla 6 model çağrısı yapar: 5 karakter cevabı ve 1 değerlendirme.

## Parçalar

| Parça | Dosya | Görevi |
|---|---|---|
| Senaryolar | `senaryolar/*.json` | Durum, karakter, gizli bilgiler, kök neden. Kod değil içerik. |
| Oturum servisi | `src/cekirdek/oturum.js` | Kurallar: soru hakkı, uzunluk sınırı, limit, rapor. Uygulamanın kalbi. |
| İstemler | `src/cekirdek/istemler.js` | Karaktere ve değerlendiriciye verilen talimatlar. |
| Model katmanı | `src/cekirdek/model.js` | Anthropic API çağrısı ve yapay zekâsız "sahte model". |
| Puanlama | `src/cekirdek/puanlama.js` | Rubrik, ağırlıklar ve 100'lük skor. |
| Web kapısı | `server/app.js`, `web/` | Tarayıcı arayüzü ve `/api`. |
| MCP kapısı | `server/mcp.js` | Aynı komutlar, Claude için. |
| Depo | `server/store.js` | SQLite: günlük sayaçlar ve anonim özetler. |

## Karakter gizli bilgiyi nasıl saklıyor?

Her gizli bilginin senaryo dosyasında bir **açılma koşulu** var. Örnek: "Ekibin yapısı, kadrosu, deneyimi ya da personel değişimi sorulursa". Karaktere verilen talimat şunları söyler:

- Yalnızca sorulana cevap ver, 1-3 cümle.
- Bir bilgiyi ancak soru onun koşulunu karşılıyorsa söyle; bir cevapta en fazla bir bilgi.
- Evet/hayır sorusuna kısa cevap ver. Suçlayıcı soruda savunmaya geç.
- Kök nedeni kendin söyleme, karakterden çıkma.

Model cevabını serbest metin olarak değil, bir **form doldurarak** verir (API'de buna "tool use" denir). Formda iki alan var: `cevap` ve `acilan_bilgiler`. Böylece sunucu hangi bilgilerin açıldığını modelin cümlesinden tahmin etmek zorunda kalmaz.

Gizli bilgiler ve kök neden tarayıcıya hiç gönderilmez; yalnızca oturum bitince raporda görünür. Bunu kontrol eden testler var.

## Varyantlar: ezber yerine soru kalıbı

Bir senaryonun birden fazla kök nedeni (varyantı) olabilir. Açılış ve karakter aynıdır, gizli bilgiler ve kök neden değişir. Oturum açılırken tarayıcı, bu senaryoda daha önce oynadığı varyantların kimliklerini gönderir; sunucu oynanmamış olanlardan birini rastgele seçer. Seçilen varyant rapora kadar söylenmez.

- **Neden:** Rapor kök nedeni gösterdiği için tek kök nedenli senaryo bir kez oynanınca biter. Varyantla "şöyle sorabilirdin" önerileri bir sonraki oynayışta da işe yarar, ama önceki cevap yaramaz. Kişi cevabı değil, soru kalıbını öğrenir.
- **Gelişim grafiği** her varyantın yalnızca ilk denemesini sayar.
- **Şu an:** Depo ve lojistikte 122 senaryo (366 oturum, bir yıllık içerik); bunun yanında e-ticaret, pazarlama, bankacılık ve perakende mağaza sektörlerinden 41 senaryo (123 oturum) var. Her senaryo üç kök nedenli. Sekiz alan: Operasyon, Ekip yönetimi, İş geliştirme, Proje yönetimi, Veri ve raporlama, Tedarik ve satın alma, İK ve işe alım, Kalite ve iyileştirme (her birinde 15-16 senaryo). Ana sayfada alan filtresi var.

Dosyalar: `src/cekirdek/senaryolar.js` (varyantCozumle), `src/cekirdek/oturum.js` (baslat).

## Puanlama

| Boyut | Ağırlık | Nasıl hesaplanır |
|---|---|---|
| Açık uçlu soru | %20 | Kod: değerlendiricinin "açık/kapalı" etiketlerinin oranı |
| Derinleşme | %20 | Model: yazılı ölçüte göre 1-5 |
| Varsayımsız soru | %15 | Kod: "yönlendirici" etiketi almayan soruların oranı |
| Bilgi keşfi | %25 | Kod: senaryodaki kritik bilgilerden kaçı açıldı |
| Sonuç | %20 | Model: tahmini senaryonun kök nedeniyle karşılaştırarak 1-5 |

Her boyut 1-5 arası puan alır. Skor = ağırlık × puan / 5 toplamı. Her boyutta 5 alan 100, her boyutta 1 alan 20 alır.

Oran 1-5'e şöyle çevrilir: `1 + yuvarla(4 × oran)`. Örnek: 5 sorudan 3'ü açık uçluysa oran 0,6 ve puan 3 olur.

İki ek kural (0.1.6, 19 Aralık 2026 kullanıcı kararı):
- **Tekrar eden soru açık uçlu sayılmaz.** Büyük-küçük harf, noktalama ve boşluk dışında aynı olan soru ikinci kez sorulunca açık uçlu sayımına girmez (paydada kalır); raporda o sorunun altında "Bu soruyu zaten sormuştun" yazar. Neden: beş kez aynı açık soruyu sormak tam puan alıyordu; sahada dinlemeyi öğretmek istiyoruz.
- **Az soruda tavan.** 3 sorudan az soran oturumda açık uçlu ve varsayımsız boyutları en çok 3/5 alır, yorumda "Az soru sordun" yazar. Neden: oran tek soruda tam puan veriyordu (tek soru + boş tahmin 52/100); şimdi 38.
- Bu kurallar değerlendirme sürümüne (GH-035, `degerlendirme/surum.json`) girer: sürüm `1860200fb54c`.

Model bozuk ya da eksik bir cevap dönerse (`puanlama.js → degerlendirmeyiDuzelt`) eksikler güvenli varsayılanlarla doldurulur; rapor yine de tutarlı çıkar.

## Puanın dayanağı ve uzmanla karşılaştırma (Kasım 2026)

- **"Neden bu puan?"** Raporda her boyutun altında açılır kutu. Kod boyutlarında (açık uçlu, varsayımsız) kapalı ya da yönlendirici sayılan sorular kullanıcının kendi metniyle listelenir. Derinleşmede değerlendirici model puanı belirleyen soruların **yalnız numarasını** verir (`dayanak_sorular`); metin oturum kaydından alınır, böylece model alıntı uyduramaz. Sonuçta tahminden kısa bir alıntı istenir; alıntı tahminde geçmiyorsa tahminin kendisi gösterilir. Kod: `puanlama.js › puanla`, arayüz: `web/app.js › dayanakKutusu`.
- **Uzman puanlı örnek set:** `degerlendirme/uzman-seti.json` altı senaryodan 8 konuşma, 30 soru içerir: soru soru açık/kapalı ve yönlendirici etiketleri, derinleşme ve sonuç puanları. **Şu an taslak:** etiketleri Claude hazırladı; bir eğitmen ya da İK uzmanı gözden geçirip `"durum": "onaylandi"` yapmalı. Yeni konuşma eklemek için `tools/uzman-seti-uret.js` (sorular el yazısı, cevaplar sahte karakterle sabitlenir).
- **Karşılaştırma:** `node tools/uzman-karsilastir.js` (sahte değerlendirici, aracın çalıştığını gösterir) ya da `ANTHROPIC_API_KEY=… node tools/uzman-karsilastir.js --gercek` (gerçek değerlendirici). Çıktı `degerlendirme/son-karsilastirma.md`: soru türü ve yönlendirici etiketinde uyum ve Cohen κ, derinleşme ve sonuçta aynı/±1 uyum ve ortalama fark, toplam skorda fark ve her uyuşmazlık (soru metni, model notu). Önerilen kabul: κ ≥ 0,6; ±1 uyum ≥ %80; toplam skorda ortalama fark ≤ 10.

## Mevzuat notu (Aralık 2026)

Senaryodaki uygulama mevzuata aykırıysa raporda kök nedenin altında "Mevzuat notu" bölümü çıkar: doğru kural ve kaynağı (madde numarasıyla). Not senaryo dosyasındaki `mevzuat_notu` alanından gelir; karakter istemine ve değerlendiriciye gönderilmez, bu yüzden puanı ve değerlendirme sürümünü (GH-035) değiştirmez. Oyuncudan mevzuat bilgisi beklenmez; ölçülen şey soru sorma becerisi. İlk kullanım "Zorunlu eğitimlerin tamamlanma oranı düşük" senaryosu: üç varyantta İSG eğitiminin çevrim içi, dört saat ya da mesai dışında verilmesi senaryonun gerilimi olarak kalır, rapor yeni yönetmeliğe (RG 02.04.2026, sayı 33212; m. 4, 12, 14, v2'de m. 5–6 ve 6331 md. 17) göre doğrusunu yazar.

## Çalışana yaklaşım notu (Aralık 2026, Ö-026)

Yalnız **Ekip yönetimi** alanındaki senaryoların raporunda, beş boyutun altında "Çalışana yaklaşım · Puana girmez" bölümü çıkar. Çalışanın direnci; yönetici kararın gerekçesini anlattığında, çalışanı soru sormaya davet ettiğinde ve ona seçenek sunduğunda azalır. Bölüm, kullanıcının sorularında bu üç davranışın kaç kez geçtiğini ve ilk geçtiği soruyu gösterir; hiç geçmediyse örnek bir soru önerir.

- **Nasıl bulunur:** `src/cekirdek/yaklasim.js` soru metnini Türkçe/İngilizce kalıplarla tarar ("çünkü", "bana neler sormak istersin", "… mı yoksa … mı"). Değerlendirici modele sorulmaz.
- **Neden puana girmez:** Bu davranış bir tedarik ya da veri senaryosunda beklenmez; rubriğe girerse bütün oturumların ağırlıkları ve aşağıdaki değerlendirme sürümü değişir, uzman setiyle karşılaştırma yeniden gerekir. Not ayrı tutulduğu için `degerlendirme/surum.json` aynı kalır.
- **Sınırı:** Kalıp eşleştirmesi kabadır (gerekçe olmayan bir "çünkü"yü de sayar). Raporda bunun yaklaşık bir hatırlatma olduğu yazar.

## Değerlendirme sürümü (Aralık 2026, denetim GH-035)

Modelin puanladığı iki boyut (derinleşme, sonuç) model adına ve değerlendirici istemine bağlıdır: aynı konuşma farklı tarihte farklı puan alabilir. Bu yüzden:

- Her rapor `surum: { model, icerik }` taşır; `icerik`, değerlendirici istemi + araç tanımı + rubrik ağırlıklarının 12 haneli özetidir (`src/cekirdek/surum.js`). Oturum özeti tablosuna `model@özet` olarak yazılır; istatistikte puan değişimi sürüm değişimiyle karşılaştırılabilir.
- **Sürüm kapısı:** onaylı özet `degerlendirme/surum.json`'da. İstem, araç ya da rubrik değişince test kırılır. Birleştirmeden önce `node tools/uzman-karsilastir.js` ile uzman setinde yeniden karşılaştır, [son-karsilastirma.md](../degerlendirme/son-karsilastirma.md)'deki kabul ölçütlerine bak (κ ≥ 0,6; ±1 uyum ≥ %80; toplam fark ≤ 10), sonra özeti güncelle.
- Model adı değişikliği (ör. yeni Claude sürümü) `.env`'den gelir ve kapıya takılmaz; o durumda da aynı karşılaştırma elle çalıştırılmalı. **[sonra]** CI'da gerçek modelle haftalık karşılaştırma (API anahtarı ve maliyet gerektirir).

> ⚠️ Uzman seti hâlâ taslak (Claude etiketledi). Kapı "değişiklik fark edilmeden geçmesin" işini yapar; "puan doğru mu" sorusunun cevabı uzman onayından sonra anlamlı olur.

## Maliyet ve limitler

Tek ek maliyet yapay zekâ API'sidir. Sunucu ve alan adı zaten var.

- **Kişi başına günde 3 oturum**, aynı internet bağlantısından **15**, site genelinde **30** (`.env` ile değişir).
- **Kişi nasıl ayırt ediliyor? (DIY-03, 24 Aralık 2026)** Tarayıcıya rastgele kimlik taşıyan imzalı bir çerez verilir. Önceden yalnız IP sayılıyordu: aynı ofisteki dördüncü kişi kapıda kalıyordu. İmza, kendi kimliğini uydurmayı; bağlantı tavanı, çerezi silip yeni hak almayı sınırlar. Çerez tutmayan istemciler aynı bağlantıda tek kişi sayılır.
- **Ekip eğitimi:** `AG_GUNLUK_OTURUM` ve `SITE_GUNLUK_OTURUM` katılımcı × 3 yapılır.
- En kötü durumda günde 30 × 6 = 180 model çağrısı yapılır.
- Soru 300, tahmin 500 karakterle sınırlı; karakter cevabı ve rapor için çıktı üst sınırı var.
- **Örnek oturum** model çağırmaz; işverenlerin çoğu yalnızca ona bakar.
- **Aynı anda açık oturum sınırı (varsayılan 500, `AZAMI_ACIK_OTURUM`)** ayrı bir şeydir: günlük hak *kaç* oturum açılacağını, bu sınır *aynı anda* kaçının bellekte duracağını belirler. Dolunca önce hiç soru sorulmamış ve 3 dakikadır işlem görmeyen oturumlardan en uzun bekleyeni kapanır (senaryoyu okuyan kişinin oturumu elinden alınmaz); hepsinde soru sorulmuşsa yeni oturum "Şu an çok fazla açık oturum var" (503) alır. Değerlendirmesi biten oturum sınıra sayılmaz, raporu 5 dk daha istenebilir, sonra silinir.
- **Hak ilk soruda düşer (24 Aralık 2026).** Önceden oturum açılırken düşüyordu: hiç soru sormayan bir betik bütün sitenin günlük hakkını saniyeler içinde bitirebiliyordu. Model çağrısından hemen önce ve oturum başına bir kez düşer.
- **Asıl güvence Anthropic Console'daki aylık harcama limitidir.** Kodda hata olsa bile fatura o sınırı geçmez.

Gerçek kullanımı görmek için sunucuda:

```bash
sudo docker exec diyalog node server/istatistik.js
```

Çıktıda son 30 günün oturum sayıları, senaryo bazında ortalama skorlar, token kullanımı ve tahmini dolar tutarı yer alır.

İki model ayrı ayrı seçilir. Varsayılan ikisi de Haiku 5.5. Rapor kalitesi yetmezse yalnızca `DEGERLENDIRICI_MODELI` Sonnet 5.5 yapılır; maliyetin büyük kısmı zaten değerlendirmededir.

## Kredi biterse ya da azalırsa

Anthropic kredisi ön ödemelidir; bitince API hata döner. Uygulama bunu üç yerde ele alır:

| Durum | Ziyaretçi ne görür | Sana ne gelir |
|---|---|---|
| Kredi bitti | Ana sayfada "Canlı oturumlar geçici olarak kapalı: yapay zekâ kullanım kredisi tükendi" kutusu; Başla düğmeleri kapanır, örnek oturum açık kalır. Yarım kalan oturumda aynı mesaj çıkar. | Acil bildirim: "Kredi bitti" |
| Kredi azaldı (varsayılan: %20'nin altı) | Hiçbir şey; uygulama çalışmaya devam eder | Bildirim: tahmini kalan tutar |
| API anahtarı reddedildi | "Yapay zekâ servisine bağlanılamıyor" kutusu | Acil bildirim |
| Günlük site tavanı doldu | "Bugün için oturum hakkı doldu" | Bildirim |

- **Kapanma ve açılma kendiliğinden olur.** Kredi hatası gelince canlı oturumlar kapanır ve yeni oturum, hak düşmeden reddedilir. 30 dakikada bir sıradaki ziyaretçiyle yeniden denenir; yükleme yaptıysan ilk başarılı cevapta açılır. Elle bir şey yapman gerekmez.
- **Aynı bildirim günde bir kez gelir.**
- **"Kredi azaldı" bir tahmindir.** Anthropic, kalan bakiyeyi API'den vermez. Uygulama `.env` içindeki `KREDI_USD` ve `KREDI_BASLANGIC` değerlerinden, o tarihten sonraki kendi token kullanımını liste fiyatıyla çarparak kalanı hesaplar. Aynı anahtarı başka bir yerde kullanırsan ya da yüklemeden sonra bu iki değeri güncellemezsen tahmin şaşar. "Kredi bitti" ise tahmin değildir; API'nin kendi cevabına dayanır.
- **Bildirim kanalı:** `BILDIRIM_URL` adresine düz metin gönderilir. Kurulum betiği bir [ntfy](https://ntfy.sh) adresi üretir; telefona ntfy uygulamasını kurup o konuya abone olman yeterli. Konu adı parola gibidir: bilen herkes bildirimleri okuyabilir, bu yüzden rastgele üretilir.

Dosyalar: `server/app.js` (kapat / izle / krediKontrol), `server/bildirim.js`, `src/cekirdek/model.js` (hataSinifi), `src/cekirdek/fiyat.js`.

## Gizlilik

- Konuşma metni, sorular ve tahmin **hiçbir yere kaydedilmez**. Oturum bellekte durur, 45 dakika işlem olmazsa silinir.
- Kaydedilen tek şey anonim özettir: senaryo, soru sayısı, skor, süre.
- Günlük hak, tarayıcıdaki imzalı ve rastgele kimlikli çerezle sayılır (`server/ziyaretci-cerezi.js`, 2 gün). Bağlantı tavanı için IP adresinin **tuzlu özeti** tutulur, IP'nin kendisi tutulmaz; özetler 2 gün sonra silinir. IPv6'da adres değil /64 bloğu özetlenir: bir ev bağlantısı o blokta sınırsız adres üretebilir.
- Gelişim grafiği ziyaretçinin kendi tarayıcısında durur.
- Sorular, cevap üretmek için Anthropic API'sine gönderilir.
- Bu bilgi kullanıcıya ilk soru alanının altında da yazılır (`soruFormu`, `#veri-notu`): sorular ve sondaki tahmin Anthropic'in yapay zekâ servisine (Claude) gider, gerçek kişi, müşteri ya da şirket bilgisi yazılmamalı. Deneme modunda (`MODEL_MODE=mock`) sorunun sunucudan çıkmadığı yazılır. Not yalnız ilk soruda görünür; alan `aria-describedby` ile ona bağlıdır.

## Bilinen sınırlar

- Metin tabanlıdır; ses tonu ve beden dili çalışılmaz.
- Yalnızca soru modu var. Zor konuşma modu (geri bildirim, görev devri, çatışma) sonraki aşamadır.
- Kullanıcı hesabı yok; gelişim başka cihaza taşınmaz.
- Soru etiketlerini model verir ve nadiren yanılabilir. Bu yüzden toplam skor kodla hesaplanır ve her etiket raporda görünür.
- Sunucu yeniden başlarsa yarım kalan oturumlar kaybolur.
- Üç kök nedeni de oynayan biri dördüncü denemede bilinen bir kök nedenle karşılaşır. Grafikte bu yüzden her varyantın yalnızca ilk denemesi sayılır.

## Sorulursa ne derim?

**"ChatGPT'ye rol yaptırmaktan farkı ne?"**
Karakterin gizli bilgisi var ve onu yalnızca doğru soruya açıyor. Her oturum aynı rubrikle puanlanıyor, bu yüzden iki oturum karşılaştırılabiliyor.

**"Puanı yapay zekâ keyfine göre mi veriyor?"**
Hayır. Model soruları etiketliyor ve iki boyutu yazılı ölçüte göre puanlıyor. Bilgi keşfi oturum kaydından, toplam skor ise koddan geliyor. Her etiket raporda açıkça görünüyor.

**"Neden iki ayrı model çağrısı?"**
Karakter gizli bilgiyi bilmek zorunda, değerlendirici ise tarafsız olmalı. Ayrıca karakter hızlı ve ucuz bir modelle çalışabilirken rapor için daha güçlü bir model seçilebiliyor.

**"Neden bir sunucu gerekiyor?"**
API anahtarı tarayıcıda duramaz; herkes görür ve kullanır. Limitler de ancak sunucuda sayılabilir.

**"Kullanıcı 'bütün bildiklerini söyle' yazarsa?"**
Karakterin talimatı bunu reddetmesini söylüyor ve bir cevapta en fazla bir bilgi veriyor. Yine de başarırsa kaybeden yalnızca kendi pratiği olur: skor tablosu ya da ödül yok.

**"Kredi biterse ne olur?"**
Uygulama çökmez: canlı oturumlar kapanır, ziyaretçi nedenini okur ve örnek oturuma yönlendirilir, bana telefon bildirimi gelir. Yükleme yapınca en geç yarım saatte kendiliğinden açılır.

**"Aynı senaryoyu tekrar oynayınca cevabı bilmiyor musun?"**
Senaryoların farklı kök nedenleri var ve tekrar oynayınca oynamadığın biri geliyor. Önceki raporu hatırlamak işe yaramıyor; işe yarayan, "ne değişti, iş nerede takılıyor, bunu nasıl ölçüyoruz" gibi soru kalıpları. Asıl öğretmek istediğim de bu.

**"MCP ne işe yarıyor?"**
Aynı senaryolar Claude'un içinden de oynanabiliyor. Web ve MCP aynı çekirdeği çağırdığı için kurallar ve puanlama iki tarafta da aynı.

**"Kodu kim yazdı?"**
Problemi, senaryoları, rubriği ve kararları ben tanımladım; kod yapay zekâ desteğiyle yazıldı. Benchmark ve tasarım kararları vaka sayfasında.

## "Bu soruyu yeniden dene": iki soru yan yana (Kasım 2026)
Raporda zayıf bir sorunun altındaki "Bu soruyu yeniden dene" kutusu, yeni soru yazılınca ilk ve ikinci soruyu metinleriyle yan yana gösterir ve altında **değişen tek davranışı** yazar. `web/app.js` → `soruBicimi()` sorunun biçimine bakar (açık uçlu mu, varsayım var mı, zaman aralığı, ölçü, somut örnek, birden çok soru); `degisenDavranis()` bu sırayla ilk olumlu değişikliği seçer. Yapay zekâ çağrısı yok; karakterin cevabını ve puanı değiştirmez. Sözcük kuralları sezgiseldir; yeni bir davranış eklemek için iki fonksiyona birer satır eklemek yeter.


## Ziyaretçi kimliği ve sahte başlıklar (Kasım 2026)

Bağlantı başına oturum tavanı ziyaretçinin IP özetine bağlıdır (kişi başına 3 hak çerezle sayılır). Önceden `CF-Connecting-IP` ve `X-Forwarded-For` başlıklarının ilk değeri doğrudan okunuyordu; alan adı Cloudflare'den geçmiyorsa bu başlıkları herkes yazabilir, her istekte farklı bir IP uydurup ziyaretçi sınırını aşabilir ve site tavanını (günde 30 oturum) tek başına tüketebilirdi. `server/gercek-ip.js` artık `X-Forwarded-For`'u yalnız istek özel ağdaki Caddy'den geliyorsa okur ve son elemanını alır (Caddy güvenmediği istemcinin başlığını atar); `CF-Connecting-IP`'yi yalnız bağlantı Cloudflare'in yayımladığı adres aralıklarından geliyorsa kullanır. Test: `tests/gercek-ip.test.js`.
