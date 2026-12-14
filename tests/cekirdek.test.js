// Çekirdek testleri: senaryo doğrulama, puanlama, oturum kuralları (sahte modelle), Anthropic çağrısı (sahte fetch ile).
import test from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { EN_ALANLARI, gununSenaryosu, herkeseAcik, ingilizceOzetYukle, ingilizceSenaryolariYukle, senaryoDogrula, senaryolariYukle, varyantCozumle } from '../src/cekirdek/senaryolar.js';
import { BOYUTLAR, degerlendirmeyiDuzelt, orandanPuana, puanla } from '../src/cekirdek/puanlama.js';
import { KuralHatasi, oturumServisi } from '../src/cekirdek/oturum.js';
import { anthropicModel, ModelHatasi, sahteModel } from '../src/cekirdek/model.js';
import { DEGERLENDIRICI_ARACI, DEGERLENDIRICI_ARACI_EN, DEGERLENDIRICI_ARACI_EN_TAM, DEGERLENDIRICI_ISTEMI, DEGERLENDIRICI_ISTEMI_EN, DEGERLENDIRICI_ISTEMI_EN_TAM, degerlendirmeMesaji, karakterIstemi } from '../src/cekirdek/istemler.js';
import { ICERIK_OZETI } from '../src/cekirdek/surum.js';

const kok = join(dirname(fileURLToPath(import.meta.url)), '..');
const senaryolar = senaryolariYukle(join(kok, 'senaryolar'));
const depoTemel = senaryolar.get('depo-verim-dususu');
const depo = varyantCozumle(depoTemel, 'v1');
const serbest = () => ({ izin: true });
const ilkVaryant = (a) => a[0]; // testlerde varyant seçimi sabit: adaylardan ilki

test('senaryolar: tüm senaryolar geçerli, alan dağılımı ve ağırlıklar 100 ediyor', () => {
  assert.equal(senaryolar.size, readdirSync(join(kok, 'senaryolar')).filter((f) => f.endsWith('.json')).length);
  const alanlar = {};
  for (const s of senaryolar.values()) alanlar[s.alan] = (alanlar[s.alan] || 0) + 1;
  // Her alanda en az altı senaryo olsun: tek senaryolu alan filtrede boş görünür
  for (const [alan, n] of Object.entries(alanlar)) assert.ok(n >= 6, `${alan}: ${n}`);
  // Her senaryo üç kök nedenli
  for (const [id, s] of senaryolar) assert.equal(s.varyantlar.length, 3, id);
  for (const s of senaryolar.values()) for (const v of s.varyantlar) assert.equal(v.gizli_bilgiler.filter((b) => b.onem === 'kritik').length, 3, `${s.id}/${v.id}`);
  assert.equal(depoTemel.varyantlar.length, 3);
  for (const s of senaryolar.values()) assert.deepEqual(senaryoDogrula(s), []);
  assert.equal(BOYUTLAR.reduce((t, b) => t + b.agirlik, 0), 100);
});

test('senaryolar: oyuncuya giden veride gizli bilgi ve kök neden yok', () => {
  const acik = JSON.stringify(herkeseAcik(depoTemel));
  for (const v of depoTemel.varyantlar) {
    assert.ok(!acik.includes(v.kok_neden));
    for (const b of v.gizli_bilgiler) assert.ok(!acik.includes(b.bilgi), b.id);
  }
  assert.ok(!('gizli_bilgiler' in herkeseAcik(depoTemel)));
  assert.deepEqual(herkeseAcik(depoTemel).varyantlar, ['v1', 'v2', 'v3']);
});

test('senaryolar: hatalı senaryo nedenleriyle reddedilir', () => {
  const h = senaryoDogrula({ ...depo, id: 'Geçersiz Kimlik', soru_hakki: 0, gizli_bilgiler: [{ id: 'x', onem: 'destek', bilgi: 'b', acilma_kosulu: 'k' }] });
  assert.ok(h.some((x) => x.includes('"id"')));
  assert.ok(h.some((x) => x.includes('soru_hakki')));
  assert.ok(h.some((x) => x.includes('kritik')));
});

test('senaryolar: günün senaryosu gün içinde sabit, günler arasında dönüyor', () => {
  assert.equal(gununSenaryosu(senaryolar, '2026-11-16').id, gununSenaryosu(senaryolar, '2026-11-16').id);
  const alti = new Set(['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21'].map((g) => gununSenaryosu(senaryolar, g).id));
  assert.equal(alti.size, 6);
});

test('senaryolar: günün senaryosu sektörleri sırayla döndürüyor', () => {
  const sektorSayisi = new Set([...senaryolar.values()].map((s) => s.sektor || 'Depo ve lojistik')).size;
  const gunler = Array.from({ length: sektorSayisi }, (_, i) => new Date(Date.UTC(2026, 10, 16 + i)).toISOString().slice(0, 10));
  const sektorler = new Set(gunler.map((g) => gununSenaryosu(senaryolar, g).sektor || 'Depo ve lojistik'));
  assert.equal(sektorler.size, sektorSayisi, 'ardışık günlerde her sektör bir kez gelmeli');
  // aynı sektör bir tur sonra başka bir senaryoyla gelir
  const ilk = gununSenaryosu(senaryolar, gunler[0]);
  const birTurSonra = gununSenaryosu(senaryolar, new Date(Date.UTC(2026, 10, 16 + sektorSayisi)).toISOString().slice(0, 10));
  assert.equal(birTurSonra.sektor, ilk.sektor);
  assert.notEqual(birTurSonra.id, ilk.id);
});

test('puanlama: oran 1-5 aralığına çevrilir', () => {
  assert.deepEqual([0, 0.5, 1, 2, -1].map(orandanPuana), [1, 3, 5, 5, 1]);
});

test('puanlama: kusursuz oturum 100, en kötü oturum 20 alır', () => {
  const iyi = degerlendirmeyiDuzelt({
    sorular: [1, 2, 3].map((no) => ({ no, tur: 'acik', yonlendirici: false, not: '', daha_iyi: '' })),
    derinlesme: { puan: 5, yorum: '' }, sonuc: { puan: 5, yorum: '' }, ozet: '',
  }, 3);
  assert.equal(puanla({ senaryo: depo, acilanlar: ['adresleme', 'gecici-personel', 'el-terminali'], degerlendirme: iyi }).toplam, 100);
  const kotu = degerlendirmeyiDuzelt({
    sorular: [1, 2].map((no) => ({ no, tur: 'kapali', yonlendirici: true })),
    derinlesme: { puan: 1 }, sonuc: { puan: 1 },
  }, 2);
  assert.equal(puanla({ senaryo: depo, acilanlar: ['adres-hatasi'], degerlendirme: kotu }).toplam, 20);
});

test('puanlama: destek bilgisi keşif puanını etkilemez, kritiklerin oranı belirler', () => {
  const d = degerlendirmeyiDuzelt({ sorular: [{ no: 1, tur: 'acik', yonlendirici: false }], derinlesme: { puan: 3 }, sonuc: { puan: 3 } }, 1);
  const skor = puanla({ senaryo: depo, acilanlar: ['adresleme', 'adres-hatasi'], degerlendirme: d });
  assert.equal(skor.kritikAcilan, 1);
  assert.equal(skor.boyutlar.find((b) => b.anahtar === 'kesif').puan, 2); // 1/3 → 1 + round(1.33) = 2
});

test('puanlama: bozuk model çıktısı güvenli varsayılanlara çekilir', () => {
  const d = degerlendirmeyiDuzelt({ sorular: 'yok', derinlesme: { puan: 99 }, sonuc: { puan: 'abc' } }, 2);
  assert.equal(d.sorular.length, 2);
  assert.deepEqual(d.sorular.map((s) => s.tur), ['kapali', 'kapali']);
  assert.equal(d.derinlesme.puan, 5);
  assert.equal(d.sonuc.puan, 3);
  assert.equal(degerlendirmeyiDuzelt(null, 1).sorular.length, 1);
});

test('oturum: baştan sona akış, gizli bilgi yalnızca raporda görünür', async () => {
  const kayitlar = [];
  const servis = oturumServisi({ varyantSec: ilkVaryant, senaryolar, model: sahteModel(), limit: serbest, kaydet: (o) => kayitlar.push(o) });
  const b = servis.baslat({ senaryoId: 'depo-verim-dususu' });
  assert.equal(b.kalanSoru, 5);
  const c1 = await servis.soruSor({ oturumId: b.oturumId, soru: 'Verim düşmeden önce süreçte ne değişti?' });
  assert.match(c1.cevap, /adresleme/);
  assert.equal(c1.kalanSoru, 4);
  assert.deepEqual(Object.keys(c1).sort(), ['cevap', 'kalanSoru', 'soruNo']); // açılan bilgi kimliği oyun sırasında dönmez
  const c2 = await servis.soruSor({ oturumId: b.oturumId, soru: 'Ekip isteksiz mi?' });
  assert.ok(!/geçici/.test(c2.cevap));
  const rapor = await servis.degerlendir({ oturumId: b.oturumId, tahmin: 'Adresleme değişti, gece ekibine eğitim verilmedi.' });
  assert.equal(rapor.sorular.length, 2);
  assert.equal(rapor.sorular[0].tur, 'acik');
  assert.equal(rapor.sorular[1].yonlendirici, true);
  assert.equal(rapor.acilanlar.length, 1);
  assert.equal(rapor.kacirilanlar.length, 3);
  assert.equal(rapor.kokNeden, depo.kok_neden);
  assert.ok(rapor.toplam > 20 && rapor.toplam < 100);
  assert.deepEqual(kayitlar.map((k) => [k.senaryo, k.soruSayisi, k.toplam]), [['depo-verim-dususu', 2, rapor.toplam]]);
  assert.equal(rapor.surum.model, 'sahte', 'GH-035: rapor hangi modelle puanlandığını taşır');
  assert.match(kayitlar[0].surum, /^sahte@[0-9a-f]{12}$/, 'oturum kaydında model@istem-özeti');
  // Rapor bir kez üretilir; ikinci çağrı aynısını döner, model yeniden çağrılmaz
  assert.equal(await servis.degerlendir({ oturumId: b.oturumId, tahmin: 'başka' }), rapor);
  await assert.rejects(servis.soruSor({ oturumId: b.oturumId, soru: 'Bir soru daha?' }), /soru aşaması bitti/);
});

test('oturum: soru hakkı, uzunluk, boş soru ve bilinmeyen oturum kuralları', async () => {
  const servis = oturumServisi({ varyantSec: ilkVaryant, senaryolar, model: sahteModel(), limit: serbest });
  const { oturumId } = servis.baslat({ senaryoId: 'geciken-teslimler' });
  await assert.rejects(servis.degerlendir({ oturumId, tahmin: 'x' }), /en az bir soru/);
  await assert.rejects(servis.soruSor({ oturumId, soru: '   ' }), /boş olamaz/);
  await assert.rejects(servis.soruSor({ oturumId, soru: 'a'.repeat(301) }), /en fazla 300/);
  for (let i = 0; i < 5; i++) await servis.soruSor({ oturumId, soru: `Soru ${i}?` });
  await assert.rejects(servis.soruSor({ oturumId, soru: 'Altıncı?' }), /Soru hakkın bitti/);
  assert.throws(() => servis.soruSor({ oturumId: 'yok', soru: 'x' }), KuralHatasi);
  assert.throws(() => servis.baslat({ senaryoId: 'olmayan' }), /senaryo yok/);
});

test('oturum: limit doluysa oturum açılmaz, süresi dolan oturum silinir', async () => {
  let an = 1_000_000;
  const servis = oturumServisi({ varyantSec: ilkVaryant, senaryolar, model: sahteModel(), limit: () => ({ izin: false, mesaj: 'Hak doldu.' }), simdi: () => an });
  assert.throws(() => servis.baslat({ senaryoId: 'depo-verim-dususu' }), (e) => e.durum === 429 && e.message === 'Hak doldu.');
  const servis2 = oturumServisi({ varyantSec: ilkVaryant, senaryolar, model: sahteModel(), limit: serbest, simdi: () => an });
  const { oturumId } = servis2.baslat({ senaryoId: 'depo-verim-dususu' });
  an += 46 * 60_000;
  assert.throws(() => servis2.soruSor({ oturumId, soru: 'Ne değişti?' }), /süresi doldu/);
  servis2.supur();
  assert.equal(servis2.acikOturumSayisi(), 0);
});

test('oturum: model tanımsız kimlik açarsa yok sayılır; model hatasında soru hakkı düşmez', async () => {
  let hata = true;
  const model = {
    async karakter() {
      if (hata) throw new ModelHatasi('servis yok');
      return { cevap: 'Cevap.', acilan: ['uydurma', 'adresleme', 'adresleme'] };
    },
    async degerlendir() { return {}; },
  };
  const servis = oturumServisi({ varyantSec: ilkVaryant, senaryolar, model, limit: serbest });
  const { oturumId } = servis.baslat({ senaryoId: 'depo-verim-dususu' });
  await assert.rejects(servis.soruSor({ oturumId, soru: 'Ne değişti?' }), ModelHatasi);
  hata = false;
  const c = await servis.soruSor({ oturumId, soru: 'Ne değişti?' });
  assert.equal(c.kalanSoru, 4);
  const rapor = await servis.degerlendir({ oturumId, tahmin: '' });
  assert.equal(rapor.acilanlar.length, 1);
});

test('oturum: aynı oturumda eşzamanlı ikinci istek reddedilir', async () => {
  let birak;
  const model = { karakter: () => new Promise((r) => { birak = () => r({ cevap: 'Tamam.', acilan: [] }); }), degerlendir: async () => ({}) };
  const servis = oturumServisi({ varyantSec: ilkVaryant, senaryolar, model, limit: serbest });
  const { oturumId } = servis.baslat({ senaryoId: 'depo-verim-dususu' });
  const ilk = servis.soruSor({ oturumId, soru: 'Bir?' });
  await assert.rejects(servis.soruSor({ oturumId, soru: 'İki?' }), /hâlâ işleniyor/);
  birak();
  assert.equal((await ilk).kalanSoru, 4);
});

test('istem: karakter istemi gizli bilgileri ve kuralları içerir', () => {
  const istem = karakterIstemi(depo, ['adresleme']);
  assert.ok(istem.includes('kimlik: el-terminali'));
  assert.ok(istem.includes('şimdiye kadar söylediğin bilgiler: adresleme'));
  assert.ok(istem.includes('Karakterden asla çıkma'));
});

test('anthropic: istek biçimi, araç cevabının okunması ve kullanım kaydı', async () => {
  const istekler = [];
  const kullanim = [];
  const sahteFetch = async (url, o) => {
    istekler.push({ url, headers: o.headers, body: JSON.parse(o.body) });
    return { ok: true, status: 200, json: async () => ({ usage: { input_tokens: 900, output_tokens: 40 }, content: [{ type: 'tool_use', name: 'cevapla', input: { cevap: 'Yeni düzen geldi.', acilan_bilgiler: ['adresleme'] } }] }) };
  };
  const model = anthropicModel({ apiKey: 'test-anahtari', karakterModeli: 'model-a', degerlendiriciModeli: 'model-b', fetch: sahteFetch, kullanim: (k) => kullanim.push(k) });
  const y = await model.karakter({ senaryo: depo, gecmis: [{ soru: 'İlk?', cevap: 'İlk cevap.' }], soru: 'Ne değişti?', acilanlar: [] });
  assert.deepEqual(y, { cevap: 'Yeni düzen geldi.', acilan: ['adresleme'] });
  const { url, headers, body } = istekler[0];
  assert.equal(url, 'https://api.anthropic.com/v1/messages');
  assert.equal(headers['x-api-key'], 'test-anahtari');
  assert.equal(body.model, 'model-a');
  assert.deepEqual(body.tool_choice, { type: 'tool', name: 'cevapla' });
  assert.deepEqual(body.messages.map((m) => m.role), ['user', 'assistant', 'user']);
  assert.deepEqual(kullanim, [{ tur: 'karakter', model: 'model-a', girdi: 900, cikti: 40 }]);
});

test('anthropic: geçici hatada bir kez yeniden dener, kalıcı hatada ModelHatasi verir', async () => {
  let sayi = 0;
  const gecici = async () => (++sayi === 1
    ? { ok: false, status: 529 }
    : { ok: true, status: 200, json: async () => ({ content: [{ type: 'tool_use', name: 'raporla', input: { ozet: 'tamam' } }] }) });
  const m1 = anthropicModel({ apiKey: 'k', karakterModeli: 'a', degerlendiriciModeli: 'b', fetch: gecici });
  assert.equal((await m1.degerlendir({ senaryo: depo, gecmis: [{ soru: 's', cevap: 'c' }], acilanlar: [], tahmin: 't' })).ozet, 'tamam');
  assert.equal(sayi, 2);
  const m2 = anthropicModel({ apiKey: 'k', karakterModeli: 'a', degerlendiriciModeli: 'b', fetch: async () => ({ ok: false, status: 401 }) });
  await assert.rejects(m2.karakter({ senaryo: depo, gecmis: [], soru: 's', acilanlar: [] }), ModelHatasi);
  const m3 = anthropicModel({ apiKey: 'k', karakterModeli: 'a', degerlendiriciModeli: 'b', fetch: async () => ({ ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text: 'serbest metin' }] }) }) });
  await assert.rejects(m3.karakter({ senaryo: depo, gecmis: [], soru: 's', acilanlar: [] }), /beklenen biçimde/);
});

test('senaryolar: her varyantta iyi sorular kritik bilgiyi açar, suçlayıcı soru açmaz (sahte modelle)', async () => {
  for (const s of senaryolar.values()) {
    for (const { id: vid } of s.varyantlar) {
      const v = varyantCozumle(s, vid);
      const servis = oturumServisi({ varyantSec: () => vid, senaryolar, model: sahteModel(), limit: serbest });
      const { oturumId } = servis.baslat({ senaryoId: s.id });
      await servis.soruSor({ oturumId, soru: 'Ekip isteksiz, değil mi?' });
      for (const soru of v.ideal_sorular.slice(0, 4)) await servis.soruSor({ oturumId, soru });
      const rapor = await servis.degerlendir({ oturumId, tahmin: v.kok_neden });
      const ad = `${s.id}/${vid}`;
      assert.equal(rapor.senaryo.varyant, vid, ad);
      assert.equal(rapor.sorular[0].yonlendirici, true, ad);
      assert.ok(rapor.acilanlar.filter((b) => b.onem === 'kritik').length >= 2, `${ad}: ideal sorular en az iki kritik bilgiyi açmalı`);
      assert.equal(rapor.boyutlar.find((b) => b.anahtar === 'sonuc').puan, 5, ad);
    }
  }
});

test('varyant: doğrulama kuralları', () => {
  const { varyantlar, ...temel } = depoTemel;
  const v = varyantlar[0];
  assert.deepEqual(senaryoDogrula(depoTemel), []);
  assert.match(senaryoDogrula({ ...temel, varyantlar: [] }).join(' '), /boş olmayan bir liste/);
  assert.match(senaryoDogrula({ ...temel, kok_neden: 'üstte', varyantlar }).join(' '), /her varyantın içinde/);
  assert.match(senaryoDogrula({ ...temel, varyantlar: [v, { ...v }] }).join(' '), /yineleniyor: v1/);
  assert.match(senaryoDogrula({ ...temel, varyantlar: [{ ...v, id: 'V 2' }] }).join(' '), /"id" alanı olmalı/);
  assert.match(senaryoDogrula({ ...temel, varyantlar: [{ ...v, kok_neden: '' }] }).join(' '), /Varyant "v1": "kok_neden"/);
  // Eski biçim (varyantsız) tek varyant sayılır: gerçek dosyalar artık varyantlı, bu yüzden geçici klasörde denenir
  const gecici = mkdtempSync(join(tmpdir(), 'senaryo-'));
  writeFileSync(join(gecici, 'eski.json'), JSON.stringify({ ...temel, id: 'eski', ...v, id: 'eski' }));
  const eski = senaryolariYukle(gecici).get('eski');
  assert.deepEqual(eski.varyantlar.map((x) => x.id), ['v1']);
  assert.ok(!('gizli_bilgiler' in eski));
  assert.throws(() => varyantCozumle(eski, 'v9'), /varyantı yok/);
});

test('varyant: oynanmamış olandan seçilir, hepsi oynandıysa tümünden; ortak alanlar varyantta ezilebilir', async () => {
  const gorulen = [];
  const servis = oturumServisi({ varyantSec: (a) => { gorulen.push([...a]); return a[a.length - 1]; }, senaryolar, model: sahteModel(), limit: serbest });
  const b1 = servis.baslat({ senaryoId: 'depo-verim-dususu', oynananlar: ['v1'] });
  assert.ok(!('varyant' in b1.senaryo) && !JSON.stringify(b1).includes('kok_neden')); // seçilen varyant oyun sırasında söylenmez
  servis.baslat({ senaryoId: 'depo-verim-dususu', oynananlar: ['v1', 'v2', 'v3'] });
  servis.baslat({ senaryoId: 'depo-verim-dususu', oynananlar: 'bozuk' });
  assert.deepEqual(gorulen, [['v2', 'v3'], ['v1', 'v2', 'v3'], ['v1', 'v2', 'v3']]);
  await servis.soruSor({ oturumId: b1.oturumId, soru: 'Bu düşüş nasıl ölçülüyor?' });
  const rapor = await servis.degerlendir({ oturumId: b1.oturumId, tahmin: '' });
  assert.deepEqual([rapor.senaryo.varyant, rapor.senaryo.varyantNo, rapor.senaryo.varyantSayisi], ['v3', 3, 3]);
  assert.equal(rapor.idealSorular[1], 'Bu %18\'lik düşüş nasıl ölçülüyor?'); // v3'ün kendi soruları
  assert.equal(varyantCozumle(depoTemel, 'v2').ideal_sorular, depoTemel.ideal_sorular); // v2 ortak soruları kullanır
  assert.equal(varyantCozumle(depoTemel, 'v2').yaniltici_ipuclari, depoTemel.yaniltici_ipuclari);
});

// Dış inceleme (Kasım 2026): puanın kullanıcının kendi sorusundan dayanağı ve uzman setiyle karşılaştırma.
import { uzmanKarsilastir, kappa } from '../src/cekirdek/uzman.js';
import { readFileSync as okuDosya } from 'node:fs';

test('dayanak: soru metni oturum kaydından gelir, model uydurduğu numarayı ekleyemez', async () => {
  const { degerlendirmeyiDuzelt: duzelt, puanla: p } = await import('../src/cekirdek/puanlama.js');
  const gecmis = [{ soru: 'Gece ekibi isteksiz mi?', cevap: 'Olabilir.' }, { soru: 'Son üç haftada neler değişti?', cevap: 'Adresleme değişti.' }, { soru: 'Adresleme değişikliği nasıl anlatıldı?', cevap: 'Anlatılmadı.' }];
  const d = duzelt({ sorular: [{ no: 1, tur: 'kapali', yonlendirici: true }, { no: 2, tur: 'acik' }, { no: 3, tur: 'acik' }], derinlesme: { puan: 4, dayanak_sorular: [3, 9, 3, 'x'] }, sonuc: { puan: 5, dayanak: 'adresleme eğitimi' } }, 3);
  assert.deepEqual(d.derinlesme.dayanak, [3]);
  const senaryo = { gizli_bilgiler: [{ id: 'a', onem: 'kritik', bilgi: 'x' }] };
  const r = p({ senaryo, acilanlar: [], degerlendirme: d, gecmis, tahmin: 'Adresleme eğitimi gece verilmedi.' });
  const b = Object.fromEntries(r.boyutlar.map((x) => [x.anahtar, x]));
  assert.deepEqual(b.derinlesme.dayanak, [{ no: 3, soru: 'Adresleme değişikliği nasıl anlatıldı?', etiket: '' }]);
  assert.deepEqual(b.varsayimsiz.dayanak, [{ no: 1, soru: 'Gece ekibi isteksiz mi?', etiket: 'yönlendirici' }]);
  assert.deepEqual(b.acik.dayanak.map((x) => x.no), [1]);
  assert.deepEqual(b.sonuc.dayanak, [{ alinti: 'adresleme eğitimi' }], 'alıntı tahminde geçiyorsa olduğu gibi');
  assert.equal(b.derinlesme.kaynak, 'model'); assert.equal(b.acik.kaynak, 'kod');
  const uydurma = p({ senaryo, acilanlar: [], degerlendirme: duzelt({ sonuc: { puan: 5, dayanak: 'hiç yazılmamış cümle' } }, 3), gecmis, tahmin: 'Kısa tahmin.' });
  assert.deepEqual(uydurma.boyutlar.find((x) => x.anahtar === 'sonuc').dayanak, [{ alinti: 'Kısa tahmin.' }], 'tahminde olmayan alıntı yerine tahminin kendisi');
});

test('uzman seti: geçerli yapı ve karşılaştırma ölçüleri (sahte değerlendiriciyle)', async () => {
  const set = JSON.parse(okuDosya(new URL('../degerlendirme/uzman-seti.json', import.meta.url), 'utf8'));
  const { senaryolariYukle, varyantCozumle } = await import('../src/cekirdek/senaryolar.js');
  const S = senaryolariYukle(new URL('../senaryolar', import.meta.url).pathname);
  assert.ok(['taslak', 'onaylandi'].includes(set.durum));
  for (const o of set.ogeler) {
    const s = varyantCozumle(S.get(o.senaryo), o.varyant);
    assert.equal(o.uzman.sorular.length, o.gecmis.length, o.id);
    assert.ok(o.gecmis.length <= s.soru_hakki, o.id);
    assert.ok(o.acilanlar.every((id) => s.gizli_bilgiler.some((b) => b.id === id)), o.id);
    assert.ok([1, 2, 3, 4, 5].includes(o.uzman.derinlesme) && [1, 2, 3, 4, 5].includes(o.uzman.sonuc), o.id);
  }
  const { sahteModel: sahte } = await import('../src/cekirdek/model.js');
  const r = await uzmanKarsilastir(set.ogeler, (id, v) => varyantCozumle(S.get(id), v), (x) => sahte().degerlendir(x));
  assert.equal(r.ogeSayisi, set.ogeler.length);
  assert.ok(r.tur.uyum >= 0 && r.tur.uyum <= 1 && r.derinlesme.birFark !== null);
  assert.equal(kappa([true, false, true], [true, false, true]), 1);
  assert.equal(kappa(['a', 'a'], ['a', 'a']), 1);
  assert.ok(Math.abs(kappa(['a', 'b', 'a', 'b'], ['a', 'a', 'b', 'b'])) < 1e-12, 'şans düzeyinde uyum = 0');
});

test('senaryolar: sektör yazılmamışsa depo ve lojistik sayılır, herkese açık bilgide görünür', () => {
  const s = [...senaryolar.values()][0];
  assert.equal(herkeseAcik(s).sektor, s.sektor || 'Depo ve lojistik');
  assert.equal(herkeseAcik({ ...s, sektor: 'Bankacılık' }).sektor, 'Bankacılık');
});

test('GH-035 değerlendirme sürümü: istem/araç/rubrik değişikliği onaysız geçmez; rapor ve kayıt sürümü taşır', async () => {
  const { ICERIK_OZETI, degerlendirmeSurumu } = await import('../src/cekirdek/surum.js');
  const onay = JSON.parse((await import('node:fs')).readFileSync(new URL('../degerlendirme/surum.json', import.meta.url), 'utf8'));
  assert.equal(ICERIK_OZETI, onay.ozet, 'Değerlendirici istemi, aracı ya da rubrik değişti: uzman setiyle yeniden karşılaştırıp degerlendirme/surum.json\'u güncelle.');
  assert.deepEqual(degerlendirmeSurumu('claude-x'), { model: 'claude-x', icerik: ICERIK_OZETI });
});

test('oturum: biten oturum açık sınırına sayılmaz, raporu 5 dk yeniden alınır, sonra silinir', async () => {
  let an = 1_000_000;
  const servis = oturumServisi({ varyantSec: ilkVaryant, senaryolar, model: sahteModel(), limit: serbest, simdi: () => an });
  const { oturumId } = servis.baslat({ senaryoId: 'depo-verim-dususu' });
  await servis.soruSor({ oturumId, soru: 'Ne değişti?' });
  const rapor = await servis.degerlendir({ oturumId, tahmin: 'Vardiya değişimi' });
  assert.equal(servis.acikOturumSayisi(), 0, 'biten oturum yer tutmaz');
  an += 4 * 60_000;
  assert.deepEqual(await servis.degerlendir({ oturumId, tahmin: 'x' }), rapor, 'rapor kısa süre yeniden alınır');
  an += 6 * 60_000;
  servis.supur();
  assert.throws(() => servis.soruSor({ oturumId, soru: 'Ne?' }), /süresi doldu/);
});

test('oturum: açık oturum sınırı ayarlanabilir; dolunca 503 yoğun, biten oturum yer açar', async () => {
  const servis = oturumServisi({ varyantSec: ilkVaryant, senaryolar, model: sahteModel(), limit: serbest, azamiAcik: 2 });
  const a = servis.baslat({ senaryoId: 'depo-verim-dususu' });
  servis.baslat({ senaryoId: 'depo-verim-dususu' });
  assert.throws(() => servis.baslat({ senaryoId: 'depo-verim-dususu' }), (e) => e.durum === 503 && e.kod === 'yogun');
  await servis.soruSor({ oturumId: a.oturumId, soru: 'Ne değişti?' });
  await servis.degerlendir({ oturumId: a.oturumId, tahmin: 'Vardiya' });
  assert.ok(servis.baslat({ senaryoId: 'depo-verim-dususu' }).oturumId, 'biten oturumun yeri açıldı');
});

// --- İngilizce ----------------------------------------------------------------------------
const ingilizce = ingilizceOzetYukle(join(kok, 'senaryolar-en', 'ozet.json'));

test('ingilizce: her senaryonun İngilizce özeti eksiksiz; fazlalık yok', () => {
  for (const id of senaryolar.keys()) {
    const e = ingilizce[id];
    assert.ok(e, `senaryolar-en/ozet.json içinde "${id}" yok`);
    for (const alan of EN_ALANLARI) assert.ok(typeof e[alan] === 'string' && e[alan].trim(), `${id}.${alan} boş`);
    // Türkçe kalmış alan yakalansın: İngilizce metinde Türkçeye özgü harf olmaz (kişi adları hariç tutulur).
    const ad = senaryolar.get(id).karakter.ad;
    for (const alan of EN_ALANLARI) assert.ok(!/[ğışĞŞİ]/.test(e[alan].replaceAll(ad, '').replace(/\b[A-ZÇĞİÖŞÜ][a-zçğıöşü]+\b/g, '')), `${id}.${alan} Türkçe görünüyor`);
  }
  for (const id of Object.keys(ingilizce)) assert.ok(senaryolar.has(id), `fazla kayıt: ${id}`);
});

test('ingilizce: liste ve oturum İngilizce alanları döner, gizli bilgi sızmaz; Türkçe değişmez', async () => {
  const servis = oturumServisi({ varyantSec: ilkVaryant, senaryolar, ingilizce, model: sahteModel(), limit: serbest });
  const tr = servis.senaryoListesi().find((x) => x.id === 'depo-verim-dususu');
  const en = servis.senaryoListesi('en').find((x) => x.id === 'depo-verim-dususu');
  assert.deepEqual(tr, herkeseAcik(depoTemel));
  assert.equal(en.baslik, ingilizce['depo-verim-dususu'].baslik);
  assert.equal(en.karakter.ilkSoz, ingilizce['depo-verim-dususu'].ilk_soz);
  assert.equal(en.karakter.ad, tr.karakter.ad);
  assert.ok(!JSON.stringify(en).includes('gizli_bilgiler'));

  const b = servis.baslat({ senaryoId: 'depo-verim-dususu', dil: 'en' });
  assert.equal(b.senaryo.acilis, ingilizce['depo-verim-dususu'].acilis);
  const c = await servis.soruSor({ oturumId: b.oturumId, soru: 'What changed recently?' });
  assert.ok(!/[ğış]/.test(c.cevap), 'sahte karakter İngilizce sabit cevap vermeli');
  const r = await servis.degerlendir({ oturumId: b.oturumId, tahmin: 'The layout changed.' });
  assert.equal(r.dil, 'en');
  assert.equal(r.senaryo.baslik, ingilizce['depo-verim-dususu'].baslik);
  assert.equal(r.sorular[0].tur, 'acik');
  assert.match(r.surum.icerik, /^en-[0-9a-f]{12}$/);
  // sahte model çeviri vermez: senaryo metinleri Türkçeye düşer, rapor yine eksiksiz
  assert.equal(r.kokNeden, depo.kok_neden);
});

test('ingilizce: değerlendiricinin "cevir" alanı rapora girer; bozuk ya da eksik çeviri Türkçeye düşer', async () => {
  const bilgiler = depo.gizli_bilgiler;
  const model = (cevir) => ({
    karakter: async () => ({ cevap: 'Fine.', acilan: [bilgiler[0].id] }),
    degerlendir: async () => ({ cevir }),
  });
  const calistir = async (cevir) => {
    const servis = oturumServisi({ varyantSec: ilkVaryant, senaryolar, ingilizce, model: model(cevir), limit: serbest });
    const { oturumId } = servis.baslat({ senaryoId: 'depo-verim-dususu', dil: 'en' });
    await servis.soruSor({ oturumId, soru: 'What happened?' });
    return servis.degerlendir({ oturumId, tahmin: 'x' });
  };
  const tam = await calistir({
    kok_neden: 'EN root cause',
    bilgiler: [{ id: bilgiler[0].id, bilgi: 'EN fact 0' }, { id: 'uydurma', bilgi: 'nope' }],
    ideal_sorular: depo.ideal_sorular.map((_, i) => `EN q${i}`),
  });
  assert.equal(tam.kokNeden, 'EN root cause');
  assert.deepEqual(tam.acilanlar, [{ bilgi: 'EN fact 0', onem: bilgiler[0].onem }]);
  assert.equal(tam.kacirilanlar[0].bilgi, bilgiler[1].bilgi, 'çevirisi gelmeyen bilgi Türkçe kalır');
  assert.equal(tam.idealSorular[0], 'EN q0');
  const eksik = await calistir({ kok_neden: 42, bilgiler: 'bozuk', ideal_sorular: ['tek'] });
  assert.equal(eksik.kokNeden, depo.kok_neden);
  assert.deepEqual(eksik.idealSorular, depo.ideal_sorular);
});

test('ingilizce: Türkçe istemler aynen kalır; İngilizce istem dili ve çeviri alanını ister', () => {
  assert.match(karakterIstemi(depo, []), /doğal konuşma diliyle, Türkçe\./);
  assert.match(karakterIstemi(depo, [], 'en'), /yalnızca İngilizce cevap ver/);
  assert.ok(DEGERLENDIRICI_ISTEMI.includes('Türkçe yaz;') && !DEGERLENDIRICI_ISTEMI_EN.includes('Türkçe yaz;'));
  assert.ok(DEGERLENDIRICI_ARACI_EN.input_schema.required.includes('cevir'));
  const surum = JSON.parse(readFileSync(join(kok, 'degerlendirme', 'surum.json'), 'utf8'));
  assert.equal(ICERIK_OZETI, surum.ozet, 'İngilizce ekleme Türkçe değerlendirme sürümünü değiştirmemeli');
  const mesaj = { senaryo: depo, gecmis: [{ soru: 'S', cevap: 'C' }], acilanlar: [], tahmin: 't' };
  assert.ok(!degerlendirmeMesaji(mesaj).includes('kimlik:'));
  const en = degerlendirmeMesaji({ ...mesaj, dil: 'en' });
  assert.ok(en.includes(`kimlik: ${depo.gizli_bilgiler[0].id}`) && en.includes('İDEAL SORULAR'));
});

// --- Tam İngilizce senaryolar (senaryolar-en/<id>.json) -------------------------------------
const ingilizceTam = ingilizceSenaryolariYukle(join(kok, 'senaryolar-en'), senaryolar, ingilizce);
// Türkçe kalmış metni yakalar: büyük harfle başlayan sözcükler (kişi ve yer adları: Rıdvan, Kübra) hariç tutulur.
const turkceGibi = (t) => /[çğışöüÇĞİŞÖÜ]/.test(String(t).replace(/\b[A-ZÇĞİÖŞÜ][\p{L}']*/gu, ''));

test('tam ingilizce: her senaryonun dosyası var, kimlikler ve sayılar Türkçesiyle aynı, metin Türkçe değil', () => {
  assert.equal(ingilizceTam.size, senaryolar.size, 'her Türkçe senaryonun tam İngilizcesi olmalı');
  for (const [id, en] of ingilizceTam) {
    const tr = senaryolar.get(id);
    assert.equal(en.icerik_dili, 'en');
    assert.deepEqual(en.varyantlar.map((v) => v.id), tr.varyantlar.map((v) => v.id), id);
    const metinler = [en.karakter.tavir, ...en.yaniltici_ipuclari, ...en.ideal_sorular];
    en.varyantlar.forEach((v, i) => {
      const tv = tr.varyantlar[i];
      assert.deepEqual(v.gizli_bilgiler.map((b) => [b.id, b.onem]), tv.gizli_bilgiler.map((b) => [b.id, b.onem]), `${id}/${v.id}`);
      assert.ok(v.kok_neden_kelimeler.length, `${id}/${v.id}: kök neden kelimeleri boş`);
      metinler.push(v.kok_neden, ...v.kok_neden_kelimeler, ...(v.yaniltici_ipuclari || []), ...(v.ideal_sorular || []));
      for (const b of v.gizli_bilgiler) {
        assert.ok(b.ipucu_kelimeler.length, `${id}/${v.id}/${b.id}: ipucu kelimesi yok`);
        metinler.push(b.bilgi, b.acilma_kosulu, ...b.ipucu_kelimeler);
      }
    });
    for (const m of metinler) assert.ok(!turkceGibi(m), `${id}: Türkçe görünüyor: ${m}`);
    assert.equal(en.baslik, ingilizce[id].baslik);
  }
});

test('tam ingilizce: yükleyici kimliği ya da sayısı tutmayan dosyayı reddeder', () => {
  const klasor = mkdtempSync(join(tmpdir(), 'dy-en-'));
  const dogru = JSON.parse(readFileSync(join(kok, 'senaryolar-en', 'depo-verim-dususu.json'), 'utf8'));
  writeFileSync(join(klasor, 'depo-verim-dususu.json'), JSON.stringify({ ...dogru, ideal_sorular: dogru.ideal_sorular.slice(1) }));
  assert.throws(() => ingilizceSenaryolariYukle(klasor, senaryolar, ingilizce), /ideal_sorular/);
  const v = structuredClone(dogru);
  v.varyantlar[0].gizli_bilgiler[0].id = 'uydurma';
  writeFileSync(join(klasor, 'depo-verim-dususu.json'), JSON.stringify(v));
  assert.throws(() => ingilizceSenaryolariYukle(klasor, senaryolar, ingilizce), /bilgisi yok/);
  writeFileSync(join(klasor, 'depo-verim-dususu.json'), '{}');
  writeFileSync(join(klasor, 'olmayan-senaryo.json'), JSON.stringify(dogru));
  assert.throws(() => ingilizceSenaryolariYukle(klasor, senaryolar, ingilizce), /Türkçesi olmayan/);
  assert.equal(ingilizceSenaryolariYukle(join(klasor, 'yok'), senaryolar, ingilizce).size, 0, 'klasör yoksa boş');
});

test('tam ingilizce: oturum İngilizce senaryoyu oynar; sahte karakter İngilizce soruya bilgi açar, rapor çevirisiz İngilizce', async () => {
  const servis = oturumServisi({ varyantSec: ilkVaryant, senaryolar, ingilizce, ingilizceTam, model: sahteModel(), limit: serbest });
  const en = ingilizceTam.get('depo-verim-dususu');
  const ev = varyantCozumle(en, 'v1');
  const { oturumId } = servis.baslat({ senaryoId: 'depo-verim-dususu', dil: 'en' });
  const c = await servis.soruSor({ oturumId, soru: 'What changed before productivity dropped?' });
  assert.equal(c.cevap, ev.gizli_bilgiler[0].bilgi, 'İngilizce ipucu kelimesi bilgiyi açar');
  const r = await servis.degerlendir({ oturumId, tahmin: 'New address labels and temporary staff without training.' });
  assert.equal(r.kokNeden, ev.kok_neden);
  assert.deepEqual(r.idealSorular, ev.ideal_sorular);
  assert.equal(r.acilanlar[0].bilgi, ev.gizli_bilgiler[0].bilgi);
  assert.ok(r.kacirilanlar.every((b) => !turkceGibi(b.bilgi)));
  assert.match(r.surum.icerik, /^en-tam-[0-9a-f]{12}$/);
  assert.ok(r.toplam > 0);
  // Türkçe oturum etkilenmez
  const t = servis.baslat({ senaryoId: 'depo-verim-dususu' });
  await servis.soruSor({ oturumId: t.oturumId, soru: 'Ne değişti?' });
  assert.equal((await servis.degerlendir({ oturumId: t.oturumId, tahmin: 'x' })).kokNeden, depo.kok_neden);
});

test('tam ingilizce: istemler çeviri istemez; Türkçe ve çevirili İngilizce istemler değişmez', () => {
  const ev = varyantCozumle(ingilizceTam.get('depo-verim-dususu'), 'v1');
  assert.match(karakterIstemi(ev, [], 'en'), /senaryo bilgileri de İngilizce/);
  assert.match(karakterIstemi(depo, [], 'en'), /Türkçe yazılmış olsa da/);
  assert.ok(DEGERLENDIRICI_ISTEMI_EN_TAM.includes('İngilizce yaz') && !DEGERLENDIRICI_ISTEMI_EN_TAM.includes('"cevir"'));
  assert.equal(DEGERLENDIRICI_ARACI_EN_TAM, DEGERLENDIRICI_ARACI);
  assert.ok(!DEGERLENDIRICI_ARACI_EN_TAM.input_schema.required.includes('cevir'));
  const mesaj = degerlendirmeMesaji({ senaryo: ev, gecmis: [{ soru: 'Q', cevap: 'A' }], acilanlar: [], tahmin: 't', dil: 'en' });
  assert.ok(!mesaj.includes('kimlik:') && !mesaj.includes('İDEAL SORULAR') && mesaj.includes(ev.kok_neden));
});

test('senaryo doğrulama: geçersiz sektör hata mesajı verir (çökmez)', () => {
  const h = senaryoDogrula({ ...JSON.parse(readFileSync(join(kok, 'senaryolar', 'depo-verim-dususu.json'), 'utf8')), sektor: '' });
  assert.ok(h.some((x) => x.includes('sektor')), h.join(' '));
});

test('Ö-026 çalışana yaklaşım: yalnız Ekip yönetimi, üç davranış soru numarasıyla, puana ve sürüme girmez', async () => {
  const { yaklasimNotu } = await import('../src/cekirdek/yaklasim.js');
  const ekip = varyantCozumle(senaryolar.get('yeni-sisteme-kaygi'), 'v1');
  const gecmis = [
    { soru: 'Yeni sistem hakkında neler duydun?' },
    { soru: 'Eğitimi bu hafta mı almak istersin yoksa gelecek hafta mı?' },
    { soru: 'Sistemi değiştiriyoruz çünkü eski terminaller bozuluyor; bu senin işini nasıl etkiler?' },
    { soru: 'Bu konuda bana neler sormak istersin?' },
  ];
  assert.deepEqual(yaklasimNotu({ senaryo: ekip, gecmis }), { gerekce: [3], davet: [4], secenek: [2], soruSayisi: 4 });
  assert.equal(yaklasimNotu({ senaryo: depo, gecmis }), null, 'ekip yönetimi dışında not yok');
  assert.equal(yaklasimNotu({ senaryo: ekip, gecmis: [] }), null);
  assert.deepEqual(
    yaklasimNotu({ senaryo: ekip, dil: 'en', gecmis: [{ soru: 'We are changing it because the scanners fail. What questions do you have for me?' }, { soru: 'Would you rather start this week or next?' }] }),
    { gerekce: [1], davet: [1], secenek: [2], soruSayisi: 2 });

  // Oturum: rapor notu taşır, toplam puan ve sürüm etiketi not yokmuş gibi kalır.
  const servis = oturumServisi({ varyantSec: ilkVaryant, senaryolar, model: sahteModel(), limit: serbest });
  const { oturumId } = servis.baslat({ senaryoId: 'yeni-sisteme-kaygi' });
  for (const t of gecmis) await servis.soruSor({ oturumId, soru: t.soru });
  const rapor = await servis.degerlendir({ oturumId, tahmin: 'İş güvencesi kaygısı' });
  assert.deepEqual(rapor.yaklasim, { gerekce: [3], davet: [4], secenek: [2], soruSayisi: 4 });
  assert.equal(rapor.boyutlar.length, BOYUTLAR.length, 'boyut sayısı değişmedi');
  assert.equal(rapor.surum.icerik, ICERIK_OZETI, 'değerlendirme sürümü değişmedi');
  const d = servis.baslat({ senaryoId: 'depo-verim-dususu' });
  await servis.soruSor({ oturumId: d.oturumId, soru: 'Ne değişti?' });
  assert.equal((await servis.degerlendir({ oturumId: d.oturumId, tahmin: 'x' })).yaklasim, null);
});
