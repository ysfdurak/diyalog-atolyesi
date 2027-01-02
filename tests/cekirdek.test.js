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

test('oturum: aynı numaralı soru yeniden gelince hak bir kez düşer, ilk cevap döner; hata sonrası yeniden denenir', async () => {
  let cagri = 0, hata = false;
  const model = { karakter: async () => { cagri++; await new Promise((r) => setTimeout(r, 5)); if (hata) throw new Error('model'); return { cevap: 'Cevap ' + cagri, acilan: [] }; }, degerlendir: async () => ({}) };
  const s = oturumServisi({ senaryolar, model, limit: serbest, varyantSec: ilkVaryant });
  const { oturumId, kalanSoru } = s.baslat({ senaryoId: depoTemel.id });
  const sor = (soru, istekNo) => s.soruSor({ oturumId, soru, istekNo });
  const ilk = await sor('Ne değişti?', 'a1');
  assert.deepEqual(await sor('Ne değişti?', 'a1'), ilk);
  const [x, y] = await Promise.all([sor('Kim fark etti?', 'a2'), sor('Kim fark etti?', 'a2')]); // ilki sürerken gelen yineleme
  assert.deepEqual(x, y);
  assert.equal(cagri, 2);
  assert.equal(x.kalanSoru, kalanSoru - 2);
  hata = true;
  await assert.rejects(sor('Ne zaman?', 'a3'));
  hata = false;
  assert.equal((await sor('Ne zaman?', 'a3')).kalanSoru, kalanSoru - 3);
  // Bilerek yinelenen soru yeni numara taşır; numara göndermeyen eski sayfada her istek ayrı sorudur.
  assert.equal((await sor('Ne zaman?', 'a4')).kalanSoru, kalanSoru - 4);
  assert.equal((await sor('Ne zaman?')).kalanSoru, kalanSoru - 5);
  assert.equal(s.devam({ oturumId }).mesajlar.length, 10);
});

test('oturum: yalnız görünmez karakterden oluşan soru boştur, hak harcamaz; görünür metin aynen kalır', async () => {
  const s = oturumServisi({ senaryolar, model: sahteModel(), limit: serbest, varyantSec: ilkVaryant });
  const { oturumId, kalanSoru } = s.baslat({ senaryoId: depoTemel.id });
  for (const soru of ['\u200b', ' \u200d\ufeff\u2060 ', '\u3164', '\u00ad']) await assert.rejects(s.soruSor({ oturumId, soru }), /boş olamaz/);
  const aile = '👨\u200d👩\u200d👧 ne oldu?';
  assert.equal((await s.soruSor({ oturumId, soru: aile })).kalanSoru, kalanSoru - 1);
  assert.equal(s.devam({ oturumId }).mesajlar[0].metin, aile);
  assert.equal((await s.degerlendir({ oturumId, tahmin: '\u200b' })).tahmin, '');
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

test('oturum: açık oturum sınırı ayarlanabilir; dolunca önce terk edilmiş boş oturum kapanır, hepsi doluysa 503 yoğun', async () => {
  let an = 1_000_000;
  const servis = oturumServisi({ varyantSec: ilkVaryant, senaryolar, model: sahteModel(), limit: serbest, azamiAcik: 2, simdi: () => an });
  const a = servis.baslat({ senaryoId: 'depo-verim-dususu' });
  const bos = servis.baslat({ senaryoId: 'depo-verim-dususu' });
  await servis.soruSor({ oturumId: a.oturumId, soru: 'Ne değişti?' });
  // Yer yok, boş oturum henüz okunuyor olabilir (1 dk): elinden alınmaz, yeni gelen 503 yoğun alır.
  an += 60_000;
  assert.throws(() => servis.baslat({ senaryoId: 'depo-verim-dususu' }), (e) => e.durum === 503 && e.kod === 'yogun');
  await servis.soruSor({ oturumId: bos.oturumId, soru: 'Ne?' });
  assert.throws(() => servis.baslat({ senaryoId: 'depo-verim-dususu' }), (e) => e.durum === 503, 'soru soran iki oturum kalır');
  await servis.degerlendir({ oturumId: a.oturumId, tahmin: 'Vardiya' });
  // Boş oturum 3 dakikadan uzun beklediyse terk edilmiş sayılır ve yer açmak için kapanır.
  const terk = servis.baslat({ senaryoId: 'depo-verim-dususu' });
  an += 3 * 60_000 + 1;
  await servis.soruSor({ oturumId: bos.oturumId, soru: 'Hâlâ buradayım' });
  const c = servis.baslat({ senaryoId: 'depo-verim-dususu' });
  assert.throws(() => servis.soruSor({ oturumId: terk.oturumId, soru: 'Ne?' }), /Oturum bulunamadı/);
  await servis.soruSor({ oturumId: c.oturumId, soru: 'Ne değişti?' });
  assert.throws(() => servis.baslat({ senaryoId: 'depo-verim-dususu' }), (e) => e.durum === 503 && e.kod === 'yogun');
});

// --- İngilizce ----------------------------------------------------------------------------
const ingilizce = ingilizceOzetYukle(join(kok, 'senaryolar-en', 'ozet.json'));

test('ingilizce: her senaryonun İngilizce özeti eksiksiz; fazlalık yok', () => {
  for (const id of senaryolar.keys()) {
    const e = ingilizce[id];
    assert.ok(e, `senaryolar-en/ozet.json içinde "${id}" yok`);
    for (const alan of EN_ALANLARI) assert.ok(typeof e[alan] === 'string' && e[alan].trim(), `${id}.${alan} boş`);
    // Türkçe kalmış alan yakalansın: İngilizce metinde Türkçeye özgü harf olmaz (kişi adları da İngilizcedir).
    const ad = senaryolar.get(id).karakter.ad;
    // Karakterin Türkçe adı İngilizcede kalmasın: oyuncu metinde bir ad, sohbette başka ad görmesin.
    const tam = readFileSync(join(kok, 'senaryolar-en', `${id}.json`), 'utf8');
    assert.doesNotMatch(JSON.stringify(e) + (ad === 'Mine' ? '' : tam), new RegExp(`(?<![\\p{L}])${ad.split(' ')[0]}(?![\\p{L}])`, 'u'), `${id}: Türkçe karakter adı`);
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
  assert.equal(en.karakter.ad, ingilizce[en.id].karakter_ad);
  assert.notEqual(en.karakter.ad, tr.karakter.ad);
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

// --- Mevzuat notu (zorunlu-egitimler, İSG eğitim yönetmeliği RG 02.04.2026 sayı 33212) -----------------------
// Kullanıcı kararı (17 Aralık 2026): senaryodaki yanlış pratik (karakterin anlattığı, şirketin uyguladığı) kalır,
// ama raporda mevzuata aykırı olduğu doğru kuralla ve kaynağıyla yazılır; anlatıcının kural gibi sunduğu cümle düzeltilir.
// Kurallar (m. 4, 12, 14): tehlikeli sınıfta tekrar eğitimi 2 yılda bir, en az 8 ders saati (1 ders saati = 45 dk
// ders + 15 dk ara), işe ve işyerine özgü riskler bölümü yüz yüze. v2'de ayrıca m. 5–6 / 6331 md. 17 (süre mesaiden sayılır).
const zorunlu = senaryolar.get('zorunlu-egitimler');

test('mevzuat notu: anlatıcı "yıllık" demez; her varyantın raporunda doğru kural ve kaynak var (TR)', () => {
  assert.ok(!/yıllık/i.test(zorunlu.acilis), `açılış metni kural gibi "yıllık" diyor: ${zorunlu.acilis}`);
  for (const v of zorunlu.varyantlar) {
    const n = v.mevzuat_notu;
    assert.ok(n, `${v.id}: mevzuat notu yok`);
    for (const k of ['2 yılda bir', 'en az 8 ders saati', '45 dakika ders + 15 dakika ara', 'yüz yüze', 'tehlikeli']) assert.ok(n.metin.includes(k), `${v.id}: "${k}" yok`);
    for (const k of ['Eğitimlerinin Usul ve Esasları', '33212', '02.04.2026', 'm. 4', 'm. 12', 'm. 14']) assert.ok(n.kaynak.includes(k), `${v.id} kaynak: "${k}" yok`);
  }
  const v2 = zorunlu.varyantlar.find((v) => v.id === 'v2').mevzuat_notu;
  assert.ok(v2.metin.includes('çalışma süresinden sayılır') && v2.metin.includes('dört saat'), 'v2: mesai ve 4 saat aykırılığı');
  assert.ok(v2.kaynak.includes('m. 5–6') && v2.kaynak.includes('6331'), 'v2: m. 5–6 ve 6331 md. 17');
  // Karakterin anlattığı yanlış pratik (dramatik gerilim) yerinde durur
  assert.ok(zorunlu.varyantlar.find((v) => v.id === 'v2').gizli_bilgiler.some((b) => b.bilgi.includes('dört saat')));
});

test('mevzuat notu: İngilizcesi de var ve Türkçe değil; özet "annual" demez', () => {
  const en = ingilizceTam.get('zorunlu-egitimler');
  assert.ok(!/annual/i.test(ingilizce['zorunlu-egitimler'].acilis));
  for (const v of en.varyantlar) {
    const n = v.mevzuat_notu;
    for (const k of ['every 2 years', 'at least 8 lesson hours', '45 minutes of teaching + a 15-minute break', 'face to face']) assert.ok(n.metin.includes(k), `${v.id}: "${k}" yok`);
    assert.ok(n.kaynak.includes('No. 33212') && n.kaynak.includes('Art. 12') && n.kaynak.includes('Art. 14'), v.id);
    assert.ok(!turkceGibi(n.metin) && !turkceGibi(n.kaynak), `${v.id}: Türkçe görünüyor`);
  }
});

test('mevzuat notu: doğrulama kaynaksız notu reddeder; İngilizcesi eksikse yükleyici durur', () => {
  const { varyantlar, ...temel } = zorunlu;
  const v = varyantlar[0];
  assert.deepEqual(senaryoDogrula(zorunlu), []);
  assert.match(senaryoDogrula({ ...temel, varyantlar: [{ ...v, mevzuat_notu: { metin: 'kural' } }] }).join(' '), /"mevzuat_notu".*kaynak/);
  assert.match(senaryoDogrula({ ...temel, varyantlar: [{ ...v, mevzuat_notu: 'düz metin' }] }).join(' '), /"mevzuat_notu"/);
  assert.match(senaryoDogrula({ ...temel, varyantlar: [{ ...v, mevzuat_notu: null }] }).join(' '), /"mevzuat_notu"/);
  assert.deepEqual(senaryoDogrula({ ...temel, varyantlar: [notsuz(zorunlu).varyantlar[0]] }), [], 'not isteğe bağlı');
  const klasor = mkdtempSync(join(tmpdir(), 'dy-mevzuat-'));
  const dogru = JSON.parse(readFileSync(join(kok, 'senaryolar-en', 'zorunlu-egitimler.json'), 'utf8'));
  delete dogru.varyantlar[1].mevzuat_notu;
  writeFileSync(join(klasor, 'zorunlu-egitimler.json'), JSON.stringify(dogru));
  assert.throws(() => ingilizceSenaryolariYukle(klasor, senaryolar, ingilizce), /v2\.mevzuat_notu" yok/);
});

// Oturum: sahte modelle v2'yi sonuna kadar oyna, aynı sorularla notsuz kopyasını da oyna; puan birebir aynı olmalı.
async function zorunluOyna(kaynak, dil = 'tr') {
  const tumu = new Map(senaryolar);
  tumu.set('zorunlu-egitimler', kaynak);
  const tamEn = new Map(ingilizceTam);
  if (dil === 'en') tamEn.set('zorunlu-egitimler', kaynak);
  const servis = oturumServisi({ varyantSec: (a) => (a.includes('v2') ? 'v2' : a[0]), senaryolar: tumu, ingilizce, ingilizceTam: tamEn, model: sahteModel(), limit: serbest });
  const { oturumId } = servis.baslat({ senaryoId: 'zorunlu-egitimler', dil });
  const sorular = dil === 'en'
    ? ['How is training time planned against working hours?', 'What do those who complete it do differently?', 'Where and how is the training delivered?', 'How do employees find out about it?']
    : ['Eğitim süresi çalışma saatinden mi düşülüyor, nasıl planlanıyor?', 'Eğitimi tamamlayanlarla tamamlamayanlar arasında ne fark var?', 'Eğitimler nerede, nasıl veriliyor?', 'Çalışanlar eğitimden nasıl haberdar oluyor?'];
  for (const soru of sorular) await servis.soruSor({ oturumId, soru });
  return servis.degerlendir({ oturumId, tahmin: dil === 'en' ? 'No time was set aside in the shift; it starts over.' : 'Zaman ayrılmadı: vardiyada yeri yok, yarıda kalınca baştan başlıyor.' });
}
const notsuz = (s) => ({ ...s, varyantlar: s.varyantlar.map(({ mevzuat_notu, ...v }) => v) });

test('mevzuat notu: rapora girer, puanı değiştirmez (aynı oturum notlu ve notsuz, TR ve EN)', async () => {
  for (const dil of ['tr', 'en']) {
    const kaynak = dil === 'en' ? ingilizceTam.get('zorunlu-egitimler') : zorunlu;
    const notlu = await zorunluOyna(kaynak, dil);
    const sade = await zorunluOyna(notsuz(kaynak), dil);
    assert.equal(notlu.senaryo.varyant, 'v2');
    assert.deepEqual(notlu.mevzuatNotu, kaynak.varyantlar[1].mevzuat_notu, `${dil}: rapor notu taşır`);
    assert.equal(sade.mevzuatNotu, null);
    assert.equal(notlu.kritikAcilan ?? notlu.acilanlar.length, sade.kritikAcilan ?? sade.acilanlar.length);
    assert.equal(notlu.toplam, sade.toplam, `${dil}: toplam puan değişmemeli`);
    assert.deepEqual(notlu.boyutlar.map((b) => b.puan), sade.boyutlar.map((b) => b.puan), `${dil}: boyut puanları değişmemeli`);
    assert.ok(notlu.toplam >= 80, `${dil}: iyi oynanan oturum yüksek puan alır (${notlu.toplam})`);
  }
});

test('mevzuat notu: karakter istemine, değerlendiriciye ve API isteğine gitmez; sürüm özeti aynı', async () => {
  for (const kaynak of [zorunlu, ingilizceTam.get('zorunlu-egitimler')]) {
    for (const v of kaynak.varyantlar) {
      const s = varyantCozumle(kaynak, v.id);
      const dil = kaynak.icerik_dili === 'en' ? 'en' : 'tr';
      const metinler = [karakterIstemi(s, [], dil), degerlendirmeMesaji({ senaryo: s, gecmis: [{ soru: 'S', cevap: 'C' }], acilanlar: [], tahmin: 't', dil })];
      for (const m of metinler) {
        assert.ok(!m.includes(v.mevzuat_notu.metin.slice(0, 40)) && !m.includes('33212'), `${dil}/${v.id}: not isteme sızdı`);
      }
    }
  }
  const govdeler = [];
  const sahteFetch = async (url, o) => {
    govdeler.push(o.body);
    const name = JSON.parse(o.body).tool_choice.name;
    return { ok: true, status: 200, json: async () => ({ usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'tool_use', name, input: { cevap: 'Tamam.', acilan_bilgiler: [], sorular: [], derinlesme: { puan: 3, yorum: '', dayanak_sorular: [] }, sonuc: { puan: 3, yorum: '', dayanak: '' }, ozet: '' } }] }) };
  };
  const model = anthropicModel({ apiKey: 'k', karakterModeli: 'a', degerlendiriciModeli: 'b', fetch: sahteFetch });
  const s = varyantCozumle(zorunlu, 'v2');
  await model.karakter({ senaryo: s, gecmis: [], soru: 'Eğitimler nerede veriliyor?', acilanlar: [] });
  await model.degerlendir({ senaryo: s, gecmis: [{ soru: 'S', cevap: 'C' }], acilanlar: [], tahmin: 't' });
  assert.equal(govdeler.length, 2);
  for (const g of govdeler) assert.ok(!g.includes('33212') && !g.includes('mevzuat_notu'), 'API isteğinde mevzuat notu var');
  const surum = JSON.parse(readFileSync(join(kok, 'degerlendirme', 'surum.json'), 'utf8'));
  assert.equal(ICERIK_OZETI, surum.ozet, 'değerlendirme sürümü (GH-035) değişmedi');
});
