// Sorgu bütçesi: yük senaryosunun (tests/yuk/senaryo.py: ana sayfa, oturum, soru, değerlendirme) çağırdığı uçların SQL sayısı
// veriden bağımsızdır ve tests/sorgu-butcesi.json'daki bütçeyi aşmaz. Şablon: ysfdurak.com/sablonlar/sorgu-butcesi.
//
// Neden (25 Aralık 2026): Zimmet'te satır başına sorgu PR testlerinden geçip gece 1000 kullanıcıda p95'i 11 → 433 ms yaptı.
// Sorgu sayısı gürültüsüzdür ve PR'da sayılabilir. Her uç iki veritabanında çağrılır: boş ve 90 günlük geçmiş (biten
// oturum, ziyaretçi sayacı, model kullanımı). Sayı büyürse ya da bütçeyi aşarsa kırmızı.
// Bütçeyi güncellemek: SORGU_BUTCESI_YAZ=1 node --test tests/sorgu-butcesi.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../server/config.js';
import { openStore } from '../server/store.js';
import { createApp, istanbulGunu } from '../server/app.js';
import { sahteModel } from '../src/cekirdek/model.js';
import { sorguSayaci, nodeSqliteSay, butceDenetle, butceOku } from './sorgu-butcesi.mjs';

const GUN = 86_400_000;

async function kur(buyuk, acik) {
  const config = loadConfig({ MODEL_MODE: 'mock', DATA_DIR: mkdtempSync(join(tmpdir(), 'diyalog-sorgu-')) });
  assert.deepEqual(config.errors, []);
  const store = openStore(config.dbFile);
  if (buyuk) {
    // 90 günlük geçmiş: günde 60 biten oturum, 200 ziyaretçi sayacı, iki modelin kullanımı
    const an = Date.now();
    for (let g = 0; g < 90; g++) {
      const gun = istanbulGunu(an - g * GUN);
      for (let i = 0; i < 60; i++) store.oturumKaydet(gun, { senaryo: 'musteri-sozlesme', kanal: 'web', soruSayisi: 5, toplam: 70, kritikAcilan: 2, sureSn: 300 });
      store.hakDus(gun, Array.from({ length: 200 }, (_, i) => ({ anahtar: `z:${g}-${i}`, sinir: 99, mesaj: '' })));
      for (const model of ['a', 'b']) store.kullanimKaydet(gun, { tur: 'cevap', model, girdi: 100, cikti: 50 });
    }
  }
  const server = createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  acik.push(() => new Promise((r) => { server.close(() => { store.close(); r(); }); server.closeAllConnections(); }));
  const taban = `http://127.0.0.1:${server.address().port}`;
  config.appUrl = taban + '/';
  const app = createApp({ config, store, model: sahteModel(), varyantSec: (a) => a[0] });
  server.on('request', app.handle);
  let cerez = '';
  const iste = async (yol, govde) => {
    const r = await fetch(taban + yol, govde ? { method: 'POST', headers: { 'content-type': 'application/json', ...(cerez ? { cookie: cerez } : {}) }, body: JSON.stringify(govde) } : { headers: cerez ? { cookie: cerez } : {} });
    const c = r.headers.getSetCookie()[0];
    if (c) cerez = c.split(';')[0];
    const veri = await r.json();
    assert.ok(r.status < 300, `${yol}: ${r.status} ${JSON.stringify(veri).slice(0, 200)}`);
    return veri;
  };
  await iste('/api/durum');
  return { iste, oturum: null };
}

const UCLAR = {
  'GET /api/durum': (o) => o.iste('/api/durum'),
  'POST /api/oturum': async (o) => { o.oturum = (await o.iste('/api/oturum', { senaryoId: 'musteri-sozlesme' })).oturumId; },
  'POST /api/oturum/soru': (o) => o.iste('/api/oturum/soru', { oturumId: o.oturum, soru: 'Son dönemde bizimle çalışmak nasıldı, neler yaşadınız?' }),
  'POST /api/oturum/degerlendir': (o) => o.iste('/api/oturum/degerlendir', { oturumId: o.oturum, tahmin: 'Hizmet hataları güveni zedeledi.' }),
};

test('yük senaryosunun uçları: sorgu sayısı veriyle büyümez ve bütçede kalır', async (t) => {
  const sayac = sorguSayaci();
  await nodeSqliteSay(sayac);
  t.after(() => sayac.kaldir());
  const acik = [];
  t.after(() => Promise.all(acik.map((k) => k())));
  const { olcum, hatalar } = await butceDenetle({ sayac, uclar: UCLAR, butce: butceOku(new URL('./sorgu-butcesi.json', import.meta.url)), kur: (buyuk) => kur(buyuk, acik) });
  assert.equal(olcum.length, 4);
  assert.deepEqual(hatalar, []);
});
