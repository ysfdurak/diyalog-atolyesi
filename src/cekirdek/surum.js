// Değerlendirme sürümü (denetim GH-035): aynı cevap farklı tarihte farklı puan alırsa nedeni izlenebilsin.
// Sürüm = değerlendirici model adı + değerlendirici istemin ve aracının özeti + rubrik (boyut ve ağırlıklar).
// İstem, araç ya da rubrik değişince özet değişir; tests/cekirdek.test.js onaylı özeti degerlendirme/surum.json ile
// karşılaştırır: uzman setiyle yeniden karşılaştırma yapılıp dosya güncellenmeden değişiklik birleştirilemez.
import { createHash } from 'node:crypto';
import { DEGERLENDIRICI_ISTEMI, DEGERLENDIRICI_ARACI, DEGERLENDIRICI_ISTEMI_EN, DEGERLENDIRICI_ARACI_EN, DEGERLENDIRICI_ISTEMI_EN_TAM, DEGERLENDIRICI_ARACI_EN_TAM } from './istemler.js';
import { BOYUTLAR } from './puanlama.js';

const ozet = (v) => createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex').slice(0, 12);

/** İstem + araç + rubrik özeti (modelden bağımsız). */
export const ICERIK_OZETI = ozet([DEGERLENDIRICI_ISTEMI, DEGERLENDIRICI_ARACI, BOYUTLAR.map((b) => [b.anahtar, b.agirlik])]);

/** İngilizce değerlendiricinin özeti (beta; uzman setiyle doğrulanmadı, surum.json'a bağlı değil). */
export const ICERIK_OZETI_EN = ozet([DEGERLENDIRICI_ISTEMI_EN, DEGERLENDIRICI_ARACI_EN, BOYUTLAR.map((b) => [b.anahtar, b.agirlik])]);

/** Tam İngilizce senaryonun değerlendirici özeti (çeviri istemeyen istem). */
export const ICERIK_OZETI_EN_TAM = ozet([DEGERLENDIRICI_ISTEMI_EN_TAM, DEGERLENDIRICI_ARACI_EN_TAM, BOYUTLAR.map((b) => [b.anahtar, b.agirlik])]);

/**
 * Rapora ve oturum kaydına yazılan sürüm etiketi. İngilizce oturumda içerik özeti "en-" ile başlar;
 * tam İngilizce senaryoda "en-tam-" ile (iki istem farklı olduğu için puanlar ayrı izlenir).
 */
export function degerlendirmeSurumu(modelAdi, dil = 'tr', tamEn = false) {
  const icerik = dil !== 'en' ? ICERIK_OZETI : tamEn ? `en-tam-${ICERIK_OZETI_EN_TAM}` : `en-${ICERIK_OZETI_EN}`;
  return { model: modelAdi || 'bilinmiyor', icerik };
}
