// Soru biçimi kuralları: aynı sorunun Türkçesi ve İngilizcesi aynı hükmü alır; suçlayan soru övülmez (Aralık 2026 taraması).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { soruBicimi } from '../web/soru-bicimi.js';
import { sahteModel } from '../src/cekirdek/model.js';

const senaryo = { gizli_bilgiler: [], yaniltici_ipuclari: [], ideal_sorular: ['?'], kok_neden_kelimeler: [] };
/** Kurallar deneme modunun raporundan okunur: kullanıcının gördüğü etiket budur. */
async function etiketle(soru, dil) {
  const r = await sahteModel().degerlendir({ senaryo, gecmis: [{ soru, cevap: '' }], tahmin: '', dil });
  return r.sorular[0];
}

// Etiketli küme: her satır aynı sorunun iki dili. Yanlış alarm (tarafsızı suçlamak) kaçırmaktan ağırdır:
// tarafsız soru asla yönlendirici sayılmaz; suçlayan soru en kötü "belirsiz" kalır, övülmez.
const KUME = JSON.parse(readFileSync(new URL('./soru-kumesi.json', import.meta.url), 'utf8'));
const hukum = (m, dil) => { const b = soruBicimi(m, dil); return b.yonlendirici ? 'yonlendirici' : b.belirsiz ? 'belirsiz' : 'tarafsiz'; };
const ikiDil = (liste) => liste.flatMap((c) => [['tr', c.tr], ['en', c.en]]);

test('küme yeterince büyük: her sınıfta en az 40 çift', () => {
  assert.ok(KUME.tarafsiz.length >= 40 && KUME.suclayan.length >= 40);
});
test('yanlış alarm yok: tarafsız soru yönlendirici sayılmaz', () => {
  assert.deepEqual(ikiDil(KUME.tarafsiz).filter(([d, m]) => hukum(m, d) === 'yonlendirici'), []);
});
test('suçlayan soru övülmez: yönlendirici ya da belirsiz', () => {
  assert.deepEqual(ikiDil(KUME.suclayan).filter(([d, m]) => hukum(m, d) === 'tarafsiz'), []);
});
test('kural kümesinde olmayan suçlayıcı sorular da övülmez: kişiye yönelen soruya "tarafsız" denmez', () => {
  // 23 Aralık 2026 denetimi: bu sorular için "Biçimi iyi… suçlamayı çıkardın" yazılıyordu. Kalıp eklemek yerine övgü kaldırıldı.
  const kotu = [['tr', 'Kim hata yaptı, isim ver.'], ['tr', 'Neden hâlâ düzeltmediniz bunu?'], ['tr', 'Bu kadar basit bir işi nasıl beceremediniz?'], ['tr', 'Bu gecikmeden kimi sorumlu tutalım?'],
    ['tr', 'Bunu görmek için kaç kişi gerekiyordu sizce?'], ['en', 'Who made the mistake, give me a name.'], ['en', 'Why is this still not fixed?'], ['en', 'How did you manage to fail at something this simple?']];
  assert.deepEqual(kotu.filter(([d, m]) => { const b = soruBicimi(m, d); return !b.yonlendirici && !b.belirsiz && !b.kisiye; }), []);
  const iyi = [['tr', 'Arıza en çok hangi ürünlerde görülüyor?'], ['tr', 'Dün geceki vardiyayı baştan sona anlatır mısınız?'], ['en', 'Which products does the fault show up in most?'], ['en', 'Can you walk me through last night?']];
  assert.deepEqual(iyi.filter(([d, m]) => soruBicimi(m, d).kisiye), []);
});
test('aynı soru iki dilde aynı hükmü alır (açık uçlu mu, yönlendirici mi)', () => {
  const oku = (m, d) => `${soruBicimi(m, d).acik ? 'açık' : 'kapalı'} ${hukum(m, d)}`;
  assert.deepEqual([...KUME.tarafsiz, ...KUME.suclayan].map((c) => [c.tr, oku(c.tr, 'tr'), c.en, oku(c.en, 'en')]).filter((x) => x[1] !== x[3]), []);
});
test('"belirsiz" kaçış yolu değildir: tarafsızların ve suçlayanların en az beşte üçü kesin hüküm alır', () => {
  for (const [sinif, beklenen] of [['tarafsiz', 'tarafsiz'], ['suclayan', 'yonlendirici']]) {
    const l = ikiDil(KUME[sinif]);
    const n = l.filter(([d, m]) => hukum(m, d) === beklenen).length;
    assert.ok(n / l.length >= 0.6, `${sinif}: ${n} / ${l.length}`);
  }
});
test('tek tek: belirsiz soru ne övülür ne suçlanır, puanı düşürmez', async () => {
  for (const [soru, dil] of [['Bu adımı neden atlıyorsunuz?', 'tr'], ['Why do you skip this step?', 'en']]) {
    const e = await etiketle(soru, dil);
    assert.equal(e.yonlendirici, false);
    assert.doesNotMatch(e.not, /konuşturan|suçlama taşıyor|gets the other person talking|carries blame/);
  }
});

test('suçlayan soruya "konuşturan açık bir soru" denmez, "kısa cevapla geçiştirilir" de denmez', async () => {
  assert.match((await etiketle('Neden hep geç kalıyorsunuz?', 'tr')).not, /suçlama/);
  assert.match((await etiketle('Why are you always late?', 'en')).not, /blame/);
});

test('"vardiya" ve "shift" zaman ifadesi değildir; gerçek zaman ifadesi iki dilde de bulunur', async () => {
  for (const [m, dil, zaman] of [
    ['Sorun vardiya planı değil mi?', 'tr', false], ["Isn't the shift plan the problem?", 'en', false],
    ['Sistemi güncelliyor musunuz?', 'tr', false], ['Do you update the system?', 'en', false],
    ['Geçen hafta ne oldu?', 'tr', true], ['What happened last week?', 'en', true],
  ]) assert.equal(soruBicimi(m, dil).zaman, zaman, m);
});

test('tek soruluk oturumda "bazıları havada kaldı" denmez', async () => {
  for (const [dil, desen] of [['tr', /Tek soru/], ['en', /only one question/]]) {
    const r = await sahteModel().degerlendir({ senaryo, gecmis: [{ soru: 'Ne oldu?', cevap: '' }], tahmin: '', dil });
    assert.match(r.derinlesme.yorum, desen);
  }
});

test('senaryoların ideal soruları iki dilde de açık uçlu ve tarafsız sayılır', async () => {
  const { readdirSync } = await import('node:fs');
  const kotu = [];
  for (const [klasor, dil] of [['senaryolar', 'tr'], ['senaryolar-en', 'en']]) {
    for (const ad of readdirSync(new URL(`../${klasor}/`, import.meta.url)).filter((x) => x.endsWith('.json') && x !== 'ozet.json')) {
      for (const q of JSON.parse(readFileSync(new URL(`../${klasor}/${ad}`, import.meta.url), 'utf8')).ideal_sorular) {
        const b = soruBicimi(q, dil);
        if (!b.acik || b.yonlendirici) kotu.push(`${ad}: ${q}`);
      }
    }
  }
  assert.deepEqual(kotu, []);
});
