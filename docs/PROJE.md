# Diyalog Atölyesi · Proje dokümanı

Yaşayan hâkimiyet rehberi. Amacı: kodu açmadan projeyi baştan sona anlatabilmen, bir mülakatta her kararı savunabilmen ve küçük bir değişikliği kendi elinle yapabilmen. Her geliştirme oturumunda güncellenir (en altta günlük).

Ayrıntı belgeleri: [Nasıl çalışır](NASIL_CALISIR.md) · [Senaryo yazma](SENARYO_YAZMA.md) · [Sunucu kurulumu](SUNUCU_KURULUMU.md) · [MCP](MCP.md) · [Mülakat kartı](MULAKAT.md)

---

## 1. Bir bakışta

| | |
|---|---|
| **Ne** | Yöneticiler için doğru soru sorma pratiği. Senaryo seç, karakterle konuş, 5 soruda kök nedeni bul; sorular tek tek puanlanır. |
| **Kimin için** | Yöneticiliğe hazırlanan ya da ekip yöneten kişiler (portföy projesi, ticari amaç yok) |
| **Canlı** | https://diyalog.ysfdurak.com (VPS, Docker, ortak Caddy) |
| **Depo** | https://github.com/ysfdurak/diyalog-atolyesi (herkese açık, PolyForm Shield lisansı) |
| **Durum** | Yayında. Soru modu: 166 senaryo × 3 kök neden = 498 oturum, 8 alan, 5 sektör; Türkçe ve İngilizce. Zor konuşma modu henüz yok. |
| **Yapay zekâ** | Anthropic API (Haiku 5.5): karakter cevapları ve değerlendirme |
| **Maliyet** | Oturum başına yarım sentin altı (tahmin); günlük limitler ve kredi bildirimiyle sınırlı |

## 2. Sorun ve verdiğin kararlar

**Sorun:** Yöneticilikte hata çoğu zaman yanlış cevap değil, yanlış sorudur. Kapalı ("Ekip mi isteksiz?"), yönlendiren ya da suçlayan soru kök nedeni saklar. Genel bir sohbet botu bunu öğretmez: istediğin her şeyi hemen söyler ve ölçmez.

**Senin kararların** (mülakatın asıl konusu):

| Karar | Neden | Bedeli / bilerek dışarıda kalan |
|---|---|---|
| Günlük hak kişi başına, imzalı çerezle; bağlantı başına ayrı tavan (DIY-03, 24 Aralık 2026) | Aynı ofisteki dördüncü kişi kapıda kalmasın | Çerezini silen kişi yeni hak alabilir; bağlantı tavanı (15) bunu sınırlar |
| Hak ilk soruda düşer (DIY-02, 24 Aralık 2026) | Soru sormayan ziyaretçi ya da betik kimsenin hakkını yakmasın | Boş oturum açmak bedava; yer dolunca 3 dakikadır işlem görmeyen boş oturum kapatılır |
| Karakter gizli bilgiyi yalnız doğru soruya açar | Beceriyi geliştiren şey bu zorluk | Karakterin ayarı (ne kadar kolay açtığı) gerçek modelle denenmeli |
| Her oturum aynı rubrikle puanlanır; puanın çoğu kodla hesaplanır | Oturumlar karşılaştırılabilsin, "yapay zekâ keyfine göre puanlıyor" denmesin | Model soruları yine de yanlış etiketleyebilir |
| Varyant sistemi: aynı durum, farklı kök neden | Rapor cevabı gösterdiği için tek kök nedenli senaryo bir kez oynanınca "yanıyordu" | Her varyant ayrı içerik emeği |
| Kapsam sınırı: 2 mod, ~10 senaryo; ses, video, hesap yok | Portföy projesi; işverene yeni bir şey göstermeyen emek israf | Ticari ürün özellikleri yok |
| Aday Atölyesi'ne modül değil, ayrı uygulama | Aday Atölyesi yapay zekâsız ve sıfır maliyetli; kitleleri farklı | İki uygulama arasında köprü bağlantısı gerekir |
| Konuşma metni kaydedilmez | Gizlilik; kaydedilecek bir şey yoksa sızacak bir şey de yok | Kullanıcı eski konuşmasını sunucudan geri alamaz |
| Kredi biterse kapan, bildir, kendiliğinden aç | Fatura sürprizi ve bozuk görünen site olmasın | "Kredi azaldı" bir tahmin |

Benchmark ve konumlandırma: Kovuldun (Türkçe, ikna odaklı, eğlence) ile Yoodli, Exec, Mursion (İngilizce, kurumsal) arasında Türkçe, soru sormayı ölçen bireysel bir boşluk.

## 3. Mimari ve veri akışı

```mermaid
flowchart LR
  T[Tarayıcı<br/>web/app.js] -- /api --> W[Web kapısı<br/>server/app.js]
  C[Claude / MCP istemcisi] -- /mcp + anahtar --> M[MCP kapısı<br/>server/mcp.js]
  W --> O[Oturum servisi<br/>src/cekirdek/oturum.js]
  M --> O
  O --> S[Senaryolar<br/>senaryolar/*.json]
  O --> K[Model katmanı<br/>model.js]
  K -- karakter + değerlendirme --> A[(Anthropic API)]
  O --> P[Puanlama<br/>puanlama.js]
  W --> D[(SQLite: sayaçlar,<br/>anonim özet)]
  W -. kredi bitti / azaldı .-> N[ntfy bildirimi]
```

**Bir oturumun yolu:**
1. Tarayıcı senaryoyu ve bu senaryoda daha önce oynadığı varyant kimliklerini gönderir.
2. Sunucu günlük limite bakar (hak henüz düşmez), oynanmamış bir varyantı rastgele seçer, oturumu **bellekte** açar.
3. İlk soruda hak düşer. Her soru: karakter çağrısı → cevap + "bu cevapta açılan bilgi kimlikleri".
4. Tahmin: değerlendirici çağrısı → soru etiketleri + iki boyutun puanı → kod skoru hesaplar → rapor.
5. Sunucuya yalnız anonim özet yazılır (senaryo, varyant, soru sayısı, skor, süre). Gelişim kaydı tarayıcıda.

**İkili yapı:** Kurallar tek yerde (oturum servisi). Web ve MCP aynı komutları çağırır: `baslat`, `soruSor`, `degerlendir`. Web'de bir de `devam` var: sayfa yenilenince konuşmayı geri verir. Bir kural değişirse iki kapı da aynı anda değişir.

## 4. Teknoloji seçimleri

| Seçim | Neden | Elenen alternatif |
|---|---|---|
| Node.js, yerleşik `http` | Az bağımlılık, küçük konteyner | Express: bu boyutta gereksiz katman |
| Derleme adımsız düz JS arayüz | Tek dosya, hızlı açılış, kolay inceleme | React: üç ekran için ağır |
| SQLite (`node:sqlite`) | Yalnız sayaç ve özet tutuluyor; ek servis yok | Ortak PostgreSQL: bu iş için fazla |
| Anthropic "tool use" ile zorunlu biçim | Model serbest metin yazamaz, JSON ayrıştırma hatası olmaz | Serbest metinden düzenli ifadeyle okumak |
| Karakter ve değerlendirici ayrı model ayarı | Karakter hızlı/ucuz, değerlendirici gerekirse güçlü | Tek model: maliyet ya da kalite kaybı |
| Senaryolar JSON dosyası | Yeni senaryo kod değil içerik işi; alan bilgin doğrudan girer | Veritabanı ve yönetim paneli: gereksiz |
| ntfy bildirimleri | Hesapsız, telefona anında | E-posta: kurulumu ağır |

## 5. Kod turu

| Dosya | Ne yapar | Bilmen gereken |
|---|---|---|
| `src/cekirdek/senaryolar.js` | Senaryoları okur, doğrular, varyantları çözer | Hatalı senaryoyla sunucu **başlamaz**. Varyantsız eski dosya tek varyant (`v1`) sayılır. `herkeseAcik` gizli bilgiyi asla dışarı vermez. |
| `src/cekirdek/oturum.js` | Uygulamanın kalbi: oturum aç, soru sor, değerlendir | Soru hakkı, uzunluk sınırı, eşzamanlı istek kilidi, varyant seçimi burada. Model tanımsız bir bilgi kimliği dönerse yok sayılır. |
| `src/cekirdek/istemler.js` | Karaktere ve değerlendiriciye verilen talimatlar | Karakterin davranışını ayarlamak isteyince değişecek dosya burası. |
| `src/cekirdek/model.js` | Anthropic çağrısı ve sahte (kural tabanlı) model | Kredi/yetki/geçici hata ayrımı burada. Sahte model testler ve anahtarsız deneme için; `ipucu_kelimeler` yalnız onu ilgilendirir. |
| `src/cekirdek/puanlama.js` | Beş boyut, ağırlıklar, 100'lük skor | Modelden bozuk çıktı gelirse güvenli varsayılanlara çeker. |
| `src/cekirdek/uzman.js` | Model puanlarını uzman puanlarıyla karşılaştırır (kappa) | `degerlendirme/` klasöründeki taslak setle çalışır. |
| `server/app.js` | HTTP, limitler, kredi durumu, güvenlik başlıkları | Kredi bitince kapanma ve 30 dakikada bir yeniden deneme burada. |
| `server/gercek-ip.js` | Ziyaretçinin gerçek IP'si | Başlığa yalnız güvenilen vekilden (Caddy, Cloudflare) gelirse güvenir; Cloudflare adres listesi elle güncellenir. `sinirAnahtari` IPv6'yı /64 bloğuna indirger. |
| `server/mcp.js` | Aynı komutları MCP araçları olarak sunar | Kural içermez; anahtarsız açılmaz. |
| `server/store.js` | SQLite: sayaçlar, anonim özet, kullanım | Eski veritabanına yeni sütunu kendisi ekler. |
| `web/soru-bicimi.js` | Sorunun biçimi: açık uçlu mu, varsayım ya da suçlama taşıyor mu (TR ve EN yan yana) | Tek kaynak: rapordaki "Bu soruyu yeniden dene" ve sahte model birlikte kullanır. Testi aynı sorunun iki dilini karşılaştırır. |
| `web/app.js` | Üç ekran: ana sayfa, oturum, rapor | Metinler `textContent` ile yazılır (`innerHTML` yok). "Bu soruyu yeniden dene" de burada. |

**Bir varyantın yolu (örnek):** `depo-verim-dususu.json` içinde `varyantlar[2]` → `varyantCozumle` onu açılış ve karakterle birleştirir → oturum bu birleşik nesneyle çalışır → istem ve puanlama farkı bilmez. Yani varyant sistemi çekirdeğin geri kalanını değiştirmedi; bu, iyi bir tasarım sınırı örneği.

### 5.1 Ders: günlük hak ne zaman düşmeli?

**Neden var:** Her oturum yapay zekâ parası harcar. Günde ziyaretçi başına 3, site genelinde 30 oturum sınırı bunu durdurur.

**Yanlış:** hakkı oturum açılırken düşürmek. Denetimde yerelde 10 adresle 30 oturum açıldı, tek soru sorulmadı ve 0,06 saniyede bütün sitenin günlük hakkı bitti. Para gitmedi ama site o gün herkese kapandı. Bir de aynı evin 10 IPv6 adresi 10 ayrı kişi sayıldı.

**Doğru:** hakkı ilk soruda, model çağrısından hemen önce düşürmek.

```js
if (!o.hakDustu) {                                  // bu oturum için daha önce düşmediyse
  const hak = limit(o.kanal, o.ziyaretci, true);    // true: sayaçtan düş
  if (!hak.izin) throw new KuralHatasi(hak.mesaj, { durum: 429, kod: 'limit' });
  o.hakDustu = true;                                // aynı oturumda bir daha istenmez
}
const yanit = await model.karakter({ … });          // para burada harcanır
```

- **Neden cevaptan sonra değil?** On oturumu önceden açıp aynı anda soran kişi, sayaç daha düşmeden on çağrı yaptırırdı. Önce düşmek bunu kapatır.
- **Yan etkisi ve çözümü:** Boş oturum açmak artık bedava. 500'lük yer dolunca 3 dakikadır işlem görmeyen boş oturumlardan en uzun bekleyeni kapatılır; soru soran da senaryoyu henüz okuyan da yerini kaybetmez. İlk sürümde en eski boş oturum hemen kapanıyordu: okuyan kişinin ilk sorusu "Oturum bulunamadı" alıyordu (yük testi, 24 Aralık 2026). Bedeli: biri bir anda 500 boş oturum açarsa yeni gelenler en çok 3 dakika "çok fazla açık oturum" görür.
- **IPv6:** İnternet sağlayıcı bir eve tek adres değil, `/64` denen koca bir blok verir. Sayaç bu yüzden bloğu sayar (`sinirAnahtari`).
- **Depodaki karşılığı:** Rampa randevusu alıp gelmeyen tır, rampayı bütün gün dolu göstermemeli. Rampa, tır yanaşınca dolar.

### 5.2 Ders: sayfa yenilenince konuşma neden kayboluyordu?

**Neden var:** Telefonda başka uygulamaya geçince tarayıcı sekmeyi bellekten atabilir ve dönünce sayfayı baştan yükler. Konuşma yalnız sayfanın belleğindeydi, hak da gitmiş oluyordu. Oysa sunucu oturumu 45 dakika tutuyordu.

**İçeride ne oluyor:** Sekme yalnız oturumun rastgele kimliğini saklar (`sessionStorage`). Açılışta `/api/oturum/devam` sorulur; sunucu mesajları ve kalan soruyu döner, ana sayfada "Yarım kalan konuşmana dön" çıkar. Yanıt yolda kaybolursa (telefonda bağlantı kopması) yazılan soru kutuda kalır; yeniden gönderilince aynı `istekNo`yu taşır, sunucu ilk cevabı döner ve hak ikinci kez düşmez.

- **Konuşma metni neden sekmede saklanmıyor?** Uygulama "konuşma kaydedilmez" diyor. Kimlik yeter; metin zaten sunucunun belleğinde.
- **Değerlendirme sürerken yenilenirse:** Sunucu raporu 5 dakika tutar, düğme "Raporu aç" olur.
- **Soru sorulmamışsa:** Kutu çıkmaz ve çıkışta onay sorulmaz, çünkü kaybedilecek hak yoktur. Yalnız gönderilmemiş yazı varsa "çıkarsan silinir" diye sorulur.

## 6. Sunucu ve yayın

Ortak altyapı (VPS, Docker, ortak Caddy, Cloudflare) site deposunda anlatılır. Bu projeye özgü olanlar:

- Kurulum ve güncelleme tek komut: `bash ~/ysfdurak.com/sunucu/kurulum-diyalog.sh`. Ayrıntı: [SUNUCU_KURULUMU.md](SUNUCU_KURULUMU.md)
- Konteyner sertleştirilmiş: salt okunur kök, yetkiler kapalı, bellek ve süreç sınırı, dışarıya port açılmaz (`deploy/docker-compose.ortak.yml`).
- Ayarlar `~/diyalog-atolyesi/.env`: API anahtarı, limitler, `BILDIRIM_URL`, `KREDI_USD`.
- Kullanım ve tahmini maliyet: `sudo docker exec diyalog node server/istatistik.js`
- Ölçüm: yalnız resmî adreste `olcum.ysfdurak.com` betiği yüklenir; kendi kurulumlar dışarıya istek atmaz.

## 7. Testler

- **Otomatik:** `npm test` (yapay zekâ çağrısı yok; 24 Aralık 2026'da 82 test geçti) ve tarayıcı testleri (duman, İngilizce, yarım kalan konuşma, telefon: 360 px + %125 yazı, 390, 414 px'te yatay taşma yok ve dokunma alanı ≥ 32 px). Hepsi her pull request'te GitHub Actions'ta çalışır.
- **Kişi hakkı:** `tests/sunucu.test.js` içinde DIY-03 (aynı bağlantıda ayrı haklar, bağlantı tavanı, uydurma çerez). **İndirme ve sektör kartları:** `tests/tarayici/indir_test.py`.
- **Hak ve devam testleri:** `tests/sunucu.test.js` içinde DIY-02 (boş oturum hak yemez, aynı /64 tek ziyaretçi, aynı anda gelen ilk sorular sınırı aşamaz) ve DIY-04; tarayıcıda `tests/tarayici/yarim_test.py`.
- **Her varyant testi:** Her senaryonun her kök nedeninde, sahte modelle ideal sorular en az iki kritik bilgiyi açmalı ve suçlayıcı ilk soru "yönlendirici" sayılmalı. Yeni senaryo eklerken en çok bu test yakalar.
- **Uzman karşılaştırması:** `degerlendirme/son-karsilastirma.md`. Set **taslak** (etiketleri Claude hazırladı) ve yalnız ilk altı senaryodan.

**Son örneklem testi (24 Kasım 2026, yeni senaryolar, sahte model):**

| Adım | Beklenen | Gözlenen | Durum |
|---|---|---|---|
| Ana sayfa | 10 kart, yeni alan etiketi | 10 kart, "Proje yönetimi" etiketi | Geçti |
| Yeni kart | "3 farklı kök neden" yazısı | Görünüyor | Geçti |
| "Selin terfiyi reddetti" iki açık soru | Karakter ilgili bilgiyi açar | İki kritik bilgi açıldı | Geçti |
| Rapor | Kök neden bilgisi, tekrar önerisi | "2. kök nedenle karşılaştın" | Geçti |
| Konsol | Hata yok | Hata yok | Geçti |
| Canlı adres (`/api/durum`) | Depo senaryosu 3 varyantlı | v1, v2, v3 görünüyor; yapay zekâ açık | Geçti |
| Yeni senaryolar gerçek modelle | Karakter bilgiyi ne çok kolay ne çok zor açar | **Henüz denenmedi** | [doğrulanacak] |

## 8. Bilinen sınırlar ve sonraki adımlar

- **Gerçek model ayarı yapılmadı.** Senaryolar ve varyantlar yalnız sahte modelle doğrulandı. Önce bu.
- **İçerik hedefi tamam:** 166 senaryo × 3 kök neden = 498 oturum. Hiçbirinin gerçek modelle oynandığına dair kayıt yok; gerçekçilik incelemesi kullanıcıda. Ana sayfada sektör, alan ve oynama durumu (hiç oynamadıklarım, yeni kök nedeni kalanlar, bitirdiklerim) filtreleri birlikte çalışıyor. İlk partilerdeki konular kullanıcının kendi işinde yaşadığı sorunlardan seçildi.
- **Uzman seti taslak** ve yeni senaryoları kapsamıyor; bir eğitmen ya da İK uzmanı onaylamalı.
- Metin tabanlı; ses tonu ve beden dili yok. Hesap yok; gelişim başka cihaza taşınmaz, yalnız tablo (CSV) ve rapor metni olarak indirilir.
- Sunucu yeniden başlarsa yarım oturumlar kaybolur. Sayfa yenilenirse kaybolmaz; sekme kapatılırsa kaybolur.
- Aynı anda en çok 500 açık oturum (`AZAMI_ACIK_OTURUM`); canlı demoda günlük 30 oturum hakkı yüzünden soru sorulan oturumlar bu sınıra gelmez, 3 dakikadır işlem görmeyen boş oturumlar da yer dolunca kapatılır. Kurum kurulumunda yükseltilirse bellek de yükseltilmeli (SUNUCU_KURULUMU.md → Kapasite).
- Sonraki büyük adım: zor konuşma modu (geri bildirim, görev devri, çatışma, davranışsal liderlik), o da varyantlı. Ardından vaka sayfası ve Aday Atölyesi köprüsü.

## 8c. İngilizce sürüm: anahtar tabanlı çeviri (Aralık 2026)

Arayüz metni `__('Türkçe metin', [değer])`; İngilizcesi `web/i18n-en.js` (gerekçe ve araçlar: ysfdurak.com
`araclar/i18n/README.md`). Diyalog'da iki ayrı dil yolu var ve ikisi de korunur:

| Ne | Dil nereden |
|---|---|
| Arayüz metni, sunucu iletisi | `__()`; sunucuda istek dili `X-Dil` başlığı (`AsyncLocalStorage`), yazma isteği Türkçe, ekranda `__d()` |
| Senaryo içeriği ve yapay zekâ cevabı | oturum gövdesindeki `dil` alanı; `senaryolar-en/ozet.json`, İngilizce istem (değişmedi) |
| Senaryonun alan, yetkinlik, sektör adı | veri değeri: `i18n.json` `harici_json` + `harici_json_alanlar`; katalogda karşılığı zorunlu |
| Site sahibine bildirim, MCP iletisi | bilerek Türkçe (`__()` ile sarılmaz) |

**Ders:** Sunucu ve kullanıcı içeriği zaten `icerik()` (translate="no") ile ayrıldığı için geçiş en kolay olan proje bu
oldu: içerik ile arayüz metnini baştan ayırmak çeviri yöntemini değiştirmeyi ucuzlatır.

## 9. Mülakat soruları

Ayrıntılı kart: [MULAKAT.md](MULAKAT.md). Bu oturumdan eklenenler:

**"Aynı senaryoyu tekrar oynayınca cevabı bilmiyor musun?"**
Senaryoların farklı kök nedenleri var; tekrar oynayınca oynamadığın biri geliyor. Önceki raporu hatırlamak işe yaramıyor, işe yarayan "ne değişti, iş nerede takılıyor, bunu nasıl ölçüyoruz" gibi soru kalıpları. Asıl öğretmek istediğim de bu.

**"Varyantı nasıl seçiyorsun, kullanıcıyı nasıl tanıyorsun?"**
Hesap yok. Tarayıcı, oynadığı varyantların kimliklerini (v1, v2…) gönderiyor; sunucu oynanmamışlardan rastgele seçiyor. Kimlikler içerik taşımadığı için oyun sırasında hangi kök nedenin geldiği anlaşılmıyor.

**"Neden 'Proje yönetimi' diye yeni bir alan?"**
Soru sorma becerisi yalnız operasyona özgü değil. Proje gecikmesinde de aynı kalıplar ("ne değişti, en çok ne bekletiyor") farklı kök nedenlere (kapsam, tek anahtar kullanıcı, dış tedarikçi) götürüyor.

**"Yeni bir değerlendirme ölçütü ekleyecektin, neden puana katmadın?"**
"Gerekçe ver, soru sormaya davet et, seçenek sun" davranışı yalnız insan yönetimi konuşmasında anlamlı. Rubriğe eklesem tedarik senaryosunda seçenek sunmayan kişi haksız yere puan kaybederdi; ayrıca değerlendirme sürümü değişir, eski puanlarla yenileri karşılaştırılamaz ve uzman setiyle doğrulamayı baştan yapmak gerekirdi. Bu yüzden Ekip yönetimi raporlarına puansız bir not olarak ekledim; kurallarla bulunuyor, modele sorulmuyor, sürüm kapısı (`surum.json`) yerinde kaldı. Kullanıcılar notu kullanırsa boyuta çevirmek ayrı bir karar.

**"1000 kişi aynı anda gelirse ne olur?"**
Canlı demoda günde en çok 30 oturum açılır; bu yapay zekâ maliyetini sınırlayan bilinçli karar, gelen 31. kişi "bugünkü hak doldu" görür. Kapasiteyi ayrıca ölçtüm: yük testinde günlük hakkı atlayan bir test anahtarıyla 1000 sanal kullanıcı koştu. Bunda bir hata buldum: değerlendirmesi biten oturumlar 45 dakika açık sayılıyor, 500'lük sınırı 150 kullanıcıda dolduruyordu. Biten oturumları sınırdan çıkarınca bellek 364'ten 225 MB'a indi, hata oranı %27'den %10'a. Kalan %10 sınırın kendisi: aynı anda 500'den fazla kişi oturum açamaz. Kurumda gerekirse sınır ve bellek birlikte yükseltilir.

**"Günlük sınır ile aynı anda açık oturum sınırı neden ayrı?"**
Biri maliyeti (günde kaç model çağrısı), diğeri sunucuyu (aynı anda bellekte kaç oturum, aynı anda kaç model çağrısı) korur. Günde 10.000 oturum açılan bir kurumda bile aynı anda 500 kişi nadirdir; tersine günlük hak az olsa da bir eğitim anında herkes aynı dakikada başlayabilir.

**"canonical nedir, neden sabit yazmadın?"**
Google'a "bu sayfanın asıl adresi bu" diyen etiket. Aynı içerik birden çok adresle açılabiliyorsa (parametreli adres, uzantılı/uzantısız) Google'ın hangisini dizine alacağını söyler. Sabit yazsaydım, uygulamayı kendi sunucusuna kuran bir kurum Google'a benim adresimi göstermiş olurdu; bu yüzden adres kurulumun `APP_URL` ayarından geliyor.

## 10. Kendini test et

<details><summary>Senaryo dosyasında gizli bilgi en üstte de varyantların içinde de varsa ne olur?</summary>
Sunucu başlamaz; doğrulama "varyantlar kullanılırken gizli bilgiler her varyantın içinde olmalı" der. Belirsizlik yayına çıkmasın diye bilerek böyle.</details>

<details><summary>Toplam skoru kim hesaplıyor: model mi, kod mu?</summary>
Kod. Model soruları etiketler (açık/kapalı, yönlendirici) ve iki boyutu puanlar; açık uçluluk, varsayımsızlık ve bilgi keşfi oranlardan, toplam ağırlıklarla kodda hesaplanır.</details>

<details><summary>Kredi biterse ziyaretçi ne görür, sen ne alırsın?</summary>
Ziyaretçi "canlı oturumlar geçici olarak kapalı" mesajını görür, yeni oturum hak düşmeden reddedilir, örnek oturum açık kalır. Sana acil ntfy bildirimi gelir. Kredi yüklenince 30 dakika içinde kendiliğinden açılır.</details>

<details><summary>Sahte model gerçek modelden neyle ayrılır?</summary>
Sahte model `ipucu_kelimeler` listesine bakar; gerçek model `acilma_kosulu` cümlesini yorumlar. Bu yüzden sahte modelle geçen bir senaryo gerçek modelde farklı davranabilir.</details>

<details><summary>Hak neden oturum açılırken değil, ilk soruda düşüyor?</summary>
Para ilk soruda harcanır. Açılışta düşseydi soru sormayan bir betik bütün sitenin günlük hakkını bitirebilirdi.</details>

<details><summary>Gelişim grafiği neden yalnız ilk denemeyi sayar?</summary>
Aynı kök nedeni ikinci kez bulmak beceri değil hatırlamadır; sayılırsa skor şişer.</details>

## 11. Elle yapılacak alıştırma

**Değişiklik (10 dakika):** "Selin terfiyi reddetti" senaryosunda soru hakkını 5'ten 4'e indir ve farkı gör.
1. `senaryolar/terfi-reddi.json` dosyasında `"soru_hakki": 5` satırını `4` yap.
2. `npm test` çalıştır. Hangi test neden kırıldı? (İpucu: her varyant testi ilk soru + 4 ideal soru soruyor; 5 soru hakkı gerekiyor.)
3. Testin neyi koruduğunu anladıktan sonra değeri 5'e geri al.

**5 dakikalık demo akışı:**
1. Sorun (30 sn): "Yöneticilikte hata çoğu zaman yanlış sorudur."
2. Canlı oturum (2 dk): Depo senaryosunda önce kötü bir soru ("Ekip mi isteksiz?"), sonra iyi bir soru ("Verim düşmeden önce ne değişti?"). Farkı göster.
3. Rapor (1 dk): beş boyut, kaçırılan bilgiler, "Bu soruyu yeniden dene".
4. Tasarım kararı (1 dk): varyant sistemi ve puanın kodla hesaplanması.
5. Sınırlar (30 sn): gerçek model ayarı ve uzman onayı bekleyen değerlendirme.

## 11b. Kavram sözlüğü

| Terim | Açıklama |
|---|---|
| **Oturum** | Bir senaryonun baştan sona oynanışı: en çok 5 soru ve bir tahmin |
| **Varyant** | Aynı durumun farklı kök nedeni; tekrar oynayınca cevap değişir |
| **Rubrik** | Puanın neye göre verildiğini yazan ölçüt listesi |
| **Sahte model** | Yapay zekâ yerine geçen kurallı program; testler ücretsiz ve hep aynı sonuçla koşar |
| **MCP** | Claude gibi bir asistanın uygulamayı araç olarak kullanmasını sağlayan kapı |
| **/64 bloğu** | Bir ev bağlantısına verilen IPv6 adres kümesi |
| **sessionStorage** | Tarayıcının sekmeye ait geçici dolabı; sekme kapanınca silinir |
| **429** | "Hakkın ya da hızın doldu" anlamındaki sunucu yanıtı |

## 12. Değişiklik günlüğü

| Tarih | Değişiklik |
|---|---|
| 2026-12-24 | Yük testi: yer dolunca boş oturum hemen değil, 3 dakikadır işlem görmüyorsa kapanır. Önceden senaryoyu okuyan kişinin oturumu başkası açınca siliniyor, ilk sorusu 404 "Oturum bulunamadı" alıyordu (gece yük testinde 278–599 istek). `tests/cekirdek.test.js` "açık oturum sınırı" (eski kodda kırmızı). |
| 2026-12-24 | 0.1.11 · Arayüz dosyaları (HTML, betik, stil) sunucudan sıkıştırılmış gider (100 → 32 KB) ve değişmediyse yeniden inmez (ETag, 304); kurumun ters vekilinde sıkıştırma kapalı olsa da telefonda ilk açılış uzamaz. API yanıtları bilerek sıkıştırılmaz (`server/statik.js`, `tests/statik.test.js`). |
| 2026-12-24 | 0.1.11 · DIY-03: kişi başına hak imzalı çerezle, bağlantı tavanı 15. DIY-05: "Raporu indir", "Gelişimimi indir"; kaydedilemeyen skor ana ekranda da söylenir ve indirilen dosyada bulunur. DIY-07: ilk kartlarda her sektör |
| 2026-12-24 | 0.1.10 · Denetim DIY-02: hak ilk soruda düşer, IPv6 /64 bloğuyla sayılır, yer dolunca boş oturum kapanır. DIY-04: sayfa yenilenince "Yarım kalan konuşmana dön". DIY-06: README'de eski test sayısı ve "Arayüz Türkçedir" düzeltildi; bu rehberin eski sayıları (122 senaryo, 71 test) güncellendi. |
| 2026-12-22 | Sunucudaki tarih, metin katlama ve MCP özeti ortak çatıdan gelir; davranış aynı. |
| 2026-12-21 | Ölçüm: işlemler panelde görünmüyordu (ekran süresi var, "Henüz işlem yok"). `web/app.js` → `olc()` yalnız resmî demoda, oturumda bir kez: `islem:senaryo_basladi`, `islem:soru_sordu`, `islem:tamamladi`, `islem:ornek`; senaryo, soru ve cevap metni gitmez. Panelde ekran adları da hiç eşleşmiyordu: otomatik ekran adı yol + hash ile `ana_oturum`, `ana_rapor`, `ana_ornek` yazar, kayıtta `oturum`, `rapor`, `ornek` duruyordu (ysfdurak.com → `sunucu/olcum/projeler.json` düzeltildi, huni eklendi). Ders: ekran adını kayda yazmadan önce gerçekten gelen adı bir kez yakala. Deneme: sahte modelle tam oturum, yakalanan ölçüm paketi. |
| 2026-12-19 | 0.1.6 · Kullanıcı kararları (puanlama): tekrar eden soru (harf/noktalama farkı yok sayılır) açık uçlu sayılmaz, raporda "Bu soruyu zaten sormuştun (N. soru)" notu; 3 sorudan az soran oturumda açık uçlu ve varsayımsız en çok 3/5, yorumda "Az soru sordun". Kod kuralı değerlendirme sürümüne eklendi (GH-035; yeni özet `1860200fb54c`, sahte değerlendiriciyle uzman karşılaştırması yeniden koşuldu: toplam ort. fark 8,00 → 7,25). Örnek oturum yeniden üretildi (skor 76, değişmedi). Test: `tests/puanlama-kararlar.test.js` (eski kodda 3/3 kırmızı). |
| 2026-12-17 | 0.1.5 · Yöntem uygunluğu denetimi (İSG eğitim yönetmeliği taraması): "Zorunlu eğitimler" senaryosu yeni yönetmeliğe (RG 02.04.2026, sayı 33212) göre. Anlatıcının açılış cümlesi eğitimleri "yıllık" diye kural gibi sunuyordu; depolama çoğunlukla tehlikeli sınıfta ve tekrar eğitimi 2 yılda bir (m. 14), cümle "bu dönemki" oldu (TR + EN özet). Karakterin anlattığı yanlış pratik (tamamen çevrim içi, toplam dört saat, molada ya da evde) senaryonun gerilimi olarak kaldı; her varyantın raporuna yeni "Mevzuat notu" bölümü eklendi: tekrar eğitimi en az 8 ders saati (1 ders saati = 45 dk ders + 15 dk ara, m. 4, m. 14), işyerine özgü riskler bölümü tehlikeli sınıfta yüz yüze (m. 12), v2'de ayrıca eğitim süresi mesaiden sayılır (m. 5–6, 6331 md. 17). Yeni isteğe bağlı şema alanı `mevzuat_notu` (`metin` + zorunlu `kaynak`); İngilizcesi eksikse sunucu başlamaz. Neden `kok_neden`'e eklenmedi: kök neden değerlendiriciye gider, "Sonuç" puanını oyuncunun mevzuat bilip bilmediğine bağlardı. Not karaktere ve değerlendiriciye gitmez; puan ve GH-035 sürümü değişmedi. Test: `tests/cekirdek.test.js` "mevzuat notu" testleri (eski kodda 5'i kırmızı): aynı v2 oturumu notlu ve notsuz TR/EN aynı puanı alır, API isteğinde not yok. |
| 2026-12-17 | 0.1.4 · Çok gözlü tarama düzeltmeleri. Gelişim grafiği artık çiziliyor: `el()` iç içe dizinin yalnız bir katını açıyordu, SVG boş kalıyordu. Ortalama da grafik gibi yalnız ilk denemeleri sayar. Suçlayan soru ("Neden işinizi düzgün yapmıyorsunuz?") artık "tarafsız" denip övülmüyor; kurallar iki kopya yerine `web/soru-bicimi.js`'te. Telefonun Geri tuşu oturumu sormadan bitirmiyor: "Hayır" denirse oturum ve yazılan soru yerinde kalır. Telefonda yazı kutusu her cevaptan sonra ekranda kalıyor; süzgeç sayıları öteki seçime uyuyor. Üç senaryoda mantık hatası düzeltildi (mağaza firesi, fikir destek bulmuyor, A/B testi). Yeni ekran testleri (`tests/ekran/`): 40 denetim, yeni sürümde 0 bulgu (ilk 34'ü eski sürümde 28 bulgu verdi); haftalık hoyrat testi. Yeniden denetimde suçlama kuralının tarafsız süreç sorularını ("Why do you keep returned products in the cabinet?") suçladığı görüldü: kural artık üç hükümlü (yönlendirici, belirsiz, tarafsız) ve 65 tarafsız, 50 suçlayan çiftlik `tests/soru-kumesi.json` ile ölçülür; yanlış alarm sıfır olmalı, belirsiz soru ne övülür ne suçlanır. Ders: düz ekran testi "bölüm var mı" diye bakıyordu; boş grafiği ancak öğe sayısına bakan denetim görür. |
| 2026-12-14 | 0.1.3 · Ö-026 kararı (kullanıcı 2. seçeneği seçti): Ekip yönetimi senaryolarının raporuna **puana girmeyen** "Çalışana yaklaşım" bölümü. Üç davranış (gerekçe verme, soru sormaya davet, seçenek sunma) soru metninden kurallarla bulunur (`src/cekirdek/yaklasim.js`), dayandığı soru kullanıcının kendi metniyle gösterilir, hiç yoksa örnek soru önerilir. Neden altıncı boyut değil: davranış yalnız insan yönetimi konuşmasında anlamlı; rubriğe girseydi bütün senaryoların ağırlıkları, değerlendirme sürümü (GH-035, `degerlendirme/surum.json`) ve uzman setiyle karşılaştırma değişirdi. Neden modele sorulmadı: istem değişse sürüm kapısı açılır ve uzman karşılaştırması yeniden gerekir; kural tabanlı not ek API çağrısı da yapmaz. Bedeli: kalıp eşleştirmesi kaba; "çünkü" geçen ama gerekçe olmayan cümleyi de sayabilir, bu yüzden raporda "yaklaşık bir hatırlatma" diye yazıyor. Kullanıcılar notu kullanırsa ileride modelle etiketleme ve 6. boyut düşünülebilir. Test: `tests/cekirdek.test.js` (TR/EN kalıplar, ekip dışı senaryoda not yok, toplam ve sürüm değişmiyor), `tests/tarayici/duman_test.py` (bölüm Chrome'da görünür, soru metnini gösterir). |
| 2026-12-14 | Makale önerilerinden üç yeni Ekip yönetimi senaryosu (Ö-010, Ö-019, Ö-026): "İyi anlaştığın çalışan ayrılmayı düşünüyor" (iş yükü / dönen vardiya / gelişim yolu; Zehir ve ark. 2026), "Sistem bu çalışan için düşük performans uyarısı veriyor" (görev / ekipman / görünmeyen eğitim işi; Ashraf ve ark. 2026, algoritmik denetim yerine destek), "Yeni sistem gelirken deneyimli çalışan kaygılı" (iş güvencesi / öğrenme biçimi / kontrol kaybı; Sun ve ark. 2026, özerklik desteği). Son senaryoda gizli bilgiler seçenek soran ve soru sormaya davet eden sorularla açılır. Toplam 166 senaryo, 498 oturum. Rubriğe "gerekçe verme, soru sormaya davet, seçenek sunma" boyutu eklenmedi: puanlama sürümünü ve uzman setiyle karşılaştırmayı değiştirir, karar bekliyor. |
| 2026-12-05 | Kapasite: biten oturum açık oturum sınırına sayılmıyor ve 5 dk sonra siliniyor (önceden 45 dk yer tutuyordu; yük testinde 150 kullanıcıda bile sınır doluyordu). Sınır `AZAMI_ACIK_OTURUM` ile ayarlanabilir (varsayılan 500, en çok 2000). Yük testi anahtarı (`YUK_TESTI_ANAHTARI`, yalnız sahte modelle) ve tarayıcı senaryosu (`tests/yuk/senaryo.py`). Ölçüm: 1000 sanal kullanıcı, bellek 364 → 225 MB, hata %27,5 → %10 (kalan: sınırın kendisi, iş kuralı). Ders: "oturum bitti" ile "oturum silindi" ayrı şeylerdir; sayılan şey bellekte durandır, sınır ise iş yapanı saymalı. |
| 2026-11-25 | Arama motoru: ana sayfaya ve gizlilik sayfasına `canonical` (ana sayfaya `og:url`) eklendi. Adres HTML'ye sabit yazılmadı; dosyada `__APP_URL__` yer tutucusu var, sunucu açılışta onu `APP_URL` ile değiştiriyor. Böylece bir şirket kendi sunucusuna kurduğunda canonical kendi adresini gösteriyor, Google'a yanlışlıkla diyalog.ysfdurak.com denmiyor. Test: `sunucu.test.js` canonical'ın test sunucusunun adresiyle yazıldığını ve yer tutucunun kalmadığını kontrol ediyor. Ders: canonical her zaman yönlenmeyen son adres olmalı (Aday ve İngilizce Atölyesi'nde `.html` uzantılı canonical bu yüzden sorun çıkardı). |
| 2026-11-25 | Geri bildirim düğmesi telefonda kartları kapatıyordu. Düğme ortak ölçüm servisinden geliyor (ysfdurak.com → sunucu/olcum/public/olcum.js); orada dar ekranda 48 px simgeye indirildi ve aşağı kaydırırken gizlenip yukarı kaydırınca/durunca geri geliyor (bütün projeler faydalanır). Diyalog'da ayrıca dar ekranda sayfa altına 72 px boşluk eklendi. |
| 2026-11-25 | Önbellek: sunucu açılışta her arayüz dosyasının içeriğinden 10 haneli parmak izi (SHA-256) hesaplıyor ve HTML'deki bağlantıları `/app.js?v=<iz>` yapıyor. İzli istek 1 yıl `immutable`, izsiz/eski istek 5 dakika, HTML `no-cache`. Böylece yayından sonra Ctrl+F5 gerekmiyor (sorun 25 Kasım'da bilgisayarda eski filtrelerin görünmesiyle fark edildi). Not: Cloudflare kenar önbelleği de izli adresi ayrı anahtar saydığı için ayrıca temizleme gerekmez. |
| 2026-11-25 | Filtre düzeni: sektör satırı hep açık ve Depo ve lojistik başta; alan ve oynama durumu satırları "Diğer filtreler" kutusunda (mobilde kapalı, geniş ekranda açık başlar; seçim sayısı başlıkta görünür). Açıklama metni varyant sayısından üretiliyor ("Her senaryonun üç farklı kök nedeni var"). Ders: `el()` yardımcısı `on` ile başlayan özellikleri olay sayıyor, `open` gibi özellikler ayrıca atanmalı. |
| 2026-11-24 | Günün senaryosu artık sektörleri gün gün sırayla döndürüyor (depo, bankacılık, e-ticaret, pazarlama, perakende); sektör içinde senaryolar sırayla ilerliyor. Sayıca baskın depo içeriği günün senaryosunu tekeline almıyor. Not: depo artık beş günde bir geliyor; ileride ağırlık verilebilir (ör. her iki günden biri depo). |
| 2026-11-24 | Yeni sektörler: Bankacılık (10) ve Perakende mağaza (10): toplam 163 senaryo, 489 oturum, 5 sektör. Uyarı: sektör içerikleri genel bilgiye dayanıyor, alandan biriyle okunması önerilir. |
| 2026-11-24 | Yeni sektörler: E-ticaret (11) ve Pazarlama (10); kartlarda sektör etiketi, ana sayfada sektör filtresi: 143 senaryo, 429 oturum. |
| 2026-11-24 | Oynama durumu filtresi ve isteğe bağlı `sektor` alanı (yazılmamışsa "Depo ve lojistik"); sektör çipleri ikinci sektör gelince görünür. |
| 2026-11-24 | İK ve işe alım (+7) ve Kalite ve iyileştirme (+8): 122 senaryo, 366 oturum; bir yıllık içerik hedefi tamamlandı. Tekrarlanan bir karakter adı düzeltildi. |
| 2026-11-24 | Veri ve raporlama (+7) ve Tedarik ve satın alma (+8): 107 senaryo, 321 oturum. |
| 2026-11-24 | İş geliştirme (+7) ve Proje yönetimi (+10): 92 senaryo, 276 oturum. Duman testi cevabı mesaj sayısıyla kontrol ediyor (kısa cevaplı günün senaryosunda yanlış alarm veriyordu). |
| 2026-11-24 | Operasyon (+8) ve Ekip yönetimi (+7): 75 senaryo, 225 oturum. |
| 2026-11-24 | Yeni alanlar: İK ve işe alım (8), Kalite ve iyileştirme (7): 60 senaryo, 180 oturum. |
| 2026-11-24 | Hedef bir yıllık içerik olarak büyütüldü. Yeni alanlar: Veri ve raporlama (8), Tedarik ve satın alma (7): 45 senaryo, 135 oturum. Senaryo üretici kütüphanesi karakter adlarının tekrarını da engelliyor; testler senaryo sayısını dosyalardan okuyor. |
| 2026-11-24 | Son 15 senaryo (fazla mesai bütçesi, depo birleştirme, pilot yaygınlaştırma, mal kabul, denetim bulguları, rampa bekleme, ramak kala, eğitim, personel desteği, usta, vardiya gerginliği, elle rapor, kullanılmayan sistem, proje bütçesi, yeşil rapor) ve ana sayfada alan filtresi: 30 senaryo, 90 oturum. Senaryolar denetimli bir üretici betikle yazıldı (her ideal sorunun sahte modelde doğru bilgiyi açtığı yazarken kontrol edildi). |
| 2026-11-24 | Gerçek sorunlardan beş senaryo (yatırım önerisi, BT talepleri, tekrar eden destek çağrıları, her kararın yöneticiye gelmesi, kalıcı olmayan iyileştirme): 15 senaryo, 45 oturum. |
| 2026-11-24 | Eski beş senaryoya ikişer kök neden eklendi: 10 senaryo, 30 oturum. Hedef 30 senaryo, 90 oturum olarak belirlendi. Eski biçim testi geçici dosyaya taşındı. |
| 2026-11-24 | Dört yeni senaryo, her biri üç kök nedenli (sayım farkları, yeni hizmet paketi, terfi reddi, proje gecikmesi); yeni alan: Proje yönetimi. 10 senaryo, 20 oturum. Bu proje dokümanı oluşturuldu. |
| 2026-11-20 | Ortak ölçüm ve geri bildirim (yalnız resmî adreste); geniş ekranda iki sütun kart; CI sürüm güncellemeleri |
| 2026-11-19 | Konteyner sertleştirme; sahte IP başlığına karşı güvenilen vekil kuralı; gizlilik sayfası; puanın dayanağı ve uzman karşılaştırma aracı; tarayıcı duman testi; mülakat kartı |
| 2026-11-18 | "Bu soruyu yeniden dene"; testler her PR'da otomatik |
| 2026-11-17 | Varyant sistemi; üç yeni senaryo; PolyForm Shield lisansı; canlı yayın |
| 2026-11-16 | Kredi biterse kapanma ve ntfy bildirimi; tek komutla sunucu kurulumu |
| 2026-11-15 | V1: soru modu, 3 senaryo, web + MCP |
| 9 Aralık 2026 | İngilizce sürüm anahtar tabanlı çeviriye geçti (`__()` + katalog, sunucuda istek dili); İngilizce tarayıcı testi CI'a girdi; bkz. 8c |
