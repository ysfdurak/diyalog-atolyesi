// Metinler tek tek değil, tekrar eden kalıptan ele verir (Aralık 2026 geri bildirimi). Kalıpların senaryolar içindeki payı sınırlanır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const kok = new URL('../', import.meta.url);
const oku = (yol) => JSON.parse(readFileSync(new URL(yol, kok), 'utf8'));
const tr = readdirSync(new URL('senaryolar', kok)).filter((f) => f.endsWith('.json')).map((f) => oku(`senaryolar/${f}`));
const en = Object.entries(oku('senaryolar-en/ozet.json')).map(([id, o]) => ({ id, ...o }));

function sinir(ad, liste, metin, kalip, enCok) {
  const uyan = liste.filter((s) => kalip.test(metin(s)));
  assert.ok(uyan.length <= liste.length * enCok,
    `${ad}: ${uyan.length}/${liste.length} (en çok %${enCok * 100}). Örnek: ${uyan.slice(0, 5).map((s) => s.id).join(', ')}`);
}

test('Türkçe senaryolarda kalıp tekrarı sınırda', () => {
  sinir('"Amacın … değil"', tr, (s) => s.rolun, /Amacın .*değil/, 0.02);
  sinir('rolün "anlamak." ile bitmesi', tr, (s) => s.rolun, /anlamak\.$/, 0.05);
  sinir('başlıkta "neden"', tr, (s) => s.baslik, /neden/i, 0.35);
  sinir('açılışın "konuşuyorsun" ile bitmesi', tr, (s) => s.acilis, /(konuşuyorsun|görüşüyorsun)\.$/, 0.1);
  sinir('ilk sözde noktalı virgül', tr, (s) => s.karakter.ilk_soz, /;/, 0.02);
});

test('İngilizce senaryolarda kalıp tekrarı sınırda', () => {
  sinir('"Your goal is not"', en, (s) => s.rolun, /goal is not/i, 0.02);
  sinir('başlıkta "why"', en, (s) => s.baslik, /\bwhy\b/i, 0.35);
  sinir('açılışın "You are talking to" ile bitmesi', en, (s) => s.acilis, /You are (talking|speaking) to[^.]*\.$/, 0.1);
});

test('iki senaryonun ilk sözü ya da rol metni aynı değil', () => {
  for (const alan of [(s) => s.karakter.ilk_soz, (s) => s.rolun]) assert.equal(new Set(tr.map(alan)).size, tr.length);
});
