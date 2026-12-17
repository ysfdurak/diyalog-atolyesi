// Sorunun biçimine bakan kurallar: açık uçlu mu, varsayım ya da suçlama taşıyor mu.
// Tek kaynak: hem rapordaki "Bu soruyu yeniden dene" (web/app.js) hem yapay zekâsız deneme modu (src/cekirdek/model.js)
// bu dosyayı kullanır; iki kopya Aralık 2026'da aynı yanlışı iki yerde birden yapıyordu. Türkçe ve İngilizce kurallar
// yan yana durur: aynı sorunun iki dildeki hükmü aynı olmalı (tests/soru-bicimi.test.js karşılıklı soruları dener).
// Kaba kalıp eşleştirmesidir, anlamı bilmez; bu yüzden hüküm veren metinler "kalıp" demeli, "iyi soru" dememeli.

// \b Türkçe harfleri bilmez; sözcük sınırı harf olmayan karakterle kurulur.
const tr = (govde) => new RegExp(`(?<!\\p{L})(?:${govde})`, 'u');
const trTam = (govde) => new RegExp(`(?<!\\p{L})(?:${govde})(?!\\p{L})`, 'u');

const TR = {
  acik: [
    trTam('ne|neler|neyi|neyin|neye|neden|niye|niçin|nasıl|nasıldı|nasıldır|hangi(?:si|leri|sini|lerini)?|kim|kimi|kime|kimin|kimler|nerede|nereye|nereden|neresi'),
    /anlat|bahseder|açıklar/, trTam('örnek ver\\p{L}*'),
  ],
  // Hazır cevap: nedeni soran kişi söylüyor.
  varsayim: [/değil mi|öyle değil|motivasyon|yüzünden mi|fiyat(tan)? mı/],
  // Kişiye yapıştırılan kusur
  kusur: [tr('isteksiz|tembel|beceriksiz|sorumsuz|dikkatsiz|özensiz|umursamaz|ilgisiz|suç')],
};
const TR_NEDEN = trTam('neden|niye|niçin');
const TR_GENELLEME = trTam('hep|hiç|hiçbir|sürekli|her zaman|daima|asla');
// "yapmıyorsunuz", "söylemedin", "bakmazsınız"
const TR_SEN_OLUMSUZ = /\p{L}m(?:[ıiuü]yorsun(?:uz)?|[ae]d[ıi]n(?:[ıi]z)?|[ae]zs[ıi]n(?:[ıi]z)?)(?!\p{L})/u;
// "kalıyorsunuz" her yerde; "kaldınız" yalnız cümle sonunda (yoksa "kadın", "altın" da yakalanır)
const TR_SEN = /\p{L}yorsun(?:uz)?(?!\p{L})|\p{L}{2}[dt][ıiuü]n[ıiuü]z\s*\??$/u;

const EN = {
  // "kaç" ve "how many" tek sayıyla cevaplanır: rubrikte (istemler.js) ve uzman setinde kapalı sayılır
  acik: [/(?<![a-z])(what|how(?! many\b)|why|which|who|whom|whose|where|when)(?![a-z])/, /tell me|describe|explain|walk me/, /give (me |us )?(an?|some) (\w+ )?example/],
  varsayim: [
    /\b(is|are|was|were|do|does|did|have|has|had|wo|ca|could|should|would)n't (it|they|he|she|you|we|there|that)\s*\?*$/, // ", isn't it?"
    /^(and |so |but )?(is|are|was|were|do|does|did|have|has|wo|ca|could|should|would)n't\b/, // "Isn't the shift plan the problem?"
    /don't you think|motivation|is it the price/,
    /^(?!.*(?<![a-z])(what|how|why|which|who|where|when)(?![a-z])).*(\bright\s*\?*$|because of)/,
  ],
  kusur: [/\b(lazy|incompeten(t|ce)|careless|irresponsible|sloppy|unwilling|negligent|fault|to blame)\b/],
};
const EN_NEDEN = /(?<![a-z])why(?![a-z])/;
const EN_GENELLEME = /\b(always|never|ever|constantly|keep|all the time)\b/;
const EN_SEN = /\byou\b/;
// "Why don't you do…", "Why didn't you…"; "Why don't you tell me…" davettir
const EN_SEN_OLUMSUZ = /why (did|are|were|have|had|ca|could|wo|would)n't you\b|why don't you\b(?! (tell|show|walk|explain|describe|share|start)\b)|why (do|did|are|were|have|can|could) you not\b/;

const ingilizce = (dil) => dil === 'en';
export const kucukHarf = (metin, dil) => String(metin ?? '').toLocaleLowerCase(ingilizce(dil) ? 'en' : 'tr').replace(/[’‘]/g, "'").trim();

/** "Neden hep geç kalıyorsunuz?", "Why don't you do your job?", "Ekip tembel mi?" */
function suclama(k, dil) {
  if (ingilizce(dil)) {
    return EN.kusur.some((r) => r.test(k)) || EN_SEN_OLUMSUZ.test(k) || (EN_NEDEN.test(k) && EN_SEN.test(k) && EN_GENELLEME.test(k));
  }
  return TR.kusur.some((r) => r.test(k)) || (TR_NEDEN.test(k) && (TR_SEN_OLUMSUZ.test(k) || (TR_GENELLEME.test(k) && TR_SEN.test(k))));
}

/**
 * @returns {{acik: boolean, yonlendirici: boolean, suclama: boolean, zaman: boolean, olcu: boolean, ornek: boolean, coklu: boolean}}
 *   yonlendirici: varsayım ya da suçlama; suclama: yönlendiriciliğin nedeni kişiyi suçlamak
 */
export function soruBicimi(metin, dil = 'tr') {
  const k = kucukHarf(metin, dil);
  const kural = ingilizce(dil) ? EN : TR;
  const suclayan = suclama(k, dil);
  const ortak = {
    acik: kural.acik.some((r) => r.test(k)),
    yonlendirici: suclayan || kural.varsayim.some((r) => r.test(k)),
    suclama: suclayan,
    coklu: (k.match(/\?/g) || []).length > 1,
  };
  // "vardiya/shift" zaman ifadesi değildir: "vardiya planı" bir konudur.
  if (ingilizce(dil)) {
    return {
      ...ortak,
      zaman: /\b(when|dates?|weeks?|days?|months?|today|yesterday|last (\d+|few|two|three|time)|before|ago|hours?|o'clock)\b/.test(k),
      olcu: /\bhow (many|much|often|long)\b|%|\b(percent(age)?|rate|numbers?|count|time it takes)\b/.test(k),
      ornek: /\b(examples?|specific|concrete|last time|once|tell me about|walk me)\b/.test(k),
    };
  }
  return {
    ...ortak,
    zaman: /ne zaman|\bay(dan|da|ın|lar)?\b|son (\d+|birkaç|iki|üç)/.test(k) || tr('tarih|hafta|gün(?!cel|dem)|bugün|dün(?!ya)|geçen|saat').test(k) || tr('önce(?:si|sinde)?(?!\\p{L})').test(k),
    olcu: trTam('kaç|kaçı|kaçta').test(k) || /ne kadar/.test(k) || tr('yüzde|oran|sayı(?!n)|adet|süre(?!k)').test(k),
    ornek: /örnek|somut|en son|bir kez|anlatır mısın|anlatabilir/.test(k),
  };
}
