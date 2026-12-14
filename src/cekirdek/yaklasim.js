// Çalışana yaklaşım notu (Ö-026, Aralık 2026). Puana girmez.
//
// Kaynak: çalışanın değişime direnci, yönetici kararın gerekçesini anlattığında, çalışanı soru sormaya
// davet ettiğinde ve ona seçenek sunduğunda azalır (Sun ve ark. 2026, özerklik desteği).
//
// Neden puana girmiyor? Bu davranış yalnız insan yönetimi konuşmalarında anlamlı: "Acil satın almalar neden
// arttı?" gibi bir senaryoda seçenek sunmak beklenmez. Rubriğe altıncı boyut olarak eklense bütün senaryoların
// ağırlıkları, değerlendirme sürümü (GH-035) ve uzman setiyle karşılaştırma değişirdi. Bu yüzden:
//   - yalnız "Ekip yönetimi" alanındaki senaryolarda hesaplanır,
//   - değerlendirici modele sorulmaz, soru metninden kurallarla bulunur (istem ve sürüm özeti değişmez,
//     ek API çağrısı yok),
//   - raporda "puana girmez" etiketiyle, dayandığı soruların metniyle gösterilir.
// Kurallar kaba bir kalıp eşleştirmesidir; amaç katılımcıya bu üç davranışı hatırlatmak, ölçmek değil.

export const YAKLASIM_ALANI = 'Ekip yönetimi';

const KURALLAR = {
  tr: {
    gerekce: /çünkü|bu yüzden|bu nedenle|amacım|sormamın (sebebi|nedeni)|bunu (şunun için|bu yüzden) soruyorum|şunun için soruyorum|nedenini (açıklayayım|anlatayım)/,
    davet: /sormak iste(diğin|rsin|r misin)|sorman(ı| gereken)|merak ettiğin|aklına takılan|soru(n|ların) var mı|bana (neler )?sormak|fikrin|görüşün|ne düşünürsün|nasıl görüyorsun/,
    secenek: /(^|\s)(mı|mi|mu|mü)(\s|,).*yoksa|ister(sin|misin).*ya da|hangisi(ni)?( |\?|$)|seçenek|alternatif|tercih|seçebil|seçmek ister/,
  },
  en: {
    gerekce: /because|the reason i('m| am) asking|i('m| am) asking (this )?(so|because)|so that you|let me explain why/,
    davet: /(anything|what) (would you like|do you want) to ask|questions? (do you have|for me|about this)|what's on your mind|your (view|opinion|thoughts)|how do you see/,
    secenek: /\bor would you\b|\bor do you\b|which (one|would you)|option|alternative|prefer|would you rather|choose/,
  },
};

/**
 * Soru metinlerinden üç davranışın geçtiği soru numaralarını bulur.
 * @returns {null | { gerekce: number[], davet: number[], secenek: number[], soruSayisi: number }}
 *          Senaryo Ekip yönetimi değilse null (rapora hiç eklenmez).
 */
export function yaklasimNotu({ senaryo, gecmis = [], dil = 'tr' }) {
  if (senaryo?.alan !== YAKLASIM_ALANI || !gecmis.length) return null;
  const k = KURALLAR[dil === 'en' ? 'en' : 'tr'];
  const kucuk = (s) => String(s || '').toLocaleLowerCase(dil === 'en' ? 'en' : 'tr');
  const bul = (desen) => gecmis.map((t, i) => (desen.test(kucuk(t.soru)) ? i + 1 : 0)).filter(Boolean);
  return { gerekce: bul(k.gerekce), davet: bul(k.davet), secenek: bul(k.secenek), soruSayisi: gecmis.length };
}
