// HTTP katmanı: web kapısı (/api), MCP kapısı (/mcp) ve arayüz dosyaları.
// Kural içermez; kimliği (ziyaretçi özeti) belirler, isteği çekirdeğe iletir, hatayı HTTP'ye çevirir.
import { dilleCalistir } from './i18n.js';
import { createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { gercekIp, sinirAnahtari } from './gercek-ip.js';
import { cerezOku, cerezYaz } from './ziyaretci-cerezi.js';
import { gununSenaryosu, ingilizceOzetYukle, ingilizceSenaryolariYukle, senaryolariYukle } from '../src/cekirdek/senaryolar.js';
import { KuralHatasi, oturumServisi, SORU_UZUNLUGU, TAHMIN_UZUNLUGU } from '../src/cekirdek/oturum.js';
import { ModelHatasi } from '../src/cekirdek/model.js';
import { createMcpHandler } from './mcp.js';
import { tahminiUsd } from '../src/cekirdek/fiyat.js';
import { anahtarBul, sunulanAnahtar } from './ortak-mcp.js';
import { statikSunucu } from './statik.js';
import { kurulumGunu } from './saat-dilimi.js';

const TURLER = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' };
const GOVDE_SINIRI = 8 * 1024;
// Sınırı aşan gövde bu boya kadar atılarak okunur, sonra 413 döner; daha büyüğünde bağlantı kesilir (bant ve soket koruması).
const ATMA_SINIRI = 4 * 1024 * 1024;

/** Türkiye saatine göre gün (YYYY-AA-GG): limitler gece yarısı İstanbul saatiyle sıfırlanır. */
export const istanbulGunu = kurulumGunu;   // kurumun günü (DIYALOG_SAAT_DILIMI; boşsa Türkiye)

/**
 * @param {object} o
 * @param {ReturnType<import('./config.js').loadConfig>} o.config
 * @param {ReturnType<import('./store.js').openStore>} o.store
 * @param {object} o.model
 */
// Model kredi ya da yetki hatası verince canlı oturumlar kapanır; bu süre dolunca bir sonraki ziyaretçiyle yeniden denenir.
const YENIDEN_DENEME_MS = 30 * 60_000;
const KAPALI_MESAJI = {
  kredi: __n('Canlı oturumlar geçici olarak kapalı: yapay zekâ kullanım kredisi tükendi. Site sahibine haber verildi. Bu arada örnek oturumu inceleyebilirsin.'),
  yetki: __n('Canlı oturumlar geçici olarak kapalı: yapay zekâ servisine bağlanılamıyor. Site sahibine haber verildi. Bu arada örnek oturumu inceleyebilirsin.'),
};

export function createApp({ config, store, model: hamModel, bildirim = { gonder: () => false }, log = () => {}, simdi = Date.now, varyantSec }) {
  const senaryolar = senaryolariYukle(config.senaryoDir);
  // İngilizce: başlık, açılış, rol ve ilk söz özet dosyasında; gizli bilgiler, kök neden, ipuçları ve ideal sorular
  // senaryo başına senaryolar-en/<id>.json'da. Türkçe senaryo dosyaları değişmez; yapı alanları onlardan gelir.
  const ingilizce = config.senaryoEnDosyasi ? ingilizceOzetYukle(config.senaryoEnDosyasi) : {};
  const ingilizceTam = config.senaryoEnDosyasi ? ingilizceSenaryolariYukle(dirname(config.senaryoEnDosyasi), senaryolar, ingilizce) : new Map();
  const tuz = store.tuz();
  const ozet = (v) => createHash('sha256').update(String(v)).digest();
  const mcpAnahtarlari = config.mcpAnahtarlari.map((a) => ({ ozet: ozet(a) }));

  // Arayüz dosyaları açılışta belleğe alınır; yalnızca web/ klasöründeki dosyalar sunulur.
  const statikGonder = statikSunucu();
  const dosyalar = new Map();
  for (const ad of readdirSync(config.webDir)) {
    if (!TURLER[extname(ad)]) continue;
    const icerik = readFileSync(join(config.webDir, ad));
    // Parmak izi: içerik değişince değişir. HTML'deki bağlantılar "/app.js?v=<iz>" olur;
    // böylece her yayında tarayıcı yeni dosyayı çeker, aynı sürüm ise uzun süre önbellekte kalabilir.
    dosyalar.set('/' + ad, { tur: TURLER[extname(ad)], icerik, iz: createHash('sha256').update(icerik).digest('hex').slice(0, 10) });
  }
  for (const [, d] of dosyalar) {
    if (!d.tur.startsWith('text/html')) continue;
    // Standart adres (canonical, og:url) kurulumun kendi adresinden yazılır: APP_URL.
    const adresli = String(d.icerik).replaceAll('__APP_URL__', config.appUrl);
    d.icerik = Buffer.from(adresli.replace(/(href|src)="(\/[\w.-]+\.(?:js|css|svg))"/g, (tam, nitelik, yol) => {
      const hedef = dosyalar.get(yol);
      return hedef ? `${nitelik}="${yol}?v=${hedef.iz}"` : tam;
    }));
  }

  // --- Servis durumu: kredi bitti / anahtar reddedildi --------------------------------
  // Durum veritabanında da tutulur; sunucu yeniden başlasa bile her ziyaretçi boşuna hata almaz.
  let kapali = null;
  try {
    kapali = JSON.parse(store.metaOku('kapali') || 'null');
  } catch { /* bozuk kayıt: açık say */ }
  const kapaliNedeni = () => (kapali && simdi() - kapali.zaman < YENIDEN_DENEME_MS ? kapali.neden : null);

  function kapat(neden, ayrinti) {
    kapali = { neden, zaman: simdi() };
    store.metaYaz('kapali', JSON.stringify(kapali));
    log(`Canlı oturumlar kapandı (${neden}): ${ayrinti}`);
    bildirim.gonder(neden === 'kredi' ? 'kredi-bitti' : 'anahtar-reddedildi',
      neden === 'kredi'
        ? 'Anthropic kredisi bitti. Canlı oturumlar kapalı, ziyaretçiler örnek oturuma yönlendiriliyor. console.anthropic.com → Billing üzerinden yükleme yapınca en geç 30 dakika içinde kendiliğinden açılır.'
        : 'Anthropic API anahtarı reddedildi. Canlı oturumlar kapalı. Sunucuda ~/diyalog-atolyesi/.env içindeki ANTHROPIC_API_KEY değerini kontrol et.',
      { acil: true });
  }

  /** Model çağrılarını izler: kredi/yetki hatasında servisi kapatır, ilk başarılı çağrıda yeniden açar. */
  const izle = (ad) => async (girdi) => {
    try {
      const yanit = await hamModel[ad](girdi);
      if (kapali) {
        kapali = null;
        store.metaYaz('kapali', null);
        log('Canlı oturumlar yeniden açıldı.');
      }
      return yanit;
    } catch (err) {
      if (err instanceof ModelHatasi && KAPALI_MESAJI[err.kod]) {
        kapat(err.kod, err.message);
        throw new ModelHatasi(KAPALI_MESAJI[err.kod], { kod: err.kod });
      }
      throw err;
    }
  };
  const model = { ad: hamModel.ad, karakter: izle('karakter'), degerlendir: izle('degerlendir') };

  /** Tahmini kalan kredi eşiğin altına indiyse site sahibine haber verir (KREDI_USD tanımlıysa). */
  function krediKontrol() {
    if (!config.krediUsd) return;
    const harcanan = tahminiUsd(store.kullanimSatirlari(config.krediBaslangic));
    const kalan = config.krediUsd - harcanan;
    if (kalan <= (config.krediUsd * config.krediUyariYuzde) / 100) {
      bildirim.gonder('kredi-azaldi', `Tahmini kalan kredi ${Math.max(0, kalan).toFixed(2)} $ (${config.krediUsd} $ içinden ${harcanan.toFixed(2)} $ harcandı). Bitmeden yükleme yapmak için: console.anthropic.com → Billing. Yükledikten sonra .env içinde KREDI_USD ve KREDI_BASLANGIC değerlerini güncelle.`);
    }
  }

  /** Kullanım limiti. Oturum açılırken yalnız bakılır (dus = false), hak ilk soruda düşer (dus = true): soru sormadan
   *  oturum açan kişi ya da betik günlük site hakkını tüketemez (DIY-02). Web'de ziyaretçi ve site sayaçları, MCP'de ayrı bir sayaç düşer. */
  // Yük testi isteği (X-Yuk-Testi başlığı YUK_TESTI_ANAHTARI ile tutarsa): ziyaretçi ve site sayacına girmez, hız sınırı yok.
  const YUK = 'yuk-testi'; // gerçek ziyaretçi kimliği 22 karakterlik özet; bu değerle çakışmaz
  const yukOzet = config.yukTestiAnahtari ? ozet(config.yukTestiAnahtari) : null;
  const yukTestiMi = (req) => {
    const v = req.headers['x-yuk-testi'];
    return !!yukOzet && typeof v === 'string' && v.length > 0 && timingSafeEqual(ozet(v), yukOzet);
  };

  const AG_DOLU = () => __('Bu internet bağlantısından bugün açılabilecek {0} oturum doldu; aynı bağlantıyı kullanan herkes bu hakkı paylaşır. Yarın tekrar dene ya da başka bir bağlantı kullan.', [config.agGunluk]);

  function limit(kanal, ziyaretci, dus = true) {
    if (ziyaretci?.kim === YUK) return { izin: true };
    const neden = kapaliNedeni();
    if (neden) return { izin: false, mesaj: KAPALI_MESAJI[neden] }; // hak düşmeden reddedilir
    const gun = istanbulGunu(simdi());
    if (kanal === 'mcp') {
      return store.hakDus(gun, [{ anahtar: 'mcp', sinir: config.mcpGunluk, mesaj: 'Bugünkü MCP oturum hakkı doldu. Yarın tekrar dene.' }], dus);
    }
    const sonuc = store.hakDus(gun, [
      { anahtar: 'z:' + ziyaretci.kim, sinir: config.ziyaretciGunluk, mesaj: __('Bugünkü {0} oturum hakkını kullandın. Yarın yeni senaryolarla devam edebilirsin.', [config.ziyaretciGunluk]) },
      { anahtar: 'z:ag:' + ziyaretci.ag, sinir: config.agGunluk, mesaj: AG_DOLU() },
      { anahtar: 'site', sinir: config.siteGunluk, mesaj: __('Bugün için site genelindeki oturum hakkı doldu. Yarın tekrar dene; bu arada örnek oturumu inceleyebilirsin.') },
    ], dus);
    if (sonuc.anahtar === 'site') bildirim.gonder('site-tavani', `Bugünkü site tavanı (${config.siteGunluk} oturum) doldu; yeni ziyaretçiler yarına kadar oturum açamıyor. Sık oluyorsa .env içinde SITE_GUNLUK_OTURUM değerini yükselt.`);
    return sonuc;
  }

  const servis = oturumServisi({
    senaryolar, ingilizce, ingilizceTam, model, limit, simdi, log, varyantSec, azamiAcik: config.azamiAcikOturum,
    kaydet: (o) => {
      store.oturumKaydet(istanbulGunu(simdi()), o);
      krediKontrol();
    },
  });
  const mcp = config.mcpEnabled ? createMcpHandler({ servis, log }) : null;

  /** Ziyaretçi: { kim, ag }. kim imzalı çerezdeki rastgele kimlik; ag IP adresinin (IPv6'da /64 bloğunun) tuzlu özeti, IP'nin
   *  kendisi saklanmaz (başlıklara yalnız güvenilen vekilden gelirse bakılır, gercek-ip.js). Çerez tutmayan istemcide kim = ag:
   *  aynı bağlantıdaki çerezsizler tek ziyaretçi sayılır, çerezi reddetmek sınırı aşmaz. */
  function ziyaretci(req) {
    const ag = ozet(tuz + sinirAnahtari(gercekIp(req))).toString('base64url').slice(0, 22);
    const cerez = cerezOku(req, tuz);
    return { kim: cerez || ag, ag, cerezli: !!cerez };
  }

  // Basit hız sınırı: ziyaretçi başına dakikada DAKIKALIK_ISTEK (varsayılan 40) API isteği (bellekte; limit sayaçlarından bağımsız).
  // Aynı bağlantının toplamı bunun beş katıdır: bir ekip birlikte oynayabilir, çerez üreten betik sınırsız istek gönderemez.
  const AG_KATI = 5;
  const istekler = new Map();
  function hizSiniri(kim, sinir) {
    const an = simdi();
    const k = istekler.get(kim);
    if (!k || an - k.baslangic > 60_000) {
      istekler.set(kim, { baslangic: an, sayi: 1 });
      return true;
    }
    return ++k.sayi <= sinir;
  }

  function basliklar(res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    // Ortak ölçüm servisi (olcum.ysfdurak.com): yalnız betiği ve olay gönderimi için izin; stil satır içi değil (adoptedStyleSheets).
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' https://olcum.ysfdurak.com; connect-src 'self' https://olcum.ysfdurak.com; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  }

  function json(res, durum, veri) {
    res.statusCode = durum;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(veri));
  }

  function readJson(req) {
    return new Promise((resolve, reject) => {
      const buyuk = () => new KuralHatasi(__('İstek çok büyük.'), { durum: 413 });
      // Beyan edilen boyut sınırı aşıyorsa gövde saklanmadan atılır (resume) ve 413 hemen döner. Bağlantı bu yanıtla
      // KAPATILMAZ: istemci gövdeyi yazmayı sürdürürken soket kapanırsa 413'ü göremeden EPIPE alır (27 Aralık 2026, gece
      // ajanı yük altında; yerelde 40 eşzamanlı yavaş istemcinin 14-34'ü). Node kalan gövdeyi okuyup bağlantıyı yeniden kullanır.
      // Yalnız ATMA_SINIRI'ndan büyük beyanda bağlantı yanıttan sonra kesilir.
      const beyan = Number(req.headers['content-length']);
      if (beyan > GOVDE_SINIRI) {
        req.resume();
        return reject(new KuralHatasi(__('İstek çok büyük.'), { durum: 413, kod: beyan > ATMA_SINIRI ? 'buyuk_kes' : 'kural' }));
      }
      let boyut = 0;
      let asti = false;
      const parcalar = [];
      req.on('data', (p) => {
        boyut += p.length;
        if (asti) {
          // Boyutunu beyan etmeden çok büyük gövde gönderen bağlantı kesilir (bellek ve bant koruması).
          if (boyut > ATMA_SINIRI) req.destroy();
          return;
        }
        if (boyut > GOVDE_SINIRI) {
          // Bağlantı hemen kesilmez: istemci yanıtsız kalırdı (ECONNRESET). Gövde atılarak okunur, sonra 413 döner.
          asti = true;
          parcalar.length = 0;
        } else parcalar.push(p);
      });
      req.on('end', () => {
        if (asti) return reject(buyuk());
        try {
          const metin = Buffer.concat(parcalar).toString('utf8');
          const veri = metin ? JSON.parse(metin) : {};
          if (!veri || typeof veri !== 'object') throw new Error('nesne değil');
          resolve(veri);
        } catch {
          reject(new KuralHatasi(__('İstek gövdesi geçerli JSON olmalı.')));
        }
      });
      req.on('error', reject);
    });
  }

  function durum(kim, dil) {
    const gun = istanbulGunu(simdi());
    const kisi = config.ziyaretciGunluk - store.sayi(gun, 'z:' + kim.kim);
    const ag = config.agGunluk - store.sayi(gun, 'z:ag:' + kim.ag);
    return {
      senaryolar: servis.senaryoListesi(dil),
      gununSenaryosu: gununSenaryosu(senaryolar, gun).id,
      gunlukHak: config.ziyaretciGunluk,
      kalanOturum: Math.max(0, Math.min(kisi, ag)),
      // Kişinin hakkı dururken bağlantının tavanı dolduysa ekran "hakkını kullandın" demesin.
      agMesaji: ag <= 0 && kisi > 0 ? AG_DOLU() : null,
      siteAcik: store.sayi(gun, 'site') < config.siteGunluk,
      kapaliMesaji: kapaliNedeni() ? KAPALI_MESAJI[kapaliNedeni()] : null,
      yapayZeka: model.ad !== 'sahte',
      sinirlar: { soru: SORU_UZUNLUGU, tahmin: TAHMIN_UZUNLUGU },
    };
  }

  async function api(req, res, path) {
    const yuk = yukTestiMi(req);
    const kim = yuk ? { kim: YUK, ag: YUK } : ziyaretci(req);
    if (!yuk && !(hizSiniri('ag:' + kim.ag, config.dakikalikIstek * AG_KATI) && hizSiniri(kim.kim, config.dakikalikIstek))) return json(res, 429, { hata: __('Çok hızlı istek gönderiyorsun. Bir dakika sonra tekrar dene.') });
    if (!yuk && !kim.cerezli && path === '/api/durum') res.setHeader('Set-Cookie', cerezYaz(tuz, { guvenli: config.appUrl.startsWith('https:') }));
    // Arayüz dili: "?dil=en" (durum) ya da gövdede "dil" (oturum). Başka her değer Türkçe sayılır.
    if (path === '/api/durum' && req.method === 'GET') return json(res, 200, durum(kim, new URL(req.url, 'http://x').searchParams.get('dil')));
    if (req.method !== 'POST') return json(res, 405, { hata: __('Yöntem desteklenmiyor.') });
    // Yazma istekleri yalnızca uygulamanın kendi sayfasından kabul edilir (başka sitelerin ziyaretçi adına oturum açmasını önler).
    const origin = req.headers.origin;
    if (origin && origin !== new URL(config.appUrl).origin) return json(res, 403, { hata: __('İstek kaynağı reddedildi.') });
    const govde = await readJson(req);
    if (path === '/api/oturum') return json(res, 200, servis.baslat({ senaryoId: govde.senaryoId, kanal: 'web', ziyaretci: kim, oynananlar: govde.oynananVaryantlar, dil: govde.dil }));
    if (path === '/api/oturum/devam') return json(res, 200, servis.devam({ oturumId: govde.oturumId }));
    if (path === '/api/oturum/soru') return json(res, 200, await servis.soruSor({ oturumId: govde.oturumId, soru: govde.soru, istekNo: govde.istekNo }));
    if (path === '/api/oturum/degerlendir') return json(res, 200, await servis.degerlendir({ oturumId: govde.oturumId, tahmin: govde.tahmin }));
    return json(res, 404, { hata: __('Bulunamadı.') });
  }

  /** /mcp kimliği: "Authorization: Bearer <anahtar>" ya da adresin sonunda /mcp/<anahtar>. */
  function mcpYetkili(req, path) {
    return !!anahtarBul(sunulanAnahtar(req, path), mcpAnahtarlari);
  }

  async function handle(req, res) {
    basliklar(res);
    let path, surum;
    try {
      const adres = new URL(req.url, 'http://x');
      path = decodeURIComponent(adres.pathname);
      surum = adres.searchParams.get('v');
    } catch {
      return json(res, 400, { hata: __('Geçersiz adres.') });
    }
    try {
      if (path === '/healthz') return json(res, 200, { ok: true });

      if (path === '/mcp' || path.startsWith('/mcp/')) {
        if (!mcp) return json(res, 404, { hata: 'MCP kapısı bu kurulumda kapalı.' });
        if (!mcpYetkili(req, path)) return json(res, 401, { hata: 'Geçerli bir MCP erişim anahtarı gerekli.' });
        // Durumsuz (stateless) çalışır: yalnızca POST.
        if (req.method !== 'POST') {
          res.setHeader('Allow', 'POST');
          return json(res, 405, { hata: __('Yöntem desteklenmiyor.') });
        }
        return await mcp.handle(req, res, await readJson(req));
      }

      if (path.startsWith('/api/')) return await api(req, res, path);

      if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { hata: __('Yöntem desteklenmiyor.') });
      const dosya = dosyalar.get(path === '/' ? '/index.html' : path);
      if (!dosya) return json(res, 404, { hata: __('Bulunamadı.') });
      res.statusCode = 200;
      res.setHeader('Content-Type', dosya.tur);
      // HTML her seferinde doğrulanır; parmak izi tutan istek bir yıl, izsiz istek 5 dakika önbellekte kalır.
      res.setHeader('Cache-Control', dosya.tur.startsWith('text/html') ? 'no-cache'
        : surum && surum === dosya.iz ? 'public, max-age=31536000, immutable' : 'public, max-age=300');
      return statikGonder(req, res, path === '/' ? '/index.html' : path, dosya.icerik);
    } catch (err) {
      if (res.headersSent) return res.end();
      if (err instanceof KuralHatasi) {
        if (err.kod === 'buyuk_kes') { res.setHeader('Connection', 'close'); return json(res, 413, { hata: err.message, kod: 'kural' }); }
        return json(res, err.durum, { hata: err.message, kod: err.kod });
      }
      if (err instanceof ModelHatasi && KAPALI_MESAJI[err.kod]) return json(res, 503, { hata: err.message, kod: 'kapali' });
      if (err instanceof ModelHatasi) {
        log(`Model hatası: ${err.message}`);
        return json(res, 502, { hata: __('Yapay zekâ servisi şu an cevap vermiyor. Birkaç saniye sonra tekrar dene; soru hakkın düşmedi.'), kod: 'model' });
      }
      log(`Beklenmeyen hata: ${err?.stack || err}`);
      return json(res, 500, { hata: __('İstek işlenemedi.') });
    }
  }

  /** Saatlik bakım: süresi dolan oturumlar, eski ziyaretçi sayaçları, hız sınırı kayıtları. */
  function bakim() {
    servis.supur();
    store.temizle(istanbulGunu(simdi() - 2 * 86400e3));
    for (const [kim, k] of istekler) if (simdi() - k.baslangic > 60_000) istekler.delete(kim);
  }

  // İstek dili: arayüz İngilizcede X-Dil: en gönderir; yazma isteği Türkçe çalışır, ileti ekranda __d() ile çevrilir.
  // Oturum yanıtının senaryo ve yapay zekâ dili ayrıca gövdedeki "dil" alanıyla seçilir (değişmedi).
  return { handle: (req, res) => dilleCalistir(req, () => handle(req, res)), bakim, servis, krediKontrol };
}
