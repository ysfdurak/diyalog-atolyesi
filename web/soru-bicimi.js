// Sorunun biçimine bakan kurallar: açık uçlu mu, varsayım ya da suçlama taşıyor mu.
// Tek kaynak: hem rapordaki "Bu soruyu yeniden dene" (web/app.js) hem yapay zekâsız deneme modu (src/cekirdek/model.js)
// bu dosyayı kullanır; iki kopya Aralık 2026'da aynı yanlışı iki yerde birden yapıyordu. Türkçe ve İngilizce kurallar
// yan yana durur: aynı sorunun iki dildeki hükmü aynı olmalı (tests/soru-bicimi.test.js karşılıklı soruları dener).
// Üç hüküm vardır: yönlendirici (kesin kalıp), belirsiz (kişiye yönelen "neden": suçlama da olabilir, süreç sorusu da),
// tarafsız. Yanlış alarm kaçırmaktan ağırdır: tarafsız soruyu suçlamak kullanıcıya yanlış şey öğretir ve cevabı kapatır.
// Emin olunmayan soru ne övülür ne suçlanır. Kuralı değiştirirken tests/soru-kumesi.json'daki çiftler ölçüdür.

// \b Türkçe harfleri bilmez; sözcük sınırı harf olmayan karakterle kurulur.
const tr = (govde) => new RegExp(`(?<!\\p{L})(?:${govde})`, 'u');
const trTam = (govde) => new RegExp(`(?<!\\p{L})(?:${govde})(?!\\p{L})`, 'u');

const TR = {
  acik: [
    trTam('ne|neler|neyi|neyin|neye|neden|niye|niçin|nasıl|nasıldı|nasıldır|hangi(?:si|leri|sini|lerini)?|kim|kimi|kime|kimin|kimde|kimden|kimle|kimler|nerede|nereye|nereden|neresi'),
    /anlat|bahseder|açıklar/, trTam('örnek ver\\p{L}*'),
  ],
  // Hazır cevap: nedeni soran kişi söylüyor.
  varsayim: [/değil mi(?!\p{L})/u, /yüzünden mi|fiyat(tan)? mı/],
  // Yalnız evet/hayır sorusunda hazır cevaptır: "Ekip isteksiz mi?" evet, "Müşteriler ödemeye neden isteksiz?" hayır
  kapaliVarsayim: [tr('motivasyon|isteksiz(?!lik)|dikkatsiz(?!lik)|özensiz(?!lik)')],
  // Tek başına kişiyi suçlayan kalıplar. "arıza", "suçlama", "dikkatsizlik hatası" burada yoktur.
  suclama: [
    tr('(?:tembel|beceriksiz|sorumsuz|umursamaz)(?!li[kğ])'),
    trTam('(?:senin|sizin|kimin|ekibin|onun|onların) (?:suç|hata|kabahat)(?:u|ı|un|unuz|ın|ınız|n|nız|sı|ları)?(?! olmay| değil(?! mi))'), trTam('suçlu (?:kim|sen|siz|o|onlar)|kim suçlu'),
    /(?<!\p{L})(?:işini|görevini)(?:zi)? (?:bilm|yapm)[ıiuü]yor mu/u,
    // Ön test 18 Aralık 2026: "sizin yüzünüzden", "hata kimde", "bu saçmalık" kişiyi suçlar ("kim sorumlu" süreç sorusu olabilir, burada yok).
    trTam('(?:senin|sizin|onun|onların|ekibin) yüzün(?:üz)?den'), trTam('(?:hata|suç|kabahat) kimde'), tr('saçmalı[kğ]|rezalet'),
    // Tur 2 (19 Aralık 2026): "senin ihmalin", "yine mi yanlış doldurdun", "nasıl gözden kaçırırsın" tarafsız ya da övülen soru sayılıyordu.
    tr('ihmal(?:in|iniz)(?!\\p{L})'), /(?<!\p{L})yine mi (?:\p{L}+ )?(?:yanlış|eksik|hatalı)/u, trTam('nasıl (?:\\p{L}+ ){0,2}gözden kaçır(?:ırsın|ırsınız|dın|dınız)'),
  ],
  // "neden" ile aynı cümlecikte suçlama sayılanlar
  nedenSuclama: [
    trTam('(?:işini|işinizi|görevini|görevinizi) (?:\\p{L}+ ){0,2}(?:yapm|bilm|ciddiye alm)\\p{L}+'),
    /(?:yavaş|kötü|ilgisiz|isteksiz|dikkatsiz|özensiz|dağınık|düzensiz)s[ıiuü]n(?:[ıiuü]z)?(?!\p{L})/u,
    trTam('(?:söyleme|bildirme|uyarma|haber verme)d[ıi]n(?:[ıi]z)?'),
    trTam('(?:kural|talimat|prosedür)\\p{L}* uym(?:uyorsun|adın)(?:uz|ız)?|söz\\p{L}+ tutm(?:uyorsun|adın)(?:uz|ız)?'),
  ],
  // Genelleme ("hep", "bu kadar") ile kusur eylemi birlikteyse ve özne karşıdaki kişiyse
  genelleme: trTam('hep|hiç|sürekli|her zaman|daima|asla|yine'),
  kusurEylemi: trTam('(?:geç kal|gecik|unut|hata yap|hatayı yap|yanlış yap|yanlışı yap|şikâyet ed|şikayet ed|bahane bul|bahane üret|dinlem|dikkat etm)(?:[ıiuü]yorsun|t[ıiuü]n|d[ıiuü]n|[ae]d[ıi]n)(?:[ıiuü]z)?'),
};
const TR_NEDEN = trTam('neden|niye|niçin');
// Özne kişi mi? Öyleyse "neden" hesap sorma gibi duyulabilir: belirsiz.
const TR_KISI = /\p{L}(?:yorsun(?:uz)?|yorlar|s[ıiuü]n[ıiuü]z|[dt][ıiuü]lar|[dt]iler)(?!\p{L})|\p{L}{2}[dt][ıiuü]n(?:[ıiuü]z)?$|(?<!\p{L})(?:eki[pb]|personel|çalışan|operatör|eleman)/u;
// "Bu kadar dağınık çalışmanın sebebi ne?": kusur sıfatı kişiye mi, makineye mi; emin olunmaz, övülmez (ön test 18 Aralık 2026).
const TR_KUSUR = /bu kadar (?:yavaş|kötü|dağınık|düzensiz|özensiz|dikkatsiz|ilgisiz|isteksiz)(?:s[ıiuü]n(?:[ıiuü]z)?(?!\p{L})| (?:çalışma|davranma)\p{L}*)|bu kadar baştan savma/u;
// "Fark etmediniz mi?", "Akşam sayım yok mu?", "Bunu nasıl fark etmezsiniz?"
const TR_OLUMSUZ = /\p{L}m[ae]d[ıi](?:n(?:[ıi]z)?)? m[ıi]|\p{L}m[ıiuü]yor mu|(?<!\p{L})yok mu|(?<!\p{L})hiç mi|nasıl .*m[ae]zs[ıi]n/u;

const ACIK_EN = /(?<![a-z])(what(?! time\b)|how(?! many\b)|why|which|who|whom|whose|where|when)(?![a-z])/;
const EN = {
  // "kaç"/"how many" ve "saat kaçta"/"what time" tek sayıyla cevaplanır: rubrikte (istemler.js) ve uzman setinde kapalı
  acik: [ACIK_EN, /tell me|describe|explain|walk me/, /give (me |us )?(an?|some) (\w+ )?example/],
  varsayim: [
    /, (and |so )?(is|are|was|were|do|does|did|have|has|had|wo|ca|could|should|would)n't (it|they|he|she|you|we|there|that)\s*\?*$/,
    /^(and |so |but )?(is|are|was|were)n't (?!there\b)/, // "Isn't the shift plan the problem?"
    /don't you think|is it the price|, right\s*\?*$/,
  ],
  kapaliVarsayim: [/\bmotivation\b|\b(unwilling|careless|sloppy)\b|because of/],
  suclama: [
    /\b(lazy|incompetent|irresponsib(le|ly))\b/,
    /(?<!\b(?:not|isn't|wasn't|never) )\b(your|their|whose|his|her|the team's) (own )?fault\b|\b(who('s| is|'re| are)|you('re| are)?|they('re| are)?|are you|are they) (really )?to blame\b/,
    /^do(n't| not) you know (how to do )?your job/,
    /\bwho (messed|screwed) (this|it|that|things) up\b/,
    /\byour (own )?negligence\b/, /\b(wrong|wrongly|incorrectly) again\b|\bagain (wrong|wrongly|incorrectly)\b/, /\bhow (could|can|did) you (\w+ ){0,2}(miss|overlook)\b/,
  ],
  nedenSuclama: [
    /(?:(?<!\bca|\bcould)n't|never) (\w+ ){0,2}(do|know|take) (your|its|their|his|her) (job|work|duty|duties)\b/,
    /why are you (always |so |such |being )+(slow|late|bad|indifferent|unwilling|careless|sloppy|messy|disorgani[sz]ed)\b/,
    /why (didn't|did) you (not |never )?(tell|warn|inform|say|let (me|us|anyone|anybody) know)\b/,
    /why (don't|didn't) you (ever )?(follow the (rules|instructions|procedures?)|keep your (word|promises?))/,
  ],
  genelleme: /\b(always|never|ever|constantly|again|keep)\b/,
  kusurEylemi: /why (?:do|did|are|were|have) you (always |constantly |never |ever )?(keep |have to )?(were |are |be |being |arriving |coming |arrive |come )?(always |constantly )?(late\b|forget|mak(e|ing) (the same |excuses|mistakes)|complain|listen|pay(ing)? attention)/,
};
const EN_NEDEN = /(?<![a-z])why(?![a-z])/;
const EN_KUSUR = /\bso (slow(ly)?|bad(ly)?|mess(y|ily)|sloppy|sloppily|careless(ly)?|disorgani[sz]ed|unwilling|half-hearted(ly)?)\b/;
const EN_KISI = /\b(you|they|team|staff|workers?|employees?|operators?)\b/;
// "Why don't you tell me…" davettir
const EN_DAVET = /why don't you (tell|show|walk|explain|describe|share|start)\b/;
const EN_OLUMSUZ = /^(and |so |but )?(is|are|was|were|do|does|did|have|has|wo|ca|could|should|would)n't\b|how (could|can) you not\b/;

// Soru karşıdaki kişiye mi yöneliyor? Kalıp listesi hiç tamamlanmaz (18 ve 19 Aralık'ta eklenen kalıplardan sonra 20 yeni kötü
// sorunun 12'si yine "tarafsız" çıktı). Bu yüzden kişiye yönelen soruya hiç "Tarafsız" denmez, övülmez: tonuna yazan bakar.
// Davet ("anlatır mısınız") kişiye yönelse de suçlama taşımaz; önce metinden çıkarılır.
const TR_DAVETLER = /(?:anlat|açıkla|göster|paylaş|bahsed|örnek ver|tarif ed)\p{L}* m[ıi]s[ıi]n(?:[ıi]z)?/gu;
const TR_KISIYE = /(?<!\p{L})(?:sen|siz|sence|sizce|seni|sizi|sana|size|senin|sizin|sende|sizde|kim(?:i|in|e|de|den|ler|leri|se)?|hâlâ|hala|isim ver|ekibin|ekipten|personel\p{L}*|operatör\p{L}*|eleman\p{L}*)(?!\p{L})|\p{L}(?:s[ıiuü]n(?:[ıiuü]z)?|[dt][ıiuü]n(?:[ıiuü]z)?|n[ıiuü]z)(?!\p{L})|m[ıi]s[ıi]n/u;
const EN_DAVETLER = /(?:can|could|would|will) you (?:please )?(?:tell|show|walk|explain|describe|share|give)\b|why don't you (?:tell|show|walk|explain|describe|share)\b/g;
const EN_KISIYE = /\b(?:you|your|yours|who|whom|whose|still|staff|employees?|operators?|workers?)\b/;
const kisiyeMi = (k, en) => (en ? EN_KISIYE.test(k.replace(EN_DAVETLER, ' ')) : TR_KISIYE.test(k.replace(TR_DAVETLER, ' ')));

const ingilizce = (dil) => dil === 'en';
export const kucukHarf = (metin, dil) => String(metin ?? '').toLocaleLowerCase(ingilizce(dil) ? 'en' : 'tr').replace(/[’‘]/g, "'").trim();

/** Kesin suçlama. Genelleme ve kusur aynı cümlecikte aranır: "Arıza neden hiç raporlanmıyor, nasıl takip ediyorsunuz?" suçlama değildir. */
function suclama(k, kural, neden) {
  if (kural.suclama.some((r) => r.test(k))) return true;
  return k.split(/[,;.?!]+/).map((c) => c.trim()).some((c) => neden.test(c) && !/ diye sor/.test(c)
    && (kural.nedenSuclama.some((r) => r.test(c)) || (kural.genelleme.test(c) && kural.kusurEylemi.test(c))));
}

/**
 * @returns {{acik: boolean, yonlendirici: boolean, suclama: boolean, kisiye: boolean, belirsiz: boolean, zaman: boolean, olcu: boolean, ornek: boolean, coklu: boolean}}
 *   yonlendirici: kesin varsayım ya da suçlama; suclama: yönlendiriciliğin nedeni kişiyi suçlamak;
 *   kisiye: soru karşıdaki kişiye yöneliyor; kural tonu ayırt edemez, "tarafsız" denmez ve övülmez
 *   belirsiz: yönlendirici sayılmaz ama övülmez de (kişiye yönelen "neden", olumsuz soru)
 */
export function soruBicimi(metin, dil = 'tr') {
  const k = kucukHarf(metin, dil);
  const en = ingilizce(dil);
  const kural = en ? EN : TR;
  const acik = kural.acik.some((r) => r.test(k));
  const suclayan = suclama(k, kural, en ? EN_NEDEN : TR_NEDEN);
  const yonlendirici = suclayan || kural.varsayim.some((r) => r.test(k)) || (!acik && kural.kapaliVarsayim.some((r) => r.test(k)));
  const kisiyeNeden = k.split(/[,;.?!]+/).map((c) => c.trim()).some((c) => (en ? EN_NEDEN : TR_NEDEN).test(c) && (en ? EN_KISI : TR_KISI).test(c));
  const ortak = {
    acik,
    yonlendirici,
    suclama: suclayan,
    kisiye: kisiyeMi(k, en),
    belirsiz: !yonlendirici && !(en && EN_DAVET.test(k)) && (kisiyeNeden || (en ? EN_OLUMSUZ : TR_OLUMSUZ).test(k) || (en ? EN_KUSUR.test(k) && /\b(you|your)\b/.test(k) : TR_KUSUR.test(k))),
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
