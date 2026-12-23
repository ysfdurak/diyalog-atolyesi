// Senaryolar: her senaryo senaryolar/ klasöründe tek bir JSON dosyasıdır.
// Yeni senaryo eklemek kod değil içerik işidir: dosyayı ekle, sunucuyu yeniden başlat.
// Açılışta her dosya doğrulanır; hatalı senaryo ile sunucu başlamaz (yayında sürpriz olmasın diye).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const metin = (v) => typeof v === 'string' && v.trim().length > 0;

// Varyant: aynı durum (açılış, karakter, rol) ama farklı kök neden. Oturum başlarken biri seçilir;
// böylece rapor bir senaryoyu "yakmaz", tekrar oynayan kişi cevabı değil soru kalıbını kullanır.
// Varyanta özel alanlar: gizli_bilgiler, kok_neden, kok_neden_kelimeler.
// Ortak ya da varyanta özel olabilenler: yaniltici_ipuclari, ideal_sorular, mevzuat_notu (varyanttaki önceliklidir).
//
// mevzuat_notu (isteğe bağlı): { metin, kaynak }. Senaryoda bir karakterin anlattığı ya da şirketin uyguladığı
// pratik mevzuata aykırıysa, dramatik gerilim korunur ama aykırılık raporda doğru kuralla ve kaynağıyla yazılır.
// Not yalnız rapora gider: karakter istemine ve değerlendiriciye gönderilmez, yani puanı etkilemez
// (oyuncudan mevzuat bilgisi beklenmez; ölçülen şey soru sorma becerisi). İlk kullanım: zorunlu-egitimler
// (Çalışanların İSG Eğitimlerinin Usul ve Esasları Hakkında Yönetmelik, RG 02.04.2026, sayı 33212).
// "varyantlar" olmayan eski biçimdeki dosyalar tek varyantlı ("v1") sayılır.
const VARYANT_ALANLARI = ['gizli_bilgiler', 'kok_neden', 'kok_neden_kelimeler'];

/** Bir varyantın oyunda kullanılan içeriği: varyant alanları + (varsa varyantın, yoksa senaryonun) ortak alanları */
function varyantIcerigi(s, v) {
  return {
    gizli_bilgiler: v.gizli_bilgiler,
    kok_neden: v.kok_neden,
    kok_neden_kelimeler: v.kok_neden_kelimeler || [],
    yaniltici_ipuclari: v.yaniltici_ipuclari ?? s.yaniltici_ipuclari,
    ideal_sorular: v.ideal_sorular ?? s.ideal_sorular,
    mevzuat_notu: 'mevzuat_notu' in v ? v.mevzuat_notu : s.mevzuat_notu, // null da doğrulamaya gider
  };
}

function icerikDogrula(x, onEk) {
  const h = [];
  if (!metin(x.kok_neden)) h.push(`${onEk}"kok_neden" boş olamaz.`);
  const bilgiler = Array.isArray(x.gizli_bilgiler) ? x.gizli_bilgiler : [];
  if (!bilgiler.some((b) => b.onem === 'kritik')) h.push(`${onEk}En az bir "kritik" gizli bilgi olmalı.`);
  const idler = new Set();
  for (const b of bilgiler) {
    if (!metin(b.id) || !metin(b.bilgi) || !metin(b.acilma_kosulu)) h.push(`${onEk}Her gizli bilgide "id", "bilgi" ve "acilma_kosulu" olmalı.`);
    if (!['kritik', 'destek'].includes(b.onem)) h.push(`${onEk}Gizli bilgi "${b.id}": "onem" kritik ya da destek olmalı.`);
    if (idler.has(b.id)) h.push(`${onEk}Gizli bilgi kimliği yineleniyor: ${b.id}`);
    idler.add(b.id);
  }
  if (!Array.isArray(x.ideal_sorular) || !x.ideal_sorular.length) h.push(`${onEk}"ideal_sorular" en az bir soru içermeli.`);
  if (!Array.isArray(x.yaniltici_ipuclari)) h.push(`${onEk}"yaniltici_ipuclari" bir liste olmalı.`);
  if (x.mevzuat_notu !== undefined && (!x.mevzuat_notu || typeof x.mevzuat_notu !== 'object' || !metin(x.mevzuat_notu.metin) || !metin(x.mevzuat_notu.kaynak))) {
    h.push(`${onEk}"mevzuat_notu" bir nesne olmalı ve hem "metin" hem "kaynak" dolu olmalı (kural kaynaksız yazılmaz).`);
  }
  return h;
}

/** Senaryo dosyasındaki eksik ve hatalı alanları listeler. Boş liste = geçerli. */
export function senaryoDogrula(s) {
  const h = [];
  if (!s || typeof s !== 'object') return ['Senaryo bir nesne olmalı.'];
  if (s.sektor !== undefined && (typeof s.sektor !== 'string' || !s.sektor.trim())) h.push('"sektor" boş olmayan bir metin olmalı.');
  for (const alan of ['id', 'baslik', 'yetkinlik', 'alan', 'acilis', 'rolun']) {
    if (!metin(s[alan])) h.push(`"${alan}" boş olamaz.`);
  }
  if (metin(s.id) && !/^[a-z0-9-]+$/.test(s.id)) h.push('"id" yalnızca küçük harf, rakam ve tire içerebilir.');
  if (s.mod !== 'soru') h.push('"mod" şimdilik yalnızca "soru" olabilir.');
  if (![1, 2, 3].includes(s.zorluk)) h.push('"zorluk" 1, 2 ya da 3 olmalı.');
  if (!Number.isInteger(s.soru_hakki) || s.soru_hakki < 2 || s.soru_hakki > 10) h.push('"soru_hakki" 2-10 arası tam sayı olmalı.');
  const k = s.karakter || {};
  for (const alan of ['ad', 'rol', 'tavir', 'ilk_soz']) if (!metin(k[alan])) h.push(`"karakter.${alan}" boş olamaz.`);

  if (s.varyantlar === undefined) return [...h, ...icerikDogrula(s, '')];
  if (!Array.isArray(s.varyantlar) || !s.varyantlar.length) return [...h, '"varyantlar" boş olmayan bir liste olmalı.'];
  if (VARYANT_ALANLARI.some((a) => a in s)) h.push('"varyantlar" kullanılırken "gizli_bilgiler", "kok_neden" ve "kok_neden_kelimeler" en üstte değil, her varyantın içinde olmalı.');
  const idler = new Set();
  for (const v of s.varyantlar) {
    const ad = v?.id;
    if (!metin(ad) || !/^[a-z0-9-]+$/.test(ad)) h.push('Her varyantın "id" alanı olmalı (küçük harf, rakam, tire; ör. v1).');
    else if (idler.has(ad)) h.push(`Varyant kimliği yineleniyor: ${ad}`);
    idler.add(ad);
    h.push(...icerikDogrula(varyantIcerigi(s, v || {}), `Varyant "${ad}": `));
  }
  return h;
}

/** Eski biçimi (varyantsız) tek varyantlı biçime çevirir; geri kalan kod her zaman "varyantlar" görür. */
function normallestir(s) {
  if (s.varyantlar) return s;
  const { gizli_bilgiler, kok_neden, kok_neden_kelimeler, ...temel } = s;
  return { ...temel, varyantlar: [{ id: 'v1', gizli_bilgiler, kok_neden, kok_neden_kelimeler }] };
}

/** Senaryonun bir varyantını oynanabilir tek nesneye çevirir (karakter istemi ve puanlama bunu kullanır). */
export function varyantCozumle(s, varyantId) {
  const sira = s.varyantlar.findIndex((v) => v.id === varyantId);
  if (sira < 0) throw new Error(`"${s.id}" senaryosunda "${varyantId}" varyantı yok.`);
  const { varyantlar, ...temel } = s;
  return { ...temel, ...varyantIcerigi(s, varyantlar[sira]), varyant: varyantlar[sira].id, varyantNo: sira + 1, varyantSayisi: varyantlar.length };
}

/** Klasördeki tüm senaryoları okur ve doğrular. Hata varsa hepsini tek mesajda fırlatır. */
export function senaryolariYukle(klasor) {
  const senaryolar = new Map();
  const hatalar = [];
  for (const dosya of readdirSync(klasor).filter((d) => d.endsWith('.json')).sort()) {
    let s;
    try {
      s = JSON.parse(readFileSync(join(klasor, dosya), 'utf8'));
    } catch (err) {
      hatalar.push(`${dosya}: JSON okunamadı (${err.message})`);
      continue;
    }
    const h = senaryoDogrula(s);
    if (h.length) hatalar.push(`${dosya}: ${h.join(' ')}`);
    else if (senaryolar.has(s.id)) hatalar.push(`${dosya}: "${s.id}" kimliği başka bir dosyada da var.`);
    else senaryolar.set(s.id, normallestir(s));
  }
  if (hatalar.length) throw new Error('Senaryo hataları:\n - ' + hatalar.join('\n - '));
  if (!senaryolar.size) throw new Error(`Senaryo bulunamadı: ${klasor}`);
  return senaryolar;
}

/** Oyuncuya gösterilebilecek alanlar. Gizli bilgiler, kök neden ve varyant içerikleri ASLA buradan geçmez. */
/** Sektör alanı isteğe bağlı; yazılmamışsa senaryo depo ve lojistik dünyasındandır. */
export const VARSAYILAN_SEKTOR = 'Depo ve lojistik';

/**
 * İngilizce özet dosyası (senaryolar-en/ozet.json): {id: {baslik, acilis, rolun, karakter_ad, karakter_rol, ilk_soz}}.
 * Senaryo dosyalarına dokunulmaz; İngilizce oturumda bu alanlar Türkçenin yerine geçer. Eksik dosya ya da eksik
 * senaryo hata değildir (Türkçe gösterilir); tamlığı tests/cekirdek.test.js denetler.
 */
export const EN_ALANLARI = ['baslik', 'acilis', 'rolun', 'karakter_ad', 'karakter_rol', 'ilk_soz'];
export function ingilizceOzetYukle(dosya) {
  try {
    return JSON.parse(readFileSync(dosya, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    throw new Error(`İngilizce senaryo özeti okunamadı (${dosya}): ${err.message}`);
  }
}

/**
 * Tam İngilizce senaryolar (senaryolar-en/<id>.json): karakterin tavrı, yanıltıcı ipuçları, ideal sorular ve her
 * varyantın gizli bilgileri, açılma koşulları, ipucu kelimeleri ve kök nedeni. Kimlikler, önem, zorluk, soru hakkı
 * gibi yapı alanları Türkçe dosyadan gelir; İngilizce dosya yalnızca metin taşır. Birleşen senaryo aynı doğrulamadan
 * geçer ve "icerik_dili: 'en'" taşır (istemler buna bakar). Dosyası olmayan senaryo listeye girmez (İngilizce oturum
 * Türkçe içerik + çeviriyle çalışır); kimliği tutmayan dosya sunucuyu başlatmaz.
 * @param {string} klasor  senaryolar-en klasörü
 * @param {Map<string, object>} senaryolar  senaryolariYukle sonucu (normalleştirilmiş Türkçe)
 * @param {Record<string, object>} ozet  ingilizceOzetYukle sonucu
 */
export function ingilizceSenaryolariYukle(klasor, senaryolar, ozet = {}) {
  const sonuc = new Map();
  const hatalar = [];
  let dosyalar = [];
  try {
    dosyalar = readdirSync(klasor).filter((d) => d.endsWith('.json') && d !== 'ozet.json');
  } catch (err) {
    if (err.code === 'ENOENT') return sonuc;
    throw err;
  }
  for (const dosya of dosyalar.sort()) {
    const id = dosya.slice(0, -5);
    const tr = senaryolar.get(id);
    if (!tr) { hatalar.push(`${dosya}: Türkçesi olmayan senaryo.`); continue; }
    let en;
    try {
      en = JSON.parse(readFileSync(join(klasor, dosya), 'utf8'));
    } catch (err) {
      hatalar.push(`${dosya}: JSON okunamadı (${err.message})`);
      continue;
    }
    const h = [];
    const o = ozet[id] || {};
    const varyantlar = tr.varyantlar.map((v) => {
      const ev = (en.varyantlar || []).find((x) => x?.id === v.id);
      if (!ev) { h.push(`"${v.id}" varyantı yok.`); return v; }
      const bilgiler = v.gizli_bilgiler.map((b) => {
        const eb = (ev.gizli_bilgiler || []).find((x) => x?.id === b.id);
        if (!eb) { h.push(`"${v.id}/${b.id}" bilgisi yok.`); return b; }
        return { ...b, bilgi: eb.bilgi, acilma_kosulu: eb.acilma_kosulu, ipucu_kelimeler: eb.ipucu_kelimeler || [] };
      });
      const yeni = { ...v, not: ev.not ?? v.not, gizli_bilgiler: bilgiler, kok_neden: ev.kok_neden, kok_neden_kelimeler: ev.kok_neden_kelimeler || [] };
      // Mevzuat notu: Türkçesinde varsa İngilizcesi de olmalı (İngilizce raporda Türkçe not kalmasın).
      if (v.mevzuat_notu !== undefined) {
        if (ev.mevzuat_notu === undefined) h.push(`"${v.id}.mevzuat_notu" yok.`);
        else yeni.mevzuat_notu = ev.mevzuat_notu;
      }
      for (const alan of ['yaniltici_ipuclari', 'ideal_sorular']) {
        if (v[alan] !== undefined) {
          if (!Array.isArray(ev[alan]) || ev[alan].length !== v[alan].length) h.push(`"${v.id}.${alan}" Türkçesiyle aynı sayıda değil.`);
          else yeni[alan] = ev[alan];
        }
      }
      return yeni;
    });
    for (const alan of ['yaniltici_ipuclari', 'ideal_sorular']) {
      if (!Array.isArray(en[alan]) || en[alan].length !== tr[alan].length) h.push(`"${alan}" Türkçesiyle aynı sayıda değil.`);
    }
    if (tr.mevzuat_notu !== undefined && en.mevzuat_notu === undefined) h.push('"mevzuat_notu" yok.');
    const birlesik = {
      ...tr,
      icerik_dili: 'en',
      baslik: o.baslik || tr.baslik, acilis: o.acilis || tr.acilis, rolun: o.rolun || tr.rolun,
      karakter: { ...tr.karakter, ad: o.karakter_ad || tr.karakter.ad, rol: o.karakter_rol || tr.karakter.rol, ilk_soz: o.ilk_soz || tr.karakter.ilk_soz, tavir: en.tavir },
      yaniltici_ipuclari: en.yaniltici_ipuclari, ideal_sorular: en.ideal_sorular, varyantlar,
      ...(tr.mevzuat_notu !== undefined && { mevzuat_notu: en.mevzuat_notu }),
    };
    h.push(...senaryoDogrula(birlesik));
    if (h.length) hatalar.push(`${dosya}: ${h.join(' ')}`);
    else sonuc.set(id, birlesik);
  }
  if (hatalar.length) throw new Error('İngilizce senaryo hataları:\n - ' + hatalar.join('\n - '));
  return sonuc;
}

/** @param {object} [en] bu senaryonun İngilizce özeti; verilirse metin alanları İngilizce döner */
export function herkeseAcik(s, en) {
  const e = (alan, tr) => (en && typeof en[alan] === 'string' && en[alan].trim() ? en[alan] : tr);
  return {
    id: s.id,
    baslik: e('baslik', s.baslik),
    yetkinlik: s.yetkinlik,
    alan: s.alan,
    sektor: s.sektor || VARSAYILAN_SEKTOR,
    zorluk: s.zorluk,
    sureDk: s.sure_dk || null,
    acilis: e('acilis', s.acilis),
    rolun: e('rolun', s.rolun),
    soruHakki: s.soru_hakki,
    varyantlar: s.varyantlar.map((v) => v.id), // yalnızca kimlikler (v1, v2…); içerik rapora kadar gizli
    karakter: { ad: e('karakter_ad', s.karakter.ad), rol: e('karakter_rol', s.karakter.rol), ilkSoz: e('ilk_soz', s.karakter.ilk_soz) },
  };
}

/**
 * Günün senaryosu: herkes aynı gün aynı senaryoyu görür.
 * Sektörler gün gün sırayla döner (depo, e-ticaret, pazarlama…), böylece senaryo sayısı
 * çok olan sektör günün senaryosunu tekeline almaz. Sektör içinde senaryolar sırayla ilerler.
 */
export function gununSenaryosu(senaryolar, gun) {
  const gruplar = new Map();
  for (const s of senaryolar.values()) {
    const sektor = s.sektor || VARSAYILAN_SEKTOR;
    if (!gruplar.has(sektor)) gruplar.set(sektor, []);
    gruplar.get(sektor).push(s);
  }
  const sektorler = [...gruplar.keys()].sort((a, b) => (a === VARSAYILAN_SEKTOR ? -1 : b === VARSAYILAN_SEKTOR ? 1 : a.localeCompare(b, 'tr')));
  const gunNo = Math.floor(Date.parse(gun + 'T00:00:00Z') / 86400000);
  const mod = (n, m) => ((n % m) + m) % m;
  const liste = gruplar.get(sektorler[mod(gunNo, sektorler.length)]);
  return liste[mod(Math.floor(gunNo / sektorler.length), liste.length)];
}
