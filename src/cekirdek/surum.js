// Değerlendirme sürümü (denetim GH-035): aynı cevap farklı tarihte farklı puan alırsa nedeni izlenebilsin.
// Sürüm = değerlendirici model adı + değerlendirici istemin ve aracının özeti + rubrik (boyut ve ağırlıklar).
// İstem, araç ya da rubrik değişince özet değişir; tests/cekirdek.test.js onaylı özeti degerlendirme/surum.json ile
// karşılaştırır: uzman setiyle yeniden karşılaştırma yapılıp dosya güncellenmeden değişiklik birleştirilemez.
import { createHash } from 'node:crypto';
import { DEGERLENDIRICI_ISTEMI, DEGERLENDIRICI_ARACI } from './istemler.js';
import { BOYUTLAR } from './puanlama.js';

const ozet = (v) => createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex').slice(0, 12);

/** İstem + araç + rubrik özeti (modelden bağımsız). */
export const ICERIK_OZETI = ozet([DEGERLENDIRICI_ISTEMI, DEGERLENDIRICI_ARACI, BOYUTLAR.map((b) => [b.anahtar, b.agirlik])]);

/** Rapora ve oturum kaydına yazılan sürüm etiketi. */
export function degerlendirmeSurumu(modelAdi) {
  return { model: modelAdi || 'bilinmiyor', icerik: ICERIK_OZETI };
}
