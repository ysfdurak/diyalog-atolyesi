// Değerlendirme sürümü (denetim GH-035): aynı cevap farklı tarihte farklı puan alırsa nedeni izlenebilsin.
// Sürüm = değerlendirici model adı + değerlendirici istemin ve aracının özeti + rubrik (boyut ve ağırlıklar).
// İstem, araç ya da rubrik değişince özet değişir; tests/cekirdek.test.js onaylı özeti degerlendirme/surum.json ile
// karşılaştırır: uzman setiyle yeniden karşılaştırma yapılıp dosya güncellenmeden değişiklik birleştirilemez.
import { createHash } from 'node:crypto';
import { DEGERLENDIRICI_ISTEMI, DEGERLENDIRICI_ARACI, DEGERLENDIRICI_ISTEMI_EN, DEGERLENDIRICI_ARACI_EN } from './istemler.js';
import { BOYUTLAR } from './puanlama.js';

const ozet = (v) => createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex').slice(0, 12);

/** İstem + araç + rubrik özeti (modelden bağımsız). */
export const ICERIK_OZETI = ozet([DEGERLENDIRICI_ISTEMI, DEGERLENDIRICI_ARACI, BOYUTLAR.map((b) => [b.anahtar, b.agirlik])]);

/** İngilizce değerlendiricinin özeti (beta; uzman setiyle doğrulanmadı, surum.json'a bağlı değil). */
export const ICERIK_OZETI_EN = ozet([DEGERLENDIRICI_ISTEMI_EN, DEGERLENDIRICI_ARACI_EN, BOYUTLAR.map((b) => [b.anahtar, b.agirlik])]);

/** Rapora ve oturum kaydına yazılan sürüm etiketi. İngilizce oturumda içerik özeti "en-" ile başlar. */
export function degerlendirmeSurumu(modelAdi, dil = 'tr') {
  return { model: modelAdi || 'bilinmiyor', icerik: dil === 'en' ? `en-${ICERIK_OZETI_EN}` : ICERIK_OZETI };
}
