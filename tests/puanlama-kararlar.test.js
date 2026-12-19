// 19 Aralık 2026 kullanıcı kararları (puanlama):
//  1) Aynı ya da yalnız harf/noktalama farkıyla tekrar eden soru "açık uçlu" sayımından düşer; raporda "zaten sormuştun" notu.
//  2) 3 sorudan az soran oturumda açık uçlu ve varsayımsız boyutları en çok 3/5 alır; yorumda "az soru" yazar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { senaryolariYukle, varyantCozumle } from '../src/cekirdek/senaryolar.js';
import { degerlendirmeyiDuzelt, puanla } from '../src/cekirdek/puanlama.js';
import { oturumServisi } from '../src/cekirdek/oturum.js';
import { sahteModel } from '../src/cekirdek/model.js';

const kok = join(dirname(fileURLToPath(import.meta.url)), '..');
const senaryolar = senaryolariYukle(join(kok, 'senaryolar'));
const depo = varyantCozumle(senaryolar.get('depo-verim-dususu'), 'v1');
const deg = (turler) => degerlendirmeyiDuzelt({ sorular: turler.map((tur, i) => ({ no: i + 1, tur, yonlendirici: false })) }, turler.length);
const boyut = (r, k) => r.boyutlar.find((b) => b.anahtar === k);

test('tekrar eden soru açık uçlu sayılmaz; hangi sorunun tekrarı olduğu döner', () => {
  const gecmis = [{ soru: 'Ne değişti?' }, { soru: 'ne değişti' }, { soru: 'Ne  DEĞİŞTİ ?!' }, { soru: 'Kim fark etti?' }, { soru: 'Ne zaman başladı?' }];
  const r = puanla({ senaryo: depo, acilanlar: [], degerlendirme: deg(['acik', 'acik', 'acik', 'acik', 'acik']), gecmis });
  assert.deepEqual(r.tekrarlar, { 2: 1, 3: 1 });
  assert.equal(boyut(r, 'acik').puan, 3, '5 sorudan 3 farklı açık uçlu: oran 0,6 → 3');
  assert.match(boyut(r, 'acik').yorum, /2 soru tekrar/);
  const tekrarsiz = puanla({ senaryo: depo, acilanlar: [], degerlendirme: deg(['acik', 'acik', 'acik']), gecmis: [{ soru: 'Ne değişti?' }, { soru: 'Kim fark etti?' }, { soru: 'Ne zaman?' }] });
  assert.deepEqual(tekrarsiz.tekrarlar, {}); assert.equal(boyut(tekrarsiz, 'acik').puan, 5);
});

test('az soru: 1 ya da 2 soruda açık uçlu ve varsayımsız en çok 3/5; 3 soruda tam puan alınabilir', () => {
  for (const n of [1, 2]) {
    const gecmis = Array.from({ length: n }, (_, i) => ({ soru: `Soru ${i} ne?` }));
    const r = puanla({ senaryo: depo, acilanlar: [], degerlendirme: deg(Array(n).fill('acik')), gecmis });
    assert.equal(boyut(r, 'acik').puan, 3, n + ' soru açık'); assert.equal(boyut(r, 'varsayimsiz').puan, 3, n + ' soru varsayımsız');
    assert.match(boyut(r, 'acik').yorum, /Az soru/); assert.match(boyut(r, 'varsayimsiz').yorum, /Az soru/);
  }
  const uc = puanla({ senaryo: depo, acilanlar: [], degerlendirme: deg(['acik', 'acik', 'acik']), gecmis: [{ soru: 'a ne?' }, { soru: 'b ne?' }, { soru: 'c ne?' }] });
  assert.equal(boyut(uc, 'acik').puan, 5); assert.doesNotMatch(boyut(uc, 'acik').yorum, /Az soru/);
});

test('oturum raporu: tekrar eden soru işaretli, tek soruluk oturum eskisi gibi yüksek puan almaz', async () => {
  const servis = oturumServisi({ varyantSec: (a) => a[0], senaryolar, model: sahteModel(), limit: () => ({ izin: true }) });
  const { oturumId } = servis.baslat({ senaryoId: 'depo-verim-dususu' });
  await servis.soruSor({ oturumId, soru: 'Ne değişti?' });
  await servis.soruSor({ oturumId, soru: 'ne değişti' });
  const rapor = await servis.degerlendir({ oturumId, tahmin: 'Vardiya değişimi' });
  assert.equal(rapor.sorular[1].tekrarNo, 1); assert.equal(rapor.sorular[0].tekrarNo, undefined);
  const s2 = oturumServisi({ varyantSec: (a) => a[0], senaryolar, model: sahteModel(), limit: () => ({ izin: true }) });
  const o2 = s2.baslat({ senaryoId: 'depo-verim-dususu' });
  await s2.soruSor({ oturumId: o2.oturumId, soru: 'Ne değişti?' });
  const r2 = await s2.degerlendir({ oturumId: o2.oturumId, tahmin: '' });
  assert.ok(r2.toplam <= 45, `tek soru + boş tahmin ${r2.toplam} (önce 52)`);
});
