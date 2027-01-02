// Diyalog Atölyesi arayüzü (derleme adımı yok, tek dosya).
// Üç ekran: ana sayfa → oturum (soru + tahmin) → rapor. Kural içermez; her şey /api üzerinden çekirdekten gelir.
// Güvenlik: kullanıcıdan ve modelden gelen her metin textContent ile yazılır, innerHTML kullanılmaz.

import { soruBicimi } from './soru-bicimi.js';

const kok = document.getElementById('uygulama');
// index.html'deki ilk ekran burada çevrilip görünür olur: İngilizce kipte Türkçesi bir an boyanıp sonra değişmesin (yoksa
// LCP, /api/durum gelince çizilen İngilizce başlığa kalır). anaSayfa() aynı metni çizer.
const ilkEkran = kok.querySelector('.ilk-ekran');
if (ilkEkran) {
  // i18nStatik() değil: o sayfa başlığını da çevirir, DOMContentLoaded'da ikinci kez çevrilince başlık eksik çeviri sayılır.
  ilkEkran.querySelectorAll('[data-i18n]').forEach((e) => { e.textContent = __(e.textContent.trim()); e.removeAttribute('data-i18n'); });
  ilkEkran.classList.add('hazir');
}
const SVG = 'http://www.w3.org/2000/svg';
const DEPO = 'diyalog.v1';
// Arayüz dili (ceviri.js belirler: ?lang=en ya da kayıtlı seçim). Arayüz metinleri kaynakta Türkçe durur ve
// ceviri-en.js sözlüğüyle çevrilir. Sunucudan gelen içerik (senaryo, karakter, rapor) zaten seçilen dilde
// geldiği için translate="no" ile işaretlenir (bkz. icerik()).
const DIL = window.DIL === 'en' ? 'en' : 'tr';

/** Küçük DOM yardımcısı: el('p', { class: 'x' }, 'metin', altEleman) */
function el(etiket, ozellikler = {}, ...cocuklar) {
  const e = etiket === 'svg' || ozellikler.svg ? document.createElementNS(SVG, etiket) : document.createElement(etiket);
  for (const [k, v] of Object.entries(ozellikler)) {
    if (k === 'svg' || v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  // Sunucu iletisi (yazma isteği Türkçe çalışır) İngilizcede __d() ile katalogdan çevrilir; icerik() translate="no"
  const cevir = ozellikler.translate === 'no' ? (x) => x : (x) => (typeof x === 'string' ? window.__d(x) : x);
  // Derinlik sınırsız: grafik iç içe diziyle kurulur; tek kat açılınca iç diziler metne çevriliyor, grafik boş kalıyordu.
  for (const c of cocuklar.flat(Infinity)) if (c != null && c !== false) e.append(cevir(c));
  return e;
}

/** Sunucudan ya da kullanıcıdan gelen içerik: çevirmen dokunmaz. */
const icerik = (etiket, ozellikler, ...cocuklar) => el(etiket, { ...ozellikler, translate: 'no' }, ...cocuklar);

const durum = { sunucu: null, oturum: null, rapor: null, ornek: null };

/** Açık oturumdan çıkış onayı: dil düğmesi, "← Senaryolar", marka bağlantısı ve tarayıcının Geri tuşu aynı soruyu sorar.
 *  Hak ilk soruda düşer; soru sorulmadıysa yalnız gönderilmemiş yazı varsa sorulur. */
const gonderilmemisYazi = () => !!durum.oturum && [...kok.querySelectorAll('#soru, #tahmin')].some((a) => a.value.trim());
const cikabilir = () => {
  if (durum.oturum?.hakDustu) return confirm(__('Oturumdan çıkarsan bu oturum hakkın geri gelmez. Çıkılsın mı?'));
  return !gonderilmemisYazi() || confirm(__('Yazdığın soruyu göndermedin; çıkarsan silinir. Çıkılsın mı?'));
};
// --- Yarım kalan konuşma ----------------------------------------------------------
// Telefonda başka uygulamaya geçince tarayıcı sekmeyi yeniden yükleyebilir; konuşma sunucuda 45 dakika durur (DIY-04).
// Sekmede yalnız oturum kimliği tutulur, konuşma metni sunucudan geri alınır. sessionStorage sekmeyle birlikte silinir.
const YARIM = 'diyalog.oturum';
function yarimYaz(id) {
  try { if (id) sessionStorage.setItem(YARIM, id); else sessionStorage.removeItem(YARIM); } catch { /* depo kapalıysa devam düğmesi çıkmaz */ }
}
/** Kullanıcı konuşmayı bırakınca ya da konuşma bitince. */
function oturumuBirak() {
  durum.oturum = null;
  yarimYaz(null);
}
/** Sekmedeki yarım konuşma; yoksa ya da sunucuda silindiyse null. */
async function yarimBul() {
  let id = null;
  try { id = sessionStorage.getItem(YARIM); } catch { /* depo kapalı */ }
  if (!id) return null;
  try {
    const y = await istek('/api/oturum/devam', { oturumId: id });
    if (y.hakDustu) return { id, ...y };
    yarimYaz(null); // soru sorulmamış: kaybedilen bir şey yok
  } catch (err) {
    if (err.kod === 'oturum-yok') yarimYaz(null);
  }
  return null;
}
function yarimaDon(y) {
  if (y.rapor) {
    gecmiseEkle(y.rapor, y.id);
    yarimYaz(null);
    durum.rapor = y.rapor;
    history.pushState(null, '', '#rapor');
    return raporEkrani(y.rapor);
  }
  durum.oturum = { id: y.id, senaryo: y.senaryo, kalan: y.kalanSoru, mesajlar: y.mesajlar, asama: 'soru', hakDustu: true };
  history.pushState(null, '', '#oturum');
  oturumEkrani();
}
const yarimKutusu = (y) => el('section', { class: 'kutu bilgi', id: 'yarim-konusma', 'aria-label': __('Yarım kalan konuşma') },
  el('p', {}, el('strong', {}, y.rapor ? __('Raporun hazır.') : __('Yarım kalan bir konuşman var.')), ' ', icerik('span', {}, y.senaryo.baslik)),
  el('div', { class: 'dugmeler' },
    el('button', { class: 'dugme ana', type: 'button', onclick: () => yarimaDon(y) }, y.rapor ? __('Raporu aç') : __('Yarım kalan konuşmana dön')),
    !y.rapor && el('button', { class: 'dugme', type: 'button', onclick: (e) => { oturumuBirak(); e.currentTarget.closest('section').remove(); } }, __('Bırak'))));

/** Bir ondalıklı sayı: Türkçede virgül, İngilizcede nokta */
const ondalik = (n) => (DIL === 'en' ? n.toFixed(1) : n.toFixed(1).replace('.', ','));
const GIZLILIK = DIL === 'en' ? '/gizlilik.html#en' : '/gizlilik.html';
for (const a of document.querySelectorAll('a[href="/gizlilik.html"]')) a.setAttribute('href', GIZLILIK);

// Dil düğmesi: Türkçedeyken İngilizceye, İngilizcedeyken Türkçeye geçer. Yarım oturum varsa önce sorar.
const dilDugmesi = document.getElementById('dil');
if (dilDugmesi) {
  dilDugmesi.textContent = DIL === 'en' ? 'Türkçe' : 'English';
  dilDugmesi.lang = DIL === 'en' ? 'tr' : 'en';
  dilDugmesi.addEventListener('click', () => {
    if (!cikabilir()) return;
    oturumuBirak();
    window.dilDegistir?.(DIL === 'en' ? 'tr' : 'en');
  });
}

// --- Tarayıcıdaki gelişim kaydı -------------------------------------------------
// localStorage bazı bağlamlarda (gizli sekme, kısıtlı tarayıcı) hata verebilir; o durumda gelişim yalnızca bu oturumda tutulur.
let bellek = { gecmis: [] };
function gecmisiOku() {
  // Son yazma başarısızsa depodaki kopya eskidir; bellekteki (kaydedilemeyen skoru da içeren) geçmiş ezilmesin.
  if (durum.kayitHatasi) return bellek.gecmis;
  try {
    const v = JSON.parse(localStorage.getItem(DEPO) || 'null');
    // Bozuk satır (elle değişmiş, yarım yazılmış kayıt) açılışı durdurmasın: okunurken elenir.
    const saglam = (g) => g && typeof g === 'object' && typeof g.senaryoId === 'string' && Number.isFinite(g.toplam);
    if (v && Array.isArray(v.gecmis)) bellek = { ...v, gecmis: v.gecmis.filter(saglam) };
  } catch { /* yok say */ }
  return bellek.gecmis;
}
// Varyantı olmayan eski kayıtlar ilk varyanta (v1) aittir.
const kayitVaryanti = (g) => g.varyant || 'v1';
/** Bu tarayıcıda bir senaryonun oynanmış varyantları */
const oynananVaryantlar = (senaryoId) => [...new Set(gecmisiOku().filter((g) => g.senaryoId === senaryoId).map(kayitVaryanti))];

/** `oturumId`: aynı konuşma iki sekmede açıkken (çoğaltılan sekme) rapor gelişime bir kez yazılır. */
function gecmiseEkle(rapor, oturumId) {
  const gecmis = gecmisiOku();
  if (oturumId && gecmis.some((g) => g.o === oturumId)) return;
  const varyant = rapor.senaryo.varyant || 'v1';
  gecmis.push({
    t: Date.now(), o: oturumId, senaryoId: rapor.senaryo.id, varyant, toplam: rapor.toplam,
    boyutlar: Object.fromEntries(rapor.boyutlar.map((b) => [b.anahtar, b.puan])),
    // Gelişim grafiği her varyantın yalnızca ilk denemesini sayar: aynı kök nedeni ikinci kez bulmak beceri değil, hatırlamadır.
    ilk: !gecmis.some((g) => g.senaryoId === rapor.senaryo.id && kayitVaryanti(g) === varyant),
  });
  // İlk denemelerin hepsi kalır (en çok kök neden sayısı kadar): son 200 kayıt tutulurken eskiler siliniyor, oynanmış
  // senaryo "hiç oynanmadı" oluyor, yeniden oynanınca da ilk deneme sayılıyordu. Yalnız tekrarların eskisi düşer.
  const tekrarlar = gecmis.filter((g) => !g.ilk), dusen = new Set(tekrarlar.slice(0, Math.max(0, tekrarlar.length - 200)));
  bellek.gecmis = gecmis.filter((g) => !dusen.has(g));
  try {
    localStorage.setItem(DEPO, JSON.stringify(bellek));
    durum.kayitHatasi = false;
  } catch { durum.kayitHatasi = true; /* rapor ekranı söyler (24 Aralık 2026): skor uyarısız kayboluyordu */ }
}

// --- İndirme (DIY-05): gelişim ve rapor yalnız bu tarayıcıda durur; site verisi silinince gider. ---
function indir(ad, metin, tur) {
  const adres = URL.createObjectURL(new Blob([metin], { type: tur }));
  const a = el('a', { href: adres, download: ad });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(adres), 10_000);
}
const gunAdi = (t = Date.now()) => new Date(t).toLocaleDateString('en-CA'); // YYYY-AA-GG
/** Gelişim tablosu. Türkçe Excel noktalı virgül bekler; baştaki BOM Türkçe harfleri korur. */
function gelisimCsv(gecmis, senaryolar) {
  const ayrac = DIL === 'en' ? ',' : ';';
  // = + - @ ile başlayan metin Excel'de formül olarak çalışmasın: önüne kesme işareti (gelişim kaydı tarayıcı deposundan gelir)
  const hucre = (v) => { const h = String(v ?? ''), s = typeof v === 'string' && /^[=+\-@\t\r]/.test(h) ? "'" + h : h; return /[",;\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s; };
  const satirlar = [[__('Tarih'), __('Senaryo'), __('Alan'), __('Skor'), ...Object.values(BOYUT_ADLARI), __('İlk deneme')]];
  for (const g of gecmis) {
    const sn = senaryolar.find((s) => s.id === g.senaryoId);
    satirlar.push([Number.isFinite(g.t) ? gunAdi(g.t) : '', sn?.baslik || g.senaryoId, window.__d(sn?.alan || ''), g.toplam,
      ...Object.keys(BOYUT_ADLARI).map((k) => g.boyutlar?.[k] ?? ''), g.ilk ? __('Evet') : __('Hayır')]);
  }
  return '\ufeff' + satirlar.map((s) => s.map(hucre).join(ayrac)).join('\r\n') + '\r\n';
}
/** Raporun düz metin hâli: ekrandaki sırayla. */
function raporMetni(r) {
  const s = [];
  const bolum = (ad, ...satirlar) => s.push('', ad.toLocaleUpperCase(DIL), ...satirlar);
  s.push(r.senaryo.baslik, `${gunAdi()} · ${__('Skor')}: ${r.toplam} / 100`);
  if (r.ozet) s.push('', r.ozet);
  bolum(__('Beş boyutta puanın'), ...r.boyutlar.map((b) => `- ${window.__d(b.ad)}: ${b.puan} / 5${b.yorum ? ' · ' + window.__d(b.yorum) : ''}`));
  bolum(__('Kök neden'), `${__('Senin tahminin')}: ${r.tahmin || __('Tahmin yazmadın.')}`, `${__('Senaryonun kök nedeni')}: ${r.kokNeden}`);
  if (r.acilanlar.length) bolum(__('Ortaya çıkardığın bilgiler'), ...r.acilanlar.map((b) => '- ' + b.bilgi));
  if (r.kacirilanlar.length) bolum(__('Kaçırdıkların'), ...r.kacirilanlar.map((b) => '- ' + b.bilgi));
  bolum(__('Soru soru'), ...r.sorular.flatMap((q) => [`${q.no}. ${q.soru}`, `   ${r.senaryo.karakterAdi}: ${q.cevap}`,
    ...(q.not ? ['   ' + q.not] : []), ...(q.dahaIyi ? [`   ${__('Şöyle sorabilirdin:')} ${q.dahaIyi}`] : [])]));
  bolum(__('İşe yarayan soru kalıpları'), ...r.idealSorular.map((q) => '- ' + q));
  return s.join('\r\n') + '\r\n';
}

// --- Sunucu ------------------------------------------------------------------------
// Ölçüm (yalnız resmî demoda, olcum.js ile aynı koşul): işlemin adı gider; senaryo, soru ve cevap metni gitmez.
// Aynı işlem oturumda bir kez sayılır: soru "kaç kişi bir konuşmayı bitirdi", "kaç soru sordu" değil.
const OLCUM_ACIK = location.hostname === 'diyalog.ysfdurak.com';
const olcGiden = new Set();
function olc(ad) {
  if (!OLCUM_ACIK || olcGiden.has(ad)) return;
  olcGiden.add(ad);
  (window.olcumKuyruk ||= []).push(['olay', ad]);
}

async function istek(yol, govde) {
  let yanit;
  try {
    yanit = await fetch(yol, govde ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(govde) } : undefined);
  } catch {
    throw new Error(__('Sunucuya ulaşılamadı. Bağlantını kontrol edip tekrar dene.'));
  }
  const veri = await yanit.json().catch(() => null);
  // 200 ile gelen ama JSON olmayan yanıt uygulamadan değil, aradaki ağdandır (kurum giriş sayfası, vekil sunucu).
  if (yanit.ok && (!veri || typeof veri !== 'object')) throw new Error(__('Sunucuya ulaşılamadı. Bağlantını kontrol edip tekrar dene.'));
  if (!yanit.ok) throw Object.assign(new Error(veri?.hata || __('İstek işlenemedi.')), { kod: veri?.kod, durum: yanit.status });
  return veri;
}

function goster(...icerik) {
  kok.replaceChildren(...icerik.flat().filter(Boolean));
  window.scrollTo(0, 0);
  kok.querySelector('h1')?.focus?.();
}

const zorlukGoster = (z) => el('span', { class: 'zorluk', role: 'img', 'aria-label': `${__('Zorluk')} ${z} / 3` }, __('Zorluk'), [1, 2, 3].map((i) => el('i', { class: i <= z ? 'dolu' : '' })));
const hataKutusu = (mesaj) => el('p', { class: 'kutu hata', role: 'alert' }, mesaj);

// --- Ana sayfa ---------------------------------------------------------------------
// --- Filtreler: sektör, alan ve oynama durumu. Seçimler bu ekranda tutulur; birlikte uygulanır. ---
const DURUMLAR = [['', __('Hepsi')], ['yeni', __('Hiç oynamadıklarım')], ['devam', __('Yeni kök nedeni kalanlar')], ['bitti', __('Bitirdiklerim')]];

function kokNedenMetni(senaryolar) {
  const sayilar = new Set(senaryolar.map((x) => x.varyantlar.length));
  const bas = sayilar.size === 1
    ? __('Her senaryonun {0} farklı kök nedeni var.', [['', 'bir', 'iki', __('üç'), __('dört'), __('beş')][[...sayilar][0]] || [...sayilar][0]])
    : __('Senaryoların çoğunun birden fazla kök nedeni var.');
  return __('{0} Tekrar oynadığında oynamadığın bir kök neden gelir; önceki raporu hatırlamak değil, doğru soruyu sormak işe yarar.', [bas]);
}

const VARSAYILAN_SEKTOR = __('Depo ve lojistik');

// Senaryolar 12'şer gösterilir: 163 kartın hepsi birden açılınca telefonda sayfa 63.000 px oluyordu (Aralık 2026 taraması).
// Süzgeç kartı data-suz ile dışlar; sayfalama yalnız süzgeçten geçenler arasında yapılır.
const SAYFA = 12;
let gosterilecek = SAYFA;
function sayfala() {
  const tumu = [...document.querySelectorAll('.senaryo-kartlari .kart')];
  const kartlar = tumu.filter((k) => k.dataset.suz !== '1');
  for (const k of tumu) k.hidden = k.dataset.suz === '1';
  kartlar.forEach((k, i) => { k.hidden = i >= gosterilecek; });
  const d = document.getElementById('daha-fazla');
  if (d) {
    const kalan = kartlar.length - gosterilecek;
    d.hidden = kalan <= 0;
    d.textContent = __('{0} senaryo daha göster (kalan {1})', [Math.min(kalan, SAYFA), kalan]);
  }
}

function filtreler(senaryolar, durumu) {
  const secim = { sektor: '', alan: '', durum: '' };
  const satirlar = []; // her biri { anahtar, dugum }
  const cipler = []; // her biri { anahtar, deger, metin(n), d }
  const uyar = (sn, haric) => ['sektor', 'alan', 'durum'].every((k) => k === haric || !secim[k] || (k === 'durum' ? durumu(sn) : sn[k]) === secim[k]);
  // Düğmedeki sayı, öteki satırlardaki seçimle birlikte basınca kaç senaryo çıkacağıdır ("İK (19)" yazıp 1 kart vermesin).
  const sayilariYaz = () => {
    for (const { anahtar, deger, metin, d } of cipler) {
      const n = senaryolar.filter((sn) => uyar(sn, anahtar) && (!deger || (anahtar === 'durum' ? durumu(sn) : sn[anahtar]) === deger)).length;
      d.textContent = window.__d(metin(n));
    }
  };
  const uygula = () => {
    const gorunen = senaryolar.filter((sn) => uyar(sn)).length;
    for (const k of document.querySelectorAll('.senaryo-kartlari .kart')) {
      k.dataset.suz = (secim.sektor && k.dataset.sektor !== secim.sektor)
        || (secim.alan && k.dataset.alan !== secim.alan)
        || (secim.durum && k.dataset.durum !== secim.durum) ? '1' : '';
    }
    sayilariYaz();
    gosterilecek = SAYFA;
    sayfala();
    const bos = document.getElementById('filtre-bos');
    if (bos) bos.hidden = gorunen > 0;
  };
  const satir = (anahtar, etiket, secenekler) => {
    const dugmeler = secenekler.map(([deger, metin]) => {
      const d = el('button', { type: 'button', class: 'cip', 'aria-pressed': String(deger === '') });
      cipler.push({ anahtar, deger, metin, d });
      d.onclick = () => {
        secim[anahtar] = deger;
        for (const x of dugmeler) x.setAttribute('aria-pressed', String(x === d));
        uygula();
        ozetiGuncelle();
      };
      return d;
    });
    satirlar.push({ anahtar, dugum: el('div', { class: 'cipler', role: 'group', 'aria-label': etiket }, ...dugmeler) });
  };
  const say = (alan) => {
    const n = {};
    for (const s of senaryolar) n[s[alan]] = (n[s[alan]] || 0) + 1;
    // Depo ve lojistik ana içerik olduğu için sektörler arasında başa gelir; gerisi alfabetik.
    const once = (k) => (alan === 'sektor' && k === VARSAYILAN_SEKTOR ? 0 : 1);
    return Object.keys(n).sort((a, b) => once(a) - once(b) || a.localeCompare(b, 'tr')).map((k) => [k, (adet) => `${k} (${adet})`]);
  };
  const sektorler = say('sektor');
  if (sektorler.length > 1) satir('sektor', __('Sektöre göre süz'), [['', (n) => __('Bütün sektörler ({0})', [n])], ...sektorler]);
  const alanlar = say('alan');
  if (alanlar.length > 1) satir('alan', __('Alana göre süz'), [['', (n) => __('Bütün alanlar ({0})', [n])], ...alanlar]);
  // Durum satırı yalnızca bu tarayıcıda en az bir oturum oynandıysa görünür; oynanmadıysa hepsi zaten "yeni".
  const durumSayisi = {};
  for (const s of senaryolar) durumSayisi[durumu(s)] = (durumSayisi[durumu(s)] || 0) + 1;
  if (durumSayisi.devam || durumSayisi.bitti) {
    satir('durum', __('Oynama durumuna göre süz'), DURUMLAR.map(([d, m]) => [d, (n) => (d ? `${m} (${n})` : m)]));
  }
  if (!satirlar.length) return null;
  sayilariYaz();
  // Sektör satırı hep açık; alan ve durum satırları katlanır kutuda (mobilde ekranı kaplamasın).
  const ust = satirlar.filter((x) => x.anahtar === 'sektor').map((x) => x.dugum);
  const alt = satirlar.filter((x) => x.anahtar !== 'sektor').map((x) => x.dugum);
  const ozet = el('summary', {}, __('Diğer filtreler'));
  function ozetiGuncelle() {
    const n = ['alan', 'durum'].filter((k) => secim[k]).length;
    ozet.textContent = n ? __('Diğer filtreler ({0} seçili)', [n]) : __('Diğer filtreler');
  }
  const kutu = alt.length ? el('details', { class: 'filtre-kutusu' }, ozet, el('div', { class: 'filtreler' }, ...alt)) : null;
  // "open" el() içinde olay adı sanılır (on… ile başlıyor); bu yüzden ayrıca atanıyor. Geniş ekranda açık başlar.
  if (kutu) kutu.open = window.matchMedia('(min-width: 760px)').matches;
  return el('div', { class: 'filtreler' }, ...ust, kutu,
    el('p', { id: 'filtre-bos', class: 'kucuk soluk', hidden: true }, __('Bu seçimlere uyan senaryo yok.')));
}

/** Kart sırası: önce günün senaryosu, sonra her öteki sektörden bir kart, ardından kalanlar (DIY-07). Senaryoların dörtte üçü
 *  depo olduğu için ilk 12 kartın hepsi depodan geliyor, başka işte çalışan kişi uygulamayı kendine ait sanmıyordu.
 *  Sektörü temsil eden kart hiç oynanmamışların en kolayıdır; hepsi oynandıysa en kolayı. */
function vitrinSirasi(senaryolar, gunun, durumu) {
  const kalan = senaryolar.filter((x) => x.id !== gunun.id);
  const puan = (x) => (durumu(x) === 'yeni' ? 0 : 10) + x.zorluk;
  const one = [];
  for (const sektor of new Set(kalan.map((x) => x.sektor))) {
    if (sektor && sektor !== gunun.sektor) one.push(kalan.filter((x) => x.sektor === sektor).reduce((a, b) => (puan(b) < puan(a) ? b : a)));
  }
  return [gunun, ...one, ...kalan.filter((x) => !one.includes(x))];
}

async function anaSayfa() {
  durum.oturum = null;
  if (location.hash) history.replaceState(null, '', location.pathname);
  try {
    const adres = DIL === 'en' ? '/api/durum?dil=en' : '/api/durum';
    durum.sunucu = await istek(adres);
    // İlk istekte çerez henüz yoktu: hak, aynı bağlantıdaki çerezsizlerin ortak sayacından okundu. Çerez şimdi geldi, bir kez daha sor.
    if (!durum.cerezSoruldu && !durum.sunucu.kalanOturum) durum.sunucu = await istek(adres);
    durum.cerezSoruldu = true;
  } catch (err) {
    return goster(el('h1', { tabindex: '-1' }, __('Diyalog Atölyesi')), hataKutusu(err.message), el('p', { class: 'uyari' }, el('button', { class: 'dugme', onclick: anaSayfa }, __('Tekrar dene'))));
  }
  const s = durum.sunucu;
  const yarim = await yarimBul();
  // Altbilgi de kipe uyar: üstte "yapay zekâ kapalı" yazarken altta "yapay zekâ ile üretilir" demesin.
  if (!s.yapayZeka) document.getElementById('alt-not').textContent = __('Konuşmaların sunucuda saklanmaz; yalnızca anonim özet (senaryo, soru sayısı, skor) tutulur. Gelişimin bu tarayıcıda durur. Deneme modunda karakterler ve değerlendirme basit kurallarla çalışır; yapay zekâ kullanılmaz.');
  const gecmis = gecmisiOku();
  const gunun = s.senaryolar.find((x) => x.id === s.gununSenaryosu) || s.senaryolar[0];
  const oynanabilir = s.kalanOturum > 0 && s.siteAcik && !s.kapaliMesaji;
  const hakMetni = s.kapaliMesaji
    ? ''
    : !s.siteAcik
    ? __('Bugün için site genelindeki oturum hakkı doldu. Yarın tekrar açılır; bu arada örnek oturumu inceleyebilirsin.')
    : s.agMesaji
    ? s.agMesaji
    : s.kalanOturum > 0
      ? __('Bugün {0} oturum hakkından {1} tanesi duruyor.', [s.gunlukHak, s.kalanOturum])
      : __('Bugünkü {0} oturum hakkını kullandın. Yarın devam edebilirsin.', [s.gunlukHak]);

  // yeni: hiç oynanmadı · devam: oynanmamış kök nedeni var · bitti: bütün kök nedenler oynandı
  const oynamaDurumu = (sn) => {
    const o = oynananVaryantlar(sn.id).filter((v) => sn.varyantlar.includes(v)).length;
    return o === 0 ? 'yeni' : o < sn.varyantlar.length ? 'devam' : 'bitti';
  };
  const kart = (sn) => {
    const enIyi = Math.max(0, ...gecmis.filter((g) => g.senaryoId === sn.id).map((g) => g.toplam));
    const n = sn.varyantlar.length;
    const oynanan = oynananVaryantlar(sn.id).filter((v) => sn.varyantlar.includes(v)).length;
    return el('article', { class: 'kart' + (sn.id === gunun.id ? ' gunun' : ''), 'data-alan': sn.alan, 'data-sektor': sn.sektor, 'data-durum': oynamaDurumu(sn) },
      el('div', { class: 'kart-ust' },
        sn.id === gunun.id && el('span', { class: 'etiket vurgu' }, __('Günün senaryosu')),
        sn.sektor && sn.sektor !== 'Depo ve lojistik' && el('span', { class: 'etiket sektor' }, sn.sektor),
        el('span', { class: 'etiket' }, sn.alan),
        zorlukGoster(sn.zorluk)),
      icerik('h3', {}, sn.baslik),
      icerik('p', {}, sn.acilis),
      el('div', { class: 'kart-alt' },
        el('span', { class: 'kucuk soluk' }, icerik('span', {}, `${sn.karakter.ad} · ${sn.karakter.rol}`),
          n > 1 && [' · ', el('span', {}, __('{0} farklı kök neden{1}', [n, oynanan ? __(', {0} tanesini oynadın', [oynanan]) : '']))],
          enIyi ? [' · ', el('span', {}, __('En iyi skorun {0}', [enIyi]))] : null),
        el('button', { class: 'dugme' + (sn.id === gunun.id ? ' ana' : ''), disabled: !oynanabilir, onclick: (e) => oturumBaslat(sn.id, e.currentTarget) }, __('Başla'))));
  };

  goster(
    el('section', { class: 'kahraman' },
      el('p', { class: 'ustbaslik' }, __('Doğru soru sorma pratiği')),
      el('h1', { tabindex: '-1' }, __('Cevabı değil, soruyu çalış.')),
      el('p', { class: 'giris' }, __('Bir senaryo seç. Karşındaki kişi bildiğini ancak doğru soruya anlatır. 5 soru hakkın var; sonunda kök nedeni tahmin et, soruların tek tek değerlendirilsin.')),
      el('div', { class: 'dugmeler' },
        el('button', { class: 'dugme ana', disabled: !oynanabilir, onclick: (e) => oturumBaslat(gunun.id, e.currentTarget) }, __('Günün senaryosunu oyna')),
        el('button', { class: 'dugme', onclick: () => ornekGoster() }, __('Örnek oturumu izle'))),
      yarim && yarimKutusu(yarim),
      s.kapaliMesaji ? el('p', { class: 'kutu bilgi uyari', role: 'status' }, s.kapaliMesaji) : el('p', { class: 'hak' }, hakMetni),
      !s.yapayZeka && el('p', { class: 'kutu bilgi uyari' }, __('Deneme modu: yapay zekâ kapalı, karakter basit kurallarla cevap veriyor.'))),

    el('section', { class: 'bolum', 'aria-labelledby': 'b-senaryolar' },
      el('h2', { id: 'b-senaryolar' }, __('Senaryolar')),
      s.senaryolar.some((x) => x.varyantlar.length > 1) && el('p', { class: 'soluk kucuk' }, kokNedenMetni(s.senaryolar)),
      filtreler(s.senaryolar, oynamaDurumu),
      el('div', { class: 'kartlar senaryo-kartlari' }, vitrinSirasi(s.senaryolar, gunun, oynamaDurumu).map(kart)),
      el('button', { id: 'daha-fazla', type: 'button', class: 'dugme daha-fazla', onclick: () => { gosterilecek += SAYFA; sayfala(); } }, __('Daha fazla senaryo göster'))),

    el('section', { class: 'bolum', 'aria-labelledby': 'b-nasil' },
      el('h2', { id: 'b-nasil' }, __('Nasıl çalışır')),
      el('ol', { class: 'adimlar' },
        el('li', {}, el('div', {}, el('strong', {}, __('Durumu oku, sorularını sor')), el('span', {}, __('Karakter yalnızca sorduğunu cevaplar. Evet/hayır sorusu kısa cevap alır; suçlayan soru savunma alır.')))),
        el('li', {}, el('div', {}, el('strong', {}, __('Kök nedeni tahmin et')), el('span', {}, __('Soru hakkın bitince ya da hazır olduğunda tek cümleyle sence asıl nedeni yaz.')))),
        el('li', {}, el('div', {}, el('strong', {}, __('Raporunu incele')), el('span', {}, __('100 üzerinden skor, hangi bilgileri kaçırdığın ve her soru için "şöyle sorabilirdin" önerisi.')))))),

    gelisimBolumu(gecmis, s.senaryolar),

    el('section', { class: 'bolum', 'aria-labelledby': 'b-rubrik' },
      el('h2', { id: 'b-rubrik' }, __('Nasıl puanlanır')),
      el('ul', { class: 'boyutlar' }, RUBRIK.map((b) => el('li', { class: 'boyut' },
        el('div', { class: 'boyut-ust' }, b.ad, el('small', {}, __('%{0}', [b.agirlik]))),
        el('p', {}, b.aciklama)))),
      el('p', { class: 'kucuk soluk uyari' }, !s.yapayZeka
        ? __('Deneme modunda her senaryo aynı rubrikle, yapay zekâ olmadan puanlanır: bilgi keşfi oturum kaydından, öteki boyutlar basit kurallarla hesaplanır.')
        : __('Her senaryo aynı rubrikle puanlanır. Bilgi keşfi oturum kaydından, açık uçluluk ve varsayımsızlık soru etiketlerinden hesaplanır; derinleşme ve sonucu yapay zekâ yazılı ölçütlere göre puanlar.'))),
  );
  gosterilecek = SAYFA;
  sayfala();
}

const RUBRIK = [
  { ad: __('Açık uçlu soru'), agirlik: 20, aciklama: __('Soruların "ne, nasıl, neler" ile mi açılıyor, yoksa evet/hayır mı?') },
  { ad: __('Derinleşme'), agirlik: 20, aciklama: __('Aldığın cevabı bir sonraki soruda kullanıyor musun?') },
  { ad: __('Varsayımsız soru'), agirlik: 15, aciklama: __('Sorun, cevabı ya da suçlamayı içinde taşımıyor mu?') },
  { ad: __('Bilgi keşfi'), agirlik: 25, aciklama: __('Kritik bilgilerin kaçını ortaya çıkardın?') },
  { ad: __('Sonuç'), agirlik: 20, aciklama: __('Kök neden tahminin doğru ve gerekçeli mi?') },
];
const BOYUT_ADLARI = { acik: __('Açık uçlu soru'), derinlesme: __('Derinleşme'), varsayimsiz: __('Varsayımsız soru'), kesif: __('Bilgi keşfi'), sonuc: __('Sonuç') };

function gelisimBolumu(gecmis, senaryolar) {
  const sayilan = gecmis.filter((g) => g.ilk);
  const ilkler = sayilan.slice(-10);
  const baslik = el('h2', { id: 'b-gelisim' }, __('Gelişimin'));
  if (!ilkler.length) {
    return el('section', { class: 'bolum', 'aria-labelledby': 'b-gelisim' }, baslik,
      el('p', { class: 'soluk' }, __('İlk oturumundan sonra skorların ve boyut ortalamaların burada görünür. Kayıt yalnızca bu tarayıcıda durur.')));
  }
  // Sütun grafik: her kök nedenin ilk denemesi, eskiden yeniye
  // Çizim genişliği ekranınki kadar: 600 birimlik çizim telefonda yarıya küçülünce yazılar okunmuyordu.
  const G = Math.max(280, Math.min(600, kok.clientWidth - 32)), Y = 190, sol = 30, alt = 34, ust = 18;
  const alan = G - sol - 8;
  const adim = alan / ilkler.length;
  const en = Math.min(46, adim * 0.6);
  // Etiket sütununa sığdığı kadar yazılır, kesilince üç nokta; hiç sığmıyorsa deneme sırası (tam adlar aria-label'da)
  const etiket = (id, i) => {
    const sigan = Math.floor(adim / 6.4);
    return sigan < 7 ? String(sayilan.length - ilkler.length + i + 1) : ad(id).length <= sigan ? ad(id) : ad(id).slice(0, sigan - 1).trim() + '…';
  };
  const y = (v) => ust + (Y - ust - alt) * (1 - v / 100);
  const ad = (id) => window.__d(senaryolar.find((s) => s.id === id)?.alan || id);   // alan adı veridir: katalogdan
  // Grafik etiketleri ad() ile zaten çevrilmiş olarak yazılır (kısaltma çeviriden sonra); çevirmen grafiğe dokunmaz.
  const grafik = el('svg', { class: 'grafik', viewBox: `0 0 ${G} ${Y}`, role: 'img', translate: 'no', 'aria-label': __('İlk denemelerdeki skorlar:') + ' ' + ilkler.map((g) => `${ad(g.senaryoId)} ${g.toplam}`).join(', ') },
    [0, 50, 100].map((v) => [
      el('line', { svg: true, class: 'eksen', x1: sol, x2: G - 8, y1: y(v), y2: y(v) }),
      el('text', { svg: true, x: sol - 6, y: y(v) + 4, 'text-anchor': 'end' }, String(v)),
    ]),
    ilkler.map((g, i) => {
      const x = sol + adim * i + (adim - en) / 2;
      return [
        el('rect', { svg: true, class: 'sutun', x, y: y(g.toplam), width: en, height: Math.max(1, y(0) - y(g.toplam)), rx: 4 }),
        el('text', { svg: true, class: 'deger', x: x + en / 2, y: y(g.toplam) - 5, 'text-anchor': 'middle' }, String(g.toplam)),
        el('text', { svg: true, x: x + en / 2, y: Y - 14, 'text-anchor': 'middle' }, etiket(g.senaryoId, i)),
      ];
    }));
  const ortalama = (anahtar) => sayilan.reduce((t, g) => t + (g.boyutlar?.[anahtar] || 0), 0) / sayilan.length;
  const zayif = Object.keys(BOYUT_ADLARI).sort((a, b) => ortalama(a) - ortalama(b))[0];
  return el('section', { class: 'bolum', 'aria-labelledby': 'b-gelisim' }, baslik,
    el('p', { class: 'soluk kucuk' }, __('Grafikte ve ortalamalarda her kök nedenin yalnızca ilk denemesi yer alır; aynı kök nedeni tekrar oynamak skoru şişirmez.'),
      sayilan.length > ilkler.length && [' ', __('Son {0} deneme çizilir; ortalamalar {1} denemenin hepsinden.', [ilkler.length, sayilan.length])]),
    grafik,
    el('ul', { class: 'boyutlar' }, Object.entries(BOYUT_ADLARI).map(([anahtar, adi]) => {
      const o = ortalama(anahtar);
      const cubuk = el('i');
      cubuk.style.width = `${(o / 5) * 100}%`;
      return el('li', { class: 'boyut' },
        el('div', { class: 'boyut-ust' }, adi, el('small', {}, `${ondalik(o)} / 5`)),
        el('div', { class: 'cubuk' }, cubuk));
    })),
    el('p', { class: 'kucuk uyari' }, el('strong', {}, (__('Bir sonraki oturumda:') + ' ')), __('{0} boyutuna odaklan ({1} oturumun ortalaması {2}).', [BOYUT_ADLARI[zayif], sayilan.length, ondalik(ortalama(zayif))])),
    durum.kayitHatasi && el('p', { class: 'kutu bilgi uyari', role: 'alert' }, __('Son skorun tarayıcıya kaydedilemedi (depo dolu ya da kapalı). Sayfayı kapatmadan gelişimini indir.')),
    el('div', { class: 'dugmeler' }, el('button', { class: 'dugme', id: 'gelisim-indir', type: 'button', onclick: () => indir((DIL === 'en' ? 'dialogue-progress-' : 'diyalog-gelisim-') + gunAdi() + '.csv', gelisimCsv(gecmis, senaryolar), 'text/csv;charset=utf-8') }, __('Gelişimimi indir (Excel)'))),
    el('p', { class: 'kucuk soluk' }, __('Kayıt yalnızca bu tarayıcıda durur; site verilerini silersen gelişimin de silinir.')));
}

// --- Oturum ------------------------------------------------------------------------
let baslatiliyor = false; // iki karta art arda basmak iki oturum hakkı yakmasın
async function oturumBaslat(senaryoId, dugme) {
  if (baslatiliyor) return;
  baslatiliyor = true;
  if (dugme) dugme.disabled = true;
  try {
    const y = await istek('/api/oturum', { senaryoId, oynananVaryantlar: oynananVaryantlar(senaryoId), dil: DIL });
    durum.oturum = { id: y.oturumId, senaryo: y.senaryo, kalan: y.kalanSoru, mesajlar: [], asama: 'soru', hakDustu: false };
    yarimYaz(y.oturumId);
    history.pushState(null, '', '#oturum');
    olc('islem:senaryo_basladi');
    oturumEkrani();
  } catch (err) {
    if (dugme) dugme.disabled = false;
    kok.querySelector('.kutu.hata')?.remove();
    kok.querySelector('.kahraman')?.append(hataKutusu(err.message));
    kok.querySelector('.kutu.hata')?.scrollIntoView({ block: 'center' });
  } finally {
    baslatiliyor = false;
  }
}

function oturumEkrani() {
  const o = durum.oturum;
  const sn = o.senaryo;
  const sohbet = el('ol', { class: 'sohbet', 'aria-live': 'polite' });
  const mesajEkle = (kim, metin, ek = '') => {
    // "yazıyor…" arayüz metnidir, çevrilir; soru ve cevaplar içeriktir.
    const li = el('li', { class: `mesaj ${kim}${ek}` }, kim === 'ben' ? el('small', {}, __('Sen')) : icerik('small', {}, sn.karakter.ad), ek ? metin : icerik('span', {}, metin));
    sohbet.append(li);
    li.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return li;
  };
  mesajEkle('karakter', sn.karakter.ilkSoz);
  for (const m of o.mesajlar) mesajEkle(m.kim, m.metin);

  const haklar = el('span', { class: 'haklar', 'aria-hidden': 'true' });
  const sayacMetni = el('span');
  const sayac = el('p', { class: 'sayac' }, sayacMetni, haklar);
  const formAlani = el('div', { class: 'form-alani' });
  const sayaciCiz = () => {
    const sorulan = sn.soruHakki - o.kalan;
    sayacMetni.textContent = o.asama === 'soru' ? __('Soru {0} / {1}', [Math.min(sorulan + 1, sn.soruHakki), sn.soruHakki]) : __('{0} soru sordun', [sorulan]);
    haklar.replaceChildren(...Array.from({ length: sn.soruHakki }, (_, i) => el('i', { class: i < sorulan ? 'kullanildi' : '' })));
  };

  function metinAlani({ id, etiket, sinir, yer, gonderMetni, gonder, ikincil }) {
    const alan = el('textarea', { id, maxlength: sinir, placeholder: yer, rows: 3, enterkeyhint: 'send' });
    const sayi = el('span', { class: 'karakter-sayisi' }, `0 / ${sinir}`);
    const hata = el('div');
    const dugme = el('button', { class: 'dugme ana', type: 'submit' }, gonderMetni);
    alan.addEventListener('input', () => { sayi.textContent = `${alan.value.length} / ${sinir}`; });
    alan.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) {
        e.preventDefault();
        form.requestSubmit();
      }
    });
    const form = el('form', { class: 'form', onsubmit: async (e) => {
      e.preventDefault();
      if (dugme.disabled) return;
      hata.replaceChildren();
      dugme.disabled = true;
      try {
        await gonder(alan.value.trim());
      } catch (err) {
        hata.replaceChildren(hataKutusu(err.message));
        if (err.kod === 'oturum-yok' && durum.oturum === o) oturumuBirak(); // sunucuda kalmadı: çıkarken hak sorusu sorulmaz
        if (['oturum-yok', 'kapali', 'limit'].includes(err.kod)) hata.append(el('p', { class: 'uyari' }, el('button', { class: 'dugme', type: 'button', onclick: anaSayfa }, __('Ana sayfaya dön'))));
      } finally {
        dugme.disabled = false;
      }
    } },
    el('label', { for: id }, etiket), alan, hata,
    el('div', { class: 'form-alt' }, sayi, el('div', { class: 'dugmeler' }, ikincil, dugme)));
    return { form, alan };
  }

  // Telefonda yeni cevap alt kenara gelince yazı kutusu ekranın altında kalıyordu: kutu ve düğmesi de görünür tutulur.
  const formuGoster = () => formAlani.scrollIntoView({ block: 'nearest', behavior: 'smooth' });

  function soruFormu() {
    const { form, alan } = metinAlani({
      id: 'soru', etiket: [icerik('span', {}, sn.karakter.ad), el('span', {}, (' ' + __('için sorun')))], sinir: durum.sunucu.sinirlar.soru, yer: __('Sorunu yaz…'), gonderMetni: __('Sor'),
      ikincil: o.mesajlar.length ? el('button', { class: 'dugme', type: 'button', onclick: () => { tahmineGec(); formuGoster(); } }, __('Sorularım bitti')) : null,
      gonder: async (metin) => {
        if (!metin) throw new Error(__('Önce bir soru yaz.'));
        const benim = mesajEkle('ben', metin);
        const yaziyor = mesajEkle('karakter', __('yazıyor…'), ' yaziyor');
        try {
          o.hakDustu = true; // hak ilk soruda düşer; cevap beklenirken çıkılırsa da sorulur
          // Yanıtı gelmeyen soru aynen yeniden gönderilirse aynı numarayı taşır: sunucu işlediyse ikinci kez saymaz.
          if (o.giden?.metin !== metin) o.giden = { metin, no: Date.now().toString(36) + Math.random().toString(36).slice(2) };
          const y = await istek('/api/oturum/soru', { oturumId: o.id, soru: metin, istekNo: o.giden.no });
          o.giden = null;
          yaziyor.remove();
          mesajEkle('karakter', y.cevap);
          olc('islem:soru_sordu');
          o.mesajlar.push({ kim: 'ben', metin }, { kim: 'karakter', metin: y.cevap });
          o.kalan = y.kalanSoru;
          if (o.kalan <= 0) { tahmineGec(); formuGoster(); return; }
          sayaciCiz();
          soruFormu();
          formuGoster();
        } catch (err) {
          yaziyor.remove();
          benim.remove();
          if (err.kod === 'limit') o.hakDustu = false;
          throw err;
        }
      },
    });
    formAlani.replaceChildren(form);
    // İlk soruda sorunun nereye gittiği yazılır (kurum içi eğitimde kişisel ya da şirket verisi yazılmasın).
    if (!o.mesajlar.length) form.append(el('p', { class: 'soluk kucuk veri-notu', id: 'veri-notu' }, durum.sunucu.yapayZeka
      ? (__('Yazdıkların (sorular ve sondaki tahminin), karakterin cevabı ve değerlendirme için Anthropic’in yapay zekâ servisine (Claude) gönderilir. Gerçek kişi, müşteri ya da şirket bilgisi yazma. Konuşma kaydedilmez; oturum 45 dakika işlem olmazsa silinir.') + ' ')
      : (__('Deneme modu: yapay zekâ kapalı, sorun bu sunucudan dışarı gönderilmez. Konuşma kaydedilmez.') + ' '),
    el('a', { href: GIZLILIK }, __('Gizlilik ve veri'))));
    if (!o.mesajlar.length) alan.setAttribute('aria-describedby', 'veri-notu');
    alan.focus({ preventScroll: true });
  }

  function tahmineGec() {
    o.asama = 'tahmin';
    sayaciCiz();
    const { form, alan } = metinAlani({
      id: 'tahmin', etiket: __('Sence kök neden ne?'), sinir: durum.sunucu.sinirlar.tahmin, yer: __('Tek cümleyle: asıl sorun sence nereden kaynaklanıyor?'), gonderMetni: __('Değerlendir'),
      gonder: async (metin) => {
        const bekle = el('p', { class: 'soluk kucuk', role: 'status' }, __('Soruların değerlendiriliyor, birkaç saniye sürebilir…'));
        form.append(bekle);
        try {
          const rapor = await istek('/api/oturum/degerlendir', { oturumId: o.id, tahmin: metin });
          gecmiseEkle(rapor, o.id);
          olc('islem:tamamladi');
          // Beklerken oturumdan çıkıldıysa puan kayda geçer ama rapor, açık olan ekranın (belki yeni bir oturumun) yerine geçmez.
          if (durum.oturum !== o) return;
          durum.rapor = rapor;
          oturumuBirak();
          history.replaceState(null, '', '#rapor');
          // Sunucu aynı oturumu bir kez değerlendirir: başka sekmede bittiyse oradaki tahmin ve rapor gelir, ekran bunu söyler.
          const ayni = (m) => m.replace(/[\s\p{Cf}]+/gu, '');
          raporEkrani(rapor, { onceden: ayni(rapor.tahmin || '') !== ayni(metin) });
        } finally {
          bekle.remove();
        }
      },
    });
    formAlani.replaceChildren(form);
    if (o.kalan <= 0) form.before(el('p', { class: 'kutu bilgi uyari' }, __('Soru hakkın bitti. Şimdi öğrendiklerini birleştir.')));
    alan.focus({ preventScroll: true });
  }

  goster(
    el('a', { class: 'geri', href: '#', onclick: (e) => { e.preventDefault(); if (cikabilir()) { oturumuBirak(); anaSayfa(); } } }, __('← Senaryolar')),
    icerik('h1', { tabindex: '-1' }, sn.baslik),
    el('dl', { class: 'brifing' },
      el('dt', {}, __('Durum')), icerik('dd', {}, sn.acilis),
      el('dt', {}, __('Senin rolün')), icerik('dd', {}, sn.rolun),
      el('dt', {}, __('Karşındaki')), icerik('dd', {}, `${sn.karakter.ad}, ${sn.karakter.rol}`)),
    sayac, sohbet, formAlani);
  sayaciCiz();
  if (o.asama === 'soru' && o.kalan > 0) soruFormu(); else tahmineGec();
}

// --- Rapor -------------------------------------------------------------------------
function skorHalkasi(toplam) {
  const r = 44, cevre = 2 * Math.PI * r;
  return el('svg', { class: 'skor-halka', viewBox: '0 0 104 104', role: 'img', 'aria-label': __('Skor: 100 üzerinden {0}', [toplam]) },
    el('circle', { svg: true, class: 'iz', cx: 52, cy: 52, r }),
    el('circle', { svg: true, class: 'dolgu', cx: 52, cy: 52, r, 'stroke-dasharray': cevre.toFixed(1), 'stroke-dashoffset': (cevre * (1 - toplam / 100)).toFixed(1) }),
    el('text', { svg: true, x: 52, y: 52 }, String(toplam)));
}

/** "Neden bu puan?": puanın kullanıcının hangi sorusuna ya da tahminindeki hangi ifadeye dayandığı.
 *  Soru metinleri oturum kaydından gelir; model yalnız numara seçer. Puana katılmayan kullanıcı somut dayanağı görür. */
function dayanakKutusu(b, deneme = false) {
  const d = b.dayanak || [];
  const kaynak = b.anahtar === 'kesif' ? __('Bu puan, ortaya çıkan kritik bilgi sayısından kodla hesaplanır: hiçbiri çıkmadıysa 1, hepsi çıktıysa 5; arası tam puana yuvarlanır.')
    : b.kaynak !== 'model' ? __('Bu puan soruların etiketlerinden kodla hesaplanır.')
      : deneme ? __('Deneme modu: bu boyut yapay zekâ yerine basit kuralla puanlandı.') : __('Bu boyutu yapay zekâ değerlendiricisi puanlar.');
  if (!d.length) return el('details', { class: 'dayanak' }, el('summary', {}, __('Neden bu puan?')), el('p', { class: 'kucuk soluk' }, kaynak + (b.anahtar === 'kesif' ? (' ' + __('Hangi bilgilerin açıldığı aşağıdaki "Ortaya çıkardığın bilgiler" bölümünde.')) : '')));
  return el('details', { class: 'dayanak' }, el('summary', {}, __('Neden bu puan? Senin sorundan dayanak')),
    el('ul', { class: 'liste duz' }, d.map((x) => el('li', {}, x.alinti
      ? el('span', {}, __('Tahmininden:'), ' ', icerik('q', {}, x.alinti))
      : el('span', {}, el('b', {}, __('Soru {0}', [x.no])), x.etiket ? [' (', el('span', {}, x.etiket), ')'] : '', ': ', icerik('q', {}, x.soru))))),
    el('p', { class: 'kucuk soluk' }, __('{0} Katılmıyorsan aşağıda "Soru soru" bölümündeki notlara bak; aynı soruyu yeniden deneyebilirsin.', [kaynak])));
}

function raporEkrani(rapor, { ornek = false, onceden = false } = {}) {
  const varyant = rapor.senaryo.varyant || 'v1';
  const varyantSayisi = rapor.senaryo.varyantSayisi || 1;
  const tekrar = !ornek && gecmisiOku().filter((g) => g.senaryoId === rapor.senaryo.id && kayitVaryanti(g) === varyant).length > 1;
  const kalanVaryant = varyantSayisi - (ornek ? 0 : oynananVaryantlar(rapor.senaryo.id).length);
  const seviye = rapor.toplam >= 80 ? __('Güçlü bir oturum') : rapor.toplam >= 60 ? __('İyi yoldasın') : rapor.toplam >= 40 ? __('Gelişme alanı var') : __('Yeniden denemeye değer');
  goster(
    el('a', { class: 'geri', href: '#', onclick: (e) => { e.preventDefault(); anaSayfa(); } }, __('← Senaryolar')),
    ornek && el('p', { class: 'kutu bilgi' }, __('Bu, önceden hazırlanmış örnek bir oturumun raporudur; gerçek bir kullanıcıya ait değildir ve yapay zekâ çağrısı yapmaz.')),
    onceden && el('p', { class: 'kutu bilgi uyari', role: 'status' }, __('Bu konuşma daha önce (büyük olasılıkla başka bir sekmede) değerlendirildi. Aşağıdaki rapor ve tahmin oradaki; burada yazdığın tahmin sayılmadı.')),
    !ornek && durum.kayitHatasi && el('p', { class: 'kutu bilgi uyari', role: 'alert' }, __('Bu oturumun skoru tarayıcıya kaydedilemedi (depo dolu ya da kapalı): gelişim grafiğine girmeyecek. Raporu saklamak istiyorsan sayfayı kapatmadan aşağıdaki düğmeyle indir.')),
    el('p', { class: 'ustbaslik' + (ornek ? ' ornek-serit' : '') }, ornek ? __('Örnek rapor') : __('Oturum raporu')),
    icerik('h1', { tabindex: '-1' }, rapor.senaryo.baslik),
    el('div', { class: 'skor' }, skorHalkasi(rapor.toplam),
      el('div', {}, el('h2', {}, seviye), rapor.ozet && icerik('p', { class: 'soluk' }, rapor.ozet))),
    tekrar && el('p', { class: 'kucuk soluk' }, __('Bu kök nedenle daha önce karşılaşmıştın; gelişim grafiğinde yalnızca ilk denemen sayılır.')),
    !ornek && varyantSayisi > 1 && el('p', { class: 'kutu bilgi uyari' }, __('Bu senaryonun {0} farklı kök nedeni var; bu oynayışta {1}. kök nedenle karşılaştın. {2}', [varyantSayisi, rapor.senaryo.varyantNo, kalanVaryant > 0 ? __('Tekrar oynarsan oynamadığın bir kök neden gelir: aşağıdaki soru kalıpları orada da işe yarar, cevaplar yaramaz.') : __('Hepsini oynadın.')])),

    el('section', { class: 'bolum' }, el('h2', {}, __('Beş boyutta puanın')),
      el('ul', { class: 'boyutlar' }, rapor.boyutlar.map((b) => {
        const cubuk = el('i');
        cubuk.style.width = `${(b.puan / 5) * 100}%`;
        return el('li', { class: 'boyut' },
          el('div', { class: 'boyut-ust' }, b.ad, el('small', {}, __('{0} / 5 · ağırlık %{1}', [b.puan, b.agirlik]))),
          el('div', { class: 'cubuk' }, cubuk),
          // Model yorumu içeriktir (rapor dilinde yazılır); kod yorumu arayüz kalıbıdır, çevrilir.
          b.yorum && (b.kaynak === 'model' ? icerik : el)('p', {}, b.yorum),
          dayanakKutusu(b, rapor.surum?.model === 'sahte'));
      }))),

    yaklasimBolumu(rapor),

    el('section', { class: 'bolum' }, el('h2', {}, __('Kök neden')),
      el('div', { class: 'karsilastir' },
        el('div', {}, el('h3', {}, __('Senin tahminin')), rapor.tahmin ? icerik('p', {}, rapor.tahmin) : el('p', {}, __('Tahmin yazmadın.'))),
        el('div', { class: 'dogru' }, el('h3', {}, __('Senaryonun kök nedeni')), icerik('p', {}, rapor.kokNeden)))),

    // Senaryodaki pratik mevzuata aykırıysa doğru kural ve kaynağı (senaryo dosyasındaki mevzuat_notu). Puana girmez.
    rapor.mevzuatNotu && el('section', { class: 'bolum mevzuat-notu' }, el('h2', {}, __('Mevzuat notu')),
      el('p', { class: 'kucuk soluk' }, __('Senaryodaki uygulama mevzuata aykırı. Konuşmada bunu bilmen beklenmiyordu; puanına etkisi yok.')),
      el('div', { class: 'kutu bilgi uyari' }, icerik('p', {}, rapor.mevzuatNotu.metin),
        el('p', { class: 'kucuk' }, el('b', {}, __('Kaynak:') + ' '), icerik('span', {}, rapor.mevzuatNotu.kaynak)))),

    el('section', { class: 'bolum' }, el('h2', {}, __('Ortaya çıkardığın bilgiler')),
      rapor.acilanlar.length
        ? el('ul', { class: 'liste acilan' }, rapor.acilanlar.map((b) => el('li', {}, el('span', {}, icerik('span', {}, b.bilgi), b.onem === 'kritik' ? el('span', { class: 'etiket vurgu' }, __('Kritik')) : null))))
        : el('p', { class: 'soluk' }, __('Bu oturumda gizli bilgilerden hiçbiri ortaya çıkmadı.'))),
    rapor.kacirilanlar.length ? el('section', { class: 'bolum' }, el('h2', {}, __('Kaçırdıkların')),
      el('ul', { class: 'liste kacan' }, rapor.kacirilanlar.map((b) => el('li', {}, el('span', {}, icerik('span', {}, b.bilgi), b.onem === 'kritik' ? el('span', { class: 'etiket uyari' }, __('Kritik')) : null))))) : null,

    el('section', { class: 'bolum' }, el('h2', {}, __('Soru soru')),
      el('ol', { class: 'sorular' }, rapor.sorular.map((s) => el('li', { class: 'soru' },
        el('div', { class: 'soru-ust' }, el('b', {}, __('Soru {0}', [s.no])),
          el('span', { class: 'etiket' + (s.tur === 'acik' ? ' vurgu' : '') }, s.tur === 'acik' ? __('Açık uçlu') : __('Kapalı')),
          s.yonlendirici && el('span', { class: 'etiket uyari' }, __('Yönlendirici'))),
        icerik('blockquote', {}, s.soru),
        icerik('p', { class: 'cevap' }, `${rapor.senaryo.karakterAdi}: ${s.cevap}`),
        s.not && icerik('p', {}, s.not),
        s.tekrarNo && el('p', { class: 'tekrar' }, __('Bu soruyu zaten sormuştun ({0}. soru); açık uçlu sayılmadı.', [s.tekrarNo])),
        s.dahaIyi && el('p', { class: 'oneri' }, el('b', {}, (__('Şöyle sorabilirdin:') + ' ')), icerik('span', {}, s.dahaIyi)),
        (s.tur !== 'acik' || s.yonlendirici) && yenidenDene(s))))),

    el('section', { class: 'bolum' }, el('h2', {}, __('İşe yarayan soru kalıpları')),
      el('ul', { class: 'liste duz' }, rapor.idealSorular.map((q) => el('li', {}, icerik('span', {}, q))))),

    el('div', { class: 'dugmeler bolum' },
      el('button', { class: 'dugme ana', onclick: anaSayfa }, ornek ? __('Kendin dene') : __('Başka bir senaryo')),
      !ornek && el('button', { class: 'dugme', onclick: (e) => { e.currentTarget.disabled = true; anaSayfa().then(() => oturumBaslat(rapor.senaryo.id)); } }, kalanVaryant > 0 ? __('Başka bir kök nedenle tekrar oyna') : __('Aynı senaryoyu tekrar oyna')),
      !ornek && el('button', { class: 'dugme', id: 'rapor-indir', type: 'button', onclick: () => indir((DIL === 'en' ? 'dialogue-report-' : 'diyalog-rapor-') + gunAdi() + '.txt', raporMetni(rapor), 'text/plain;charset=utf-8') }, __('Raporu indir'))),
  );
}


// Ö-026: Ekip yönetimi senaryolarında çalışana yaklaşım notu. Puana girmez; sunucu soru metninden kurallarla
// bulur (src/cekirdek/yaklasim.js). Soru metni oturum kaydından gelir.
function yaklasimBolumu(rapor) {
  const y = rapor.yaklasim;
  if (!y) return null;
  const soruMetni = (no) => rapor.sorular.find((s) => s.no === no)?.soru || '';
  const satirlar = [
    { anahtar: 'gerekce', ad: __('Gerekçe verme'), ornek: __('Örnek: "Vardiya planını değiştirmeyi düşünüyoruz çünkü kampanya haftası yaklaşıyor; bu senin işini nasıl etkiler?"') },
    { anahtar: 'davet', ad: __('Soru sormaya davet'), ornek: __('Örnek: "Bu konuda bana neler sormak istersin?"') },
    { anahtar: 'secenek', ad: __('Seçenek sunma'), ornek: __('Örnek: "Eğitime bu hafta mı başlamak istersin, yoksa gelecek hafta mı?"') },
  ];
  return el('section', { class: 'bolum yaklasim' },
    el('h2', {}, __('Çalışana yaklaşım'), ' ', el('span', { class: 'etiket' }, __('Puana girmez'))),
    el('p', { class: 'soluk' }, __('Çalışanın direnci; kararın gerekçesini anlattığında, onu soru sormaya davet ettiğinde ve ona seçenek sunduğunda azalır. Soruların bu üç davranışa göre tarandı.')),
    el('ul', { class: 'yaklasim-listesi' }, satirlar.map((r) => {
      const nolar = y[r.anahtar] || [];
      return el('li', {},
        el('div', { class: 'yaklasim-ust' }, el('b', {}, r.ad),
          el('span', { class: nolar.length ? 'etiket vurgu' : 'etiket' }, __('{0} sorudan {1} tanesinde', [y.soruSayisi, nolar.length]))),
        nolar.length ? icerik('blockquote', {}, soruMetni(nolar[0])) : el('p', { class: 'kucuk soluk' }, r.ornek));
    })),
    el('p', { class: 'kucuk soluk' }, __('Bu not soru metnindeki kalıplardan çıkarılır; yaklaşık bir hatırlatmadır, ölçüm değildir.')));
}

// --- Bu soruyu yeniden dene: tüm oturumu baştan oynamadan zayıf bir soruyu düzeltip farkı görmek ---
// Hızlı kontrol soru biçimine bakar (açık uçlu mu, varsayım ya da suçlama taşıyor mu). Yapay zekâ çağrısı yok;
// karakterin cevabını ve rapordaki puanı değiştirmez. Kurallar sahte modelle ortak: web/soru-bicimi.js.
// İki soru arasında değişen tek davranışı seçer: önce varsayım ve kapalılık, sonra ayrıntı (zaman, ölçü, örnek), en son çoklu soru.
function degisenDavranis(once, sonra) {
  // Önce suçlama: "Neden işinizi yapmıyorsunuz?" açık uçludur ama "anlatmaya davet ettin" diye övülmez.
  if (sonra.yonlendirici) {
    return once.yonlendirici ? __('Varsayım ya da suçlama ikinci soruda da duruyor; önce onu çıkar.')
      : __('İkinci soru bir varsayım ya da suçlama ekledi; ilk sorudaki tarafsızlığı geri getir.');
  }
  // Emin olunmayan soru ne övülür ne suçlanır.
  if (sonra.belirsiz) return __('Bu kontrol ikinci sorunun nasıl duyulacağını ayırt edemiyor; aşağıdaki nota bak.');
  if (once.yonlendirici) return sonra.kisiye ? __('İlk sorudaki yönlendirme kalıbı ikinci soruda yok. Soru yine kişiye yöneliyor; suçlayıp suçlamadığını bu kontrol ayırt edemez.')
    : __('İkinci sorunda varsayımı ya da suçlamayı çıkardın; nedeni karşı tarafa bıraktın.');
  if (!once.acik && sonra.acik) return __('İkinci sorunda evet/hayır yerine anlatmaya davet ettin.');
  if (!once.zaman && sonra.zaman) return __('İkinci sorunda zaman aralığını belirttin; cevap belli bir döneme bağlanacak.');
  if (!once.olcu && sonra.olcu) return __('İkinci sorunda ölçülebilir bir ayrıntı istedin (kaç, ne kadar, ne sıklıkta).');
  if (!once.ornek && sonra.ornek) return __('İkinci sorunda somut bir örnek istedin.');
  if (once.coklu && !sonra.coklu) return __('İkinci sorunda tek bir şey sordun; cevap dağılmayacak.');
  if (once.acik && !sonra.acik) return __('İkinci soru kapalı hâle geldi; yeniden anlatmaya davet et.');
  return __('İki soru aynı davranışı gösteriyor. Bir şeyi değiştir: zaman aralığı, somut örnek ya da ölçü iste.');
}
function yenidenDene(s) {
  const kutu = el('div', { class: 'yeniden', hidden: true });
  const alan = el('textarea', { rows: 2, maxlength: 300, placeholder: __('Aynı amaçla yeni sorunu yaz'), 'aria-label': __('Soru {0} için yeni soru', [s.no]) });
  const sonuc = el('div', { class: 'yeniden-sonuc', 'aria-live': 'polite' });
  const etiketler = (b) => [
    el('span', { class: 'etiket' + (b.acik ? ' vurgu' : '') }, b.acik ? __('Açık uçlu') : __('Kapalı')),
    b.yonlendirici ? el('span', { class: 'etiket uyari' }, __('Yönlendirici')) : !b.belirsiz && !b.kisiye && el('span', { class: 'etiket' }, __('Tarafsız')),
  ];
  const kontrol = () => {
    const metin = alan.value.trim();
    sonuc.replaceChildren();
    if (!metin) { sonuc.append(el('p', { class: 'soluk' }, __('Önce yeni sorunu yaz.'))); return; }
    const once = { ...soruBicimi(s.soru || '', DIL), acik: s.tur === 'acik', yonlendirici: !!s.yonlendirici }, sonra = soruBicimi(metin, DIL);
    const notlar = [];
    if (!sonra.acik) notlar.push(__('Hâlâ tek sözcükle (evet, hayır, bir sayı) cevaplanabilir. "Ne", "nasıl", "hangi" ya da "anlatır mısın" ile başlamayı dene.'));
    if (sonra.suclama) notlar.push(__('Soru suçlama taşıyor; karşındaki anlatmak yerine savunmaya geçer. Kişiyi değil olayı sor: ne oldu, ne zaman başladı?'));
    else if (sonra.yonlendirici) notlar.push(__('Soru bir varsayım taşıyor (ör. "değil mi", "motivasyon"). Nedeni sen söyleme, ona sor.'));
    if (sonra.belirsiz) notlar.push(__('Kişiye yönelen "neden" ya da olumsuz soru merak gibi de hesap sorma gibi de duyulabilir. Emin değilsen olayı sor: ne oldu, nasıl işliyor, ne engelliyor?'));
    if (sonra.acik && !sonra.yonlendirici && !sonra.belirsiz && sonra.kisiye) notlar.push(__('Açık uçlu. Kişiye yönelen bir sorunun suçlayıp suçlamadığını bu kontrol ayırt edemez; yüksek sesle oku: karşındaki kendini savunmak zorunda kalır mı? Kalırsa kişiyi değil olayı sor.'));
    if (sonra.acik && !sonra.yonlendirici && !sonra.belirsiz && !sonra.kisiye) notlar.push(__('Biçimi iyi: açık uçlu ve bilinen yönlendirme kalıplarını taşımıyor. Gerçek oturumda bu soruyu, bir önceki cevabın ayrıntısına bağlayarak sor.'));
    sonuc.append(
      el('div', { class: 'once-sonra iki' },
        el('div', {}, el('b', {}, __('İlk soru')), icerik('q', {}, s.soru || ''), el('div', { class: 'etiketler' }, ...etiketler(once))),
        el('div', {}, el('b', {}, __('İkinci soru')), icerik('q', {}, metin), el('div', { class: 'etiketler' }, ...etiketler(sonra)))),
      el('p', { class: 'degisen' }, el('b', {}, (__('Değişen davranış:') + ' ')), degisenDavranis(once, sonra)),
      el('ul', { class: 'liste duz' }, notlar.map((n) => el('li', {}, el('span', {}, n)))),
      el('p', { class: 'soluk' }, __('Bu hızlı kontrol yalnızca sorunun biçimine bakar; karakterin cevabını ve puanını değiştirmez.')));
  };
  const ac = el('button', { class: 'dugme kucuk', onclick: () => { kutu.hidden = !kutu.hidden; if (!kutu.hidden) alan.focus(); } }, __('Bu soruyu yeniden dene'));
  kutu.append(alan, el('button', { class: 'dugme kucuk ana', onclick: kontrol }, __('Kontrol et')), sonuc);
  return el('div', { class: 'yeniden-dene' }, ac, kutu);
}

async function ornekGoster(gecmiseYaz = true) {
  try {
    durum.ornek ||= await istek(DIL === 'en' ? '/ornek-oturum-en.json' : '/ornek-oturum.json');
    if (gecmiseYaz === true) history.pushState(null, '', '#ornek');
    olc('islem:ornek');
    raporEkrani(durum.ornek, { ornek: true });
  } catch (err) {
    kok.querySelector('.kahraman')?.append(hataKutusu(err.message));
  }
}

// --- Geçişler ----------------------------------------------------------------------
document.querySelector('[data-git="ana"]').addEventListener('click', (e) => {
  e.preventDefault();
  if (!cikabilir()) return;
  oturumuBirak();
  anaSayfa();
});
// "İçeriğe geç" adresi değiştirmez: değiştirseydi popstate açık oturumu bırakıp ana sayfayı açardı.
document.querySelector('.atla')?.addEventListener('click', (e) => {
  e.preventDefault();
  document.getElementById('icerik')?.focus();
});
window.addEventListener('popstate', () => {
  if (durum.oturum) {
    if (location.hash === '#oturum') return; // ekran yerinde duruyor (aşağıdaki ileri dönüş); yazılan metin kaybolmasın
    // Geri tuşu: "Hayır" denirse ileri gidilir, oturum ve yazılmakta olan soru olduğu gibi kalır.
    if (!cikabilir()) return history.forward();
    oturumuBirak();
  }
  durum.oturum = null;
  if (location.hash === '#rapor' && durum.rapor) raporEkrani(durum.rapor);
  else if (location.hash === '#ornek') ornekGoster(false);
  else anaSayfa();
});
// Soru sorulmuş oturum ya da gönderilmemiş yazı varken sekme kapanırsa tarayıcı onay sorar.
window.addEventListener('beforeunload', (e) => {
  if (durum.oturum?.hakDustu || gonderilmemisYazi()) e.preventDefault();
});

if (location.hash === '#ornek') anaSayfa().then(() => ornekGoster()); else anaSayfa();
