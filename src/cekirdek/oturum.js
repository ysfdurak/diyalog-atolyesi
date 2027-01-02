// Oturum servisi: uygulamanın çekirdeği. Web kapısı (server/app.js) ve MCP kapısı (server/mcp.js)
// yalnızca bu dosyadaki üç komutu çağırır: baslat → soruSor (en fazla soru hakkı kadar) → degerlendir.
// Kurallar (soru hakkı, uzunluk sınırı, kullanım limiti, puanlama) tek yerde durur; kapılar kural içermez.
//
// Oturumlar bellekte tutulur ve kısa ömürlüdür. Konuşma metni hiçbir yere kaydedilmez;
// oturum bitince yalnızca anonim özet (senaryo, soru sayısı, skor) istatistik için yazılır.
import '../../server/i18n.js';
import { randomBytes, randomInt } from 'node:crypto';
import { degerlendirmeyiDuzelt, puanla } from './puanlama.js';
import { herkeseAcik, varyantCozumle } from './senaryolar.js';
import { degerlendirmeSurumu } from './surum.js';
import { yaklasimNotu } from './yaklasim.js';

/** Kullanıcıya olduğu gibi gösterilebilen iş kuralı hatası. */
export class KuralHatasi extends Error {
  constructor(mesaj, { durum = 400, kod = 'kural' } = {}) {
    super(mesaj);
    this.durum = durum;
    this.kod = kod;
  }
}

export const SORU_UZUNLUGU = 300;
export const TAHMIN_UZUNLUGU = 500;
const OTURUM_OMRU_MS = 45 * 60_000;
const BITEN_OMRU_MS = 5 * 60_000; // biten oturumun raporu bu süre yeniden istenebilir
// Sınır doluyken boş (soru sorulmamış) oturum ancak bu kadar süre işlem görmediyse yer açmak için kapanır. Önceden
// en eski boş oturum hemen kapanıyordu: senaryoyu okuyan kişinin oturumu, ilk sorusunu yazarken başkası açınca
// siliniyor, sorusu "Oturum bulunamadı" (404) alıyordu (gece yük testi, 24 Aralık 2026).
const BOS_BEKLEME_MS = 3 * 60_000;
const AZAMI_ACIK_OTURUM = 500; // varsayılan; sunucu AZAMI_ACIK_OTURUM ayarıyla değiştirir

/** Değerlendiricinin "cevir" alanını güvenli hale getirir: yalnız senaryodaki kimlikler, sınırlı uzunluk. */
function cevirDuzelt(c, senaryo) {
  if (!c || typeof c !== 'object') return null;
  const kisa = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  const kimlikler = new Set(senaryo.gizli_bilgiler.map((b) => b.id));
  const bilgiler = {};
  for (const b of Array.isArray(c.bilgiler) ? c.bilgiler : []) {
    if (kimlikler.has(b?.id) && kisa(b.bilgi, 600)) bilgiler[b.id] = kisa(b.bilgi, 600);
  }
  const ideal = Array.isArray(c.ideal_sorular) ? c.ideal_sorular.map((q) => kisa(q, 300)).filter(Boolean) : [];
  return {
    kokNeden: kisa(c.kok_neden, 1200),
    bilgiler,
    // Sayı tutmuyorsa karışık (yarısı Türkçe) liste yerine Türkçe liste gösterilir.
    idealSorular: ideal.length === senaryo.ideal_sorular.length ? ideal : null,
  };
}

// Yalnız görünmez karakterden (sıfır genişlikli boşluk, yön işareti, boş Hangul/Braille) oluşan metin boş sayılır; görünür metnin
// içindekilere dokunulmaz (birleşik emoji bozulmasın).
const GORUNMEZ = /[\p{Cf}\p{Cc}\s\u115f\u1160\u2800\u3164\uffa0]/gu;
const temizle = (v, uzunluk) => (typeof v === 'string' && v.replace(GORUNMEZ, '') ? v.replace(/\s+/g, ' ').trim().slice(0, uzunluk + 1) : '');

/**
 * @param {object} o
 * @param {Map<string, object>} o.senaryolar
 * @param {Record<string, object>} [o.ingilizce]   senaryoların İngilizce özetleri (senaryolar-en/ozet.json)
 * @param {Map<string, object>} [o.ingilizceTam]   tam İngilizce senaryolar (ingilizceSenaryolariYukle); varsa İngilizce
 *   oturum bunu oynar ve değerlendirici çeviri yapmaz. Yoksa Türkçe içerik + "cevir" yoluna düşer.
 * @param {{karakter: Function, degerlendir: Function}} o.model
 * @param {(kanal: string, ziyaretci: any, dus: boolean) => {izin: boolean, mesaj?: string}} o.limit   oturum hakkı var mı; dus ise hak düşer
 * @param {(ozet: object) => void} [o.kaydet]   biten oturumun anonim özeti
 * @param {() => number} [o.simdi]
 * @param {(adaylar: string[]) => string} [o.varyantSec]   testlerde ve örnek üretiminde sabit seçim için
 */
export function oturumServisi({ senaryolar, ingilizce = {}, ingilizceTam = new Map(), model, limit, kaydet = () => {}, simdi = Date.now, log = () => {}, varyantSec = (a) => a[randomInt(a.length)], azamiAcik = AZAMI_ACIK_OTURUM }) {
  /** @type {Map<string, any>} */
  const oturumlar = new Map();

  // Biten oturum (rapor üretildi) yalnız raporun yeniden istenmesi için kısa süre tutulur; açık oturum sınırına
  // sayılmaz. Önceden 45 dk yer tutuyordu: sınır pratik yapan kişi sayısından çok önce doluyordu (yük testi, Aralık 2026).
  function supur() {
    const an = simdi();
    for (const [id, o] of oturumlar) {
      if (o.sonIslem < an - OTURUM_OMRU_MS || (o.durum === 'bitti' && o.sonIslem < an - BITEN_OMRU_MS)) oturumlar.delete(id);
    }
  }
  function acikSayisi() {
    let n = 0;
    for (const o of oturumlar.values()) if (o.durum !== 'bitti') n++;
    return n;
  }

  function bul(id) {
    const o = oturumlar.get(String(id || ''));
    if (!o || o.sonIslem < simdi() - OTURUM_OMRU_MS) {
      throw new KuralHatasi(__('Oturum bulunamadı ya da süresi doldu. Yeni bir oturum başlat.'), { durum: 404, kod: 'oturum-yok' });
    }
    return o;
  }

  /** Aynı oturumda iki istek aynı anda işlenmez (çift tıklama, yinelenen istek). */
  async function kilitle(o, is) {
    if (o.mesgul) throw new KuralHatasi(__('Önceki istek hâlâ işleniyor.'), { durum: 409, kod: 'mesgul' });
    o.mesgul = true;
    try {
      return await is();
    } finally {
      o.mesgul = false;
      o.sonIslem = simdi();
    }
  }

  const dilSec = (dil) => (dil === 'en' ? 'en' : 'tr');
  const acik = (s, dil) => herkeseAcik(s, dil === 'en' ? ingilizce[s.id] : undefined);

  return {
    /** @param {string} [dil] 'en' ise başlık, açılış, rol ve ilk söz İngilizce döner */
    senaryoListesi: (dil) => [...senaryolar.values()].map((s) => acik(s, dilSec(dil))),

    /**
     * Yeni oturum. Kullanım limitine burada yalnız bakılır, hak ilk soruda düşer (soruSor): bir oturum en fazla (soru hakkı + 1) model çağrısı yapar.
     * Varyant: `oynananlar` (tarayıcının bildirdiği, bu kişinin daha önce oynadığı varyant kimlikleri) dışındakilerden
     * rastgele seçilir; hepsi oynandıysa tümü arasından. Hangi varyantın seçildiği rapora kadar söylenmez.
     */
    baslat({ senaryoId, kanal = 'web', ziyaretci = '', oynananlar = [], dil }) {
      const senaryo = senaryolar.get(String(senaryoId || ''));
      if (!senaryo) throw new KuralHatasi(__('Böyle bir senaryo yok.'), { durum: 404, kod: 'senaryo-yok' });
      supur();
      // Yer yoksa önce hiç soru sorulmamış ve BOS_BEKLEME_MS'dir işlem görmeyen en uzun bekleyen oturum kapanır: hak ilk
      // soruda düştüğü için boş oturum açmak bedavadır, terk edilmiş boş oturumlar soru soran kişilere yer bırakmazlık
      // edemez; ama senaryoyu henüz okuyan kişinin oturumu elinden alınmaz.
      if (acikSayisi() >= azamiAcik) {
        const esik = simdi() - BOS_BEKLEME_MS;
        let bos = null;
        for (const o of oturumlar.values()) {
          if (o.durum === 'bitti' || o.hakDustu || o.mesgul || o.sonIslem > esik) continue;
          if (!bos || o.sonIslem < bos.sonIslem) bos = o;
        }
        if (bos) oturumlar.delete(bos.id);
      }
      if (acikSayisi() >= azamiAcik) {
        throw new KuralHatasi(__('Şu an çok fazla açık oturum var. Birkaç dakika sonra tekrar dene.'), { durum: 503, kod: 'yogun' });
      }
      const hak = limit(kanal, ziyaretci, false);
      if (!hak.izin) throw new KuralHatasi(hak.mesaj, { durum: 429, kod: 'limit' });
      const tumu = senaryo.varyantlar.map((v) => v.id);
      const oynanan = new Set(Array.isArray(oynananlar) ? oynananlar.slice(0, 50).map(String) : []);
      const adaylar = tumu.filter((id) => !oynanan.has(id));
      const secilen = varyantSec(adaylar.length ? adaylar : tumu);
      const d = dilSec(dil);
      const kaynak = (d === 'en' && ingilizceTam.get(senaryo.id)) || senaryo;
      const o = {
        id: randomBytes(18).toString('base64url'),
        senaryo: varyantCozumle(kaynak, secilen), kanal, ziyaretci, hakDustu: false, dil: d, gecmis: [], yanitlar: new Map(), acilanlar: [], durum: 'soru', rapor: null, mesgul: false,
        baslangic: simdi(), sonIslem: simdi(),
      };
      oturumlar.set(o.id, o);
      return { oturumId: o.id, senaryo: acik(senaryo, o.dil), kalanSoru: senaryo.soru_hakki };
    },

    /** Sayfa yenilenince (telefon sekmeyi yeniden yükleyince) konuşmayı geri verir. Oturum kimliğini bilen tarayıcı ister;
     *  gizli bilgi dönmez. Oturum bitmişse rapor döner: değerlendirme sürerken yenilenen sayfa raporu kaybetmez. */
    devam({ oturumId }) {
      const o = bul(oturumId);
      return {
        senaryo: acik(senaryolar.get(o.senaryo.id), o.dil), dil: o.dil, hakDustu: o.hakDustu,
        kalanSoru: o.senaryo.soru_hakki - o.gecmis.length,
        mesajlar: o.gecmis.flatMap((t) => [{ kim: 'ben', metin: t.soru }, { kim: 'karakter', metin: t.cevap }]),
        rapor: o.rapor,
      };
    },

    /** Karaktere bir soru sorar. Cevap ve kalan soru hakkı döner; hangi bilgilerin açıldığı oyun sırasında söylenmez.
     *  `istekNo` tarayıcının soruya verdiği kimliktir: yanıt yolda kaybolup aynı soru yeniden gönderilirse hak düşmez, ilk
     *  cevap döner (ilki hâlâ işleniyorsa onun sonucu beklenir). Kimlik göndermeyen istemci (eski sayfa, MCP) etkilenmez. */
    soruSor({ oturumId, soru, istekNo }) {
      const o = bul(oturumId);
      const no = typeof istekNo === 'string' && istekNo.length <= 64 ? istekNo : '';
      const onceki = no && o.yanitlar.get(no);
      if (onceki) return onceki;
      const yanit = kilitle(o, async () => {
        if (o.durum !== 'soru') throw new KuralHatasi(__('Bu oturumda soru aşaması bitti.'), { kod: 'asama' });
        const metin = temizle(soru, SORU_UZUNLUGU);
        if (!metin) throw new KuralHatasi(__('Soru boş olamaz.'));
        if (metin.length > SORU_UZUNLUGU) throw new KuralHatasi(__('Soru en fazla {0} karakter olabilir.', [SORU_UZUNLUGU]));
        if (o.gecmis.length >= o.senaryo.soru_hakki) throw new KuralHatasi(__('Soru hakkın bitti. Kök neden tahminini yaz.'), { kod: 'hak-bitti' });

        // Hak model çağrısından önce ve oturum başına bir kez düşer: önceden açılmış çok oturumla sınır aşılamaz.
        // Model hata verirse aynı oturumda yeniden sormak yeni hak istemez.
        if (!o.hakDustu) {
          const hak = limit(o.kanal, o.ziyaretci, true);
          if (!hak.izin) throw new KuralHatasi(hak.mesaj, { durum: 429, kod: 'limit' });
          o.hakDustu = true;
        }
        const yanit = await model.karakter({ senaryo: o.senaryo, gecmis: o.gecmis, soru: metin, acilanlar: o.acilanlar, dil: o.dil });
        const cevap = temizle(yanit?.cevap, 800) || '…';
        // Model yalnızca senaryoda tanımlı kimlikleri açabilir; tanımadığı kimlik yok sayılır.
        const gecerli = new Set(o.senaryo.gizli_bilgiler.map((b) => b.id));
        for (const id of Array.isArray(yanit?.acilan) ? yanit.acilan : []) {
          if (gecerli.has(id) && !o.acilanlar.includes(id)) o.acilanlar.push(id);
        }
        o.gecmis.push({ soru: metin, cevap });
        const kalanSoru = o.senaryo.soru_hakki - o.gecmis.length;
        return { cevap, kalanSoru, soruNo: o.gecmis.length };
      });
      if (no) {
        o.yanitlar.set(no, yanit);
        yanit.catch(() => o.yanitlar.delete(no)); // hata verdiyse hak düşmedi: aynı soru yeniden denenebilir
      }
      return yanit;
    },

    /** Oturumu bitirir: kök neden tahminini alır, değerlendirir ve raporu döner. Aynı oturum için rapor bir kez üretilir. */
    degerlendir({ oturumId, tahmin }) {
      const o = bul(oturumId);
      return kilitle(o, async () => {
        if (o.rapor) return o.rapor;
        if (!o.gecmis.length) throw new KuralHatasi(__('Değerlendirme için en az bir soru sormalısın.'));
        const metin = temizle(tahmin, TAHMIN_UZUNLUGU);
        if (metin.length > TAHMIN_UZUNLUGU) throw new KuralHatasi(__('Tahmin en fazla {0} karakter olabilir.', [TAHMIN_UZUNLUGU]));

        const ham = await model.degerlendir({ senaryo: o.senaryo, gecmis: o.gecmis, acilanlar: o.acilanlar, tahmin: metin, dil: o.dil });
        const degerlendirme = degerlendirmeyiDuzelt(ham, o.gecmis.length);
        const skor = puanla({ senaryo: o.senaryo, acilanlar: o.acilanlar, degerlendirme, gecmis: o.gecmis, tahmin: metin });
        // Tam İngilizce senaryoda metinler zaten İngilizce. Yalnız İngilizce dosyası olmayan senaryoda
        // senaryodan gelen metinlerin İngilizcesi değerlendiricinin "cevir" alanından gelir; eksik alan Türkçe kalır.
        const cv = o.dil === 'en' && o.senaryo.icerik_dili !== 'en' ? cevirDuzelt(ham?.cevir, o.senaryo) : null;
        const bilgi = (b) => ({ bilgi: cv?.bilgiler[b.id] || b.bilgi, onem: b.onem });
        o.rapor = {
          dil: o.dil,
          senaryo: { id: o.senaryo.id, baslik: (o.dil === 'en' && ingilizce[o.senaryo.id]?.baslik) || o.senaryo.baslik, karakterAdi: (o.dil === 'en' && ingilizce[o.senaryo.id]?.karakter_ad) || o.senaryo.karakter.ad, varyant: o.senaryo.varyant, varyantNo: o.senaryo.varyantNo, varyantSayisi: o.senaryo.varyantSayisi },
          toplam: skor.toplam,
          boyutlar: skor.boyutlar,
          ozet: degerlendirme.ozet,
          sorular: o.gecmis.map((t, i) => ({ ...degerlendirme.sorular[i], soru: t.soru, cevap: t.cevap, ...(skor.tekrarlar[i + 1] ? { tekrarNo: skor.tekrarlar[i + 1] } : {}) })),
          tahmin: metin,
          kokNeden: cv?.kokNeden || o.senaryo.kok_neden,
          acilanlar: o.senaryo.gizli_bilgiler.filter((b) => o.acilanlar.includes(b.id)).map(bilgi),
          kacirilanlar: o.senaryo.gizli_bilgiler.filter((b) => !o.acilanlar.includes(b.id)).map(bilgi),
          idealSorular: cv?.idealSorular || o.senaryo.ideal_sorular,
          // Senaryodaki pratik mevzuata aykırıysa doğru kural ve kaynağı (senaryolar.js → mevzuat_notu). Puana girmez.
          mevzuatNotu: o.senaryo.mevzuat_notu ? { metin: o.senaryo.mevzuat_notu.metin, kaynak: o.senaryo.mevzuat_notu.kaynak } : null,
          // Ö-026: Ekip yönetimi senaryolarında gerekçe / soru davet / seçenek notu; puana girmez (yaklasim.js).
          yaklasim: yaklasimNotu({ senaryo: o.senaryo, gecmis: o.gecmis, dil: o.dil }),
          // GH-035: hangi model + istem + rubrikle puanlandı (sahte modelde model 'sahte').
          surum: degerlendirmeSurumu(model.degerlendiriciModeli || model.ad, o.dil, o.senaryo.icerik_dili === 'en'),
        };
        o.durum = 'bitti';
        try {
          kaydet({ senaryo: o.senaryo.id, varyant: o.senaryo.varyant, surum: `${o.rapor.surum.model}@${o.rapor.surum.icerik}`, kanal: o.kanal, soruSayisi: o.gecmis.length, toplam: skor.toplam, kritikAcilan: skor.kritikAcilan, sureSn: Math.round((simdi() - o.baslangic) / 1000) });
        } catch (err) {
          log(`Oturum özeti kaydedilemedi: ${err.message}`);
        }
        return o.rapor;
      });
    },

    supur,
    acikOturumSayisi: acikSayisi,
  };
}
