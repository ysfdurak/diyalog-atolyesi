// Alan gözüyle bulunan mantık hataları geri gelmesin (Aralık 2026 taraması): sayı ve stok yönü iki dilde birlikte denetlenir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const oku = (yol) => JSON.parse(readFileSync(new URL(`../${yol}`, import.meta.url), 'utf8'));
const ozet = oku('senaryolar-en/ozet.json');
const varyant = (yol, id) => oku(yol).varyantlar.find((v) => v.id === id);

test('fikir-destek-bulmuyor: günlük kazanç, iki kişilik ekip kaybıyla tutar (2 x 8 saat)', () => {
  const tr = oku('senaryolar/fikir-destek-bulmuyor.json');
  assert.match(varyant('senaryolar/fikir-destek-bulmuyor.json', 'v2').gizli_bilgiler[1].bilgi, /iki kişi/);
  assert.equal(Number(/günde (\d+) iş saati/.exec(tr.acilis)[1]), 2 * 8);
  assert.equal(Number(/(\d+) labour hours/.exec(ozet['fikir-destek-bulmuyor'].acilis)[1]), 2 * 8);
  assert.match(JSON.stringify(varyant('senaryolar/fikir-destek-bulmuyor.json', 'v3')), /16 saatlik/);
  assert.match(JSON.stringify(varyant('senaryolar-en/fikir-destek-bulmuyor.json', 'v3')), /16-hour/);
});

test('magaza-firesi v3: fire için sistem stoku gerçek stoktan yüksek olmalı (iade sistemde stoka girer, ürün bulunmaz)', () => {
  const tr = JSON.stringify(varyant('senaryolar/magaza-firesi.json', 'v3')), en = JSON.stringify(varyant('senaryolar-en/magaza-firesi.json', 'v3'));
  assert.doesNotMatch(tr, /geri girilmiyor|stoka geri girmiyor/);
  assert.match(tr, /sistemde hemen stoka giriyor/);
  assert.doesNotMatch(en, /(isn't|aren't) booked back/);
  assert.match(en, /straight back into stock/);
});

test('fazla-mesai-gonullu: açılıştaki sayı ile karakterin ilk sözü aynı sayıyı söyler', () => {
  const tr = oku('senaryolar/fazla-mesai-gonullu.json'), en = ozet['fazla-mesai-gonullu'];
  assert.match(tr.acilis, /12'ye/); assert.match(tr.karakter.ilk_soz, /on iki/);
  assert.match(en.acilis, /to 12/); assert.match(en.ilk_soz, /twelve/);
});
