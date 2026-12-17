// Soru biçimi kuralları: aynı sorunun Türkçesi ve İngilizcesi aynı hükmü alır; suçlayan soru övülmez (Aralık 2026 taraması).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sahteModel } from '../src/cekirdek/model.js';

const senaryo = { gizli_bilgiler: [], yaniltici_ipuclari: [], ideal_sorular: ['?'], kok_neden_kelimeler: [] };
/** Kurallar deneme modunun raporundan okunur: kullanıcının gördüğü etiket budur. */
async function etiketle(soru, dil) {
  const r = await sahteModel().degerlendir({ senaryo, gecmis: [{ soru, cevap: '' }], tahmin: '', dil });
  return r.sorular[0];
}

// [Türkçe, İngilizce, açık uçlu mu, yönlendirici mi]
const CIFTLER = [
  ['Neden işinizi düzgün yapmıyorsunuz?', "Why don't you do your job properly?", true, true],
  ['Sence neden hep geç kalıyorsunuz?', 'Why are you always late?', true, true],
  ['Neden işini hiç yapmıyorsun?', 'Why do you never do your job?', true, true],
  ['Neden hep geç kaldınız?', 'Why did you keep being late?', true, true],
  ['Bu kadar beceriksiz olmayı nasıl başarıyorsunuz?', 'How do you manage to be so incompetent?', true, true],
  ['Bunu neden bana söylemedin?', "Why didn't you tell me this?", true, true],
  ['Bunu neden bana söylemedin?', 'Why didn’t you tell me this?', true, true],
  ['Sorun vardiya planı değil mi?', "Isn't the shift plan the problem?", false, true],
  ['Ekip isteksiz, değil mi?', "The team is unwilling, isn't it?", false, true],
  ['Kaç kişi çalışıyor?', 'How many people work?', false, false], // tek sayıyla cevaplanır (uzman setinde de kapalı)
  ['Günde kaç palet geliyor ve bunlar nasıl ayrılıyor?', 'How many pallets arrive a day, and how are they sorted?', true, false],
  ['Ekip yorgun mu?', 'Is the team tired?', false, false],
  ['Raflar neden hep öğleden sonra boş kalıyor?', 'Why are the shelves always empty in the afternoon?', true, false],
  ['Son üç haftada neler değişti?', 'What changed in the last three weeks?', true, false],
  ['Sence bu neden çalışmıyor?', "Why isn't it working?", true, false],
  ['Bana o günü anlatır mısın?', "Why don't you tell me about that day?", true, false],
  ['Sonuç ne zaman belli oldu?', 'What went right?', true, false],
  ['Sorunu ilk ne zaman fark ettiniz?', 'When did you first notice the problem?', true, false],
];
for (const [tr, en, acik, yonlendirici] of CIFTLER) {
  test(`aynı hüküm: ${tr} / ${en}`, async () => {
    for (const [soru, dil] of [[tr, 'tr'], [en, 'en']]) {
      const e = await etiketle(soru, dil);
      assert.deepEqual([e.tur === 'acik', e.yonlendirici], [acik, yonlendirici], `${dil}: ${soru}`);
    }
  });
}

test('suçlayan soruya "konuşturan açık bir soru" denmez, "kısa cevapla geçiştirilir" de denmez', async () => {
  assert.match((await etiketle('Neden hep geç kalıyorsunuz?', 'tr')).not, /suçlama/);
  assert.match((await etiketle('Why are you always late?', 'en')).not, /blame/);
});

test('"vardiya" ve "shift" zaman ifadesi değildir; gerçek zaman ifadesi iki dilde de bulunur', async () => {
  const { soruBicimi } = await import('../web/soru-bicimi.js');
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
  const { readFileSync, readdirSync } = await import('node:fs');
  const { soruBicimi } = await import('../web/soru-bicimi.js');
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
