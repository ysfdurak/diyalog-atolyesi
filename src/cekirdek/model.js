// Model katmanı: çekirdeğin geri kalanı yalnızca iki fonksiyon görür.
//   model.karakter({ senaryo, gecmis, soru, acilanlar, dil })   → { cevap, acilan: [kimlik] }
//   model.degerlendir({ senaryo, gecmis, acilanlar, tahmin, dil }) → ham değerlendirme (puanlama.js düzeltir)
// dil: 'tr' (varsayılan) ya da 'en' (İngilizce: karakter İngilizce konuşur, rapor İngilizce yazılır).
// İki uygulama var: Anthropic API (yayın) ve sahte model (testler ve anahtarsız yerel deneme).
import { DEGERLENDIRICI_ARACI, DEGERLENDIRICI_ARACI_EN, DEGERLENDIRICI_ARACI_EN_TAM, DEGERLENDIRICI_ISTEMI, DEGERLENDIRICI_ISTEMI_EN, DEGERLENDIRICI_ISTEMI_EN_TAM, degerlendirmeMesaji, karakterAraci, karakterIstemi } from './istemler.js';
import { soruBicimi } from '../../web/soru-bicimi.js';

/**
 * Model çağrısı hatası. `kod` nedeni söyler:
 *   kredi  → Anthropic hesabında kredi bitti (yükleme yapılana kadar düzelmez)
 *   yetki  → API anahtarı geçersiz ya da yetkisiz
 *   gecici → yoğunluk, zaman aşımı, ağ; bir süre sonra kendiliğinden düzelir
 *   istek  → diğer (ör. yanlış model adı, beklenmeyen cevap)
 */
export class ModelHatasi extends Error {
  constructor(mesaj, { kod = 'istek' } = {}) {
    super(mesaj);
    this.kod = kod;
  }
}

/** Başarısız API cevabını sınıflandırır. Kredi hatası sürüme göre 402 ya da 400 + "credit balance" metniyle gelebilir. */
async function hataSinifi(yanit) {
  let tur = '', mesaj = '';
  try {
    const govde = await yanit.json();
    tur = String(govde?.error?.type || '');
    mesaj = String(govde?.error?.message || '');
  } catch { /* gövde yok ya da JSON değil */ }
  if (yanit.status === 402 || tur === 'billing_error' || /credit balance|billing/i.test(mesaj)) return 'kredi';
  if (yanit.status === 401 || yanit.status === 403) return 'yetki';
  return 'istek';
}

const API = 'https://api.anthropic.com/v1/messages';

/**
 * @param {object} o
 * @param {string} o.apiKey
 * @param {string} o.karakterModeli        hızlı ve ucuz model (karakter cevapları)
 * @param {string} o.degerlendiriciModeli  rapor kalitesini belirleyen model
 * @param {typeof fetch} [o.fetch]         testlerde sahte fetch verilir
 * @param {(kayit: object) => void} [o.kullanim]  token kullanımını kaydetmek için
 */
export function anthropicModel({ apiKey, karakterModeli, degerlendiriciModeli, fetch: f = fetch, zamanAsimiMs = 30_000, kullanim = () => {} }) {
  async function cagir({ model, system, messages, arac, maxTokens, tur }) {
    const govde = JSON.stringify({
      model,
      max_tokens: maxTokens,
      system,
      messages,
      tools: [arac],
      tool_choice: { type: 'tool', name: arac.name }, // model serbest metin yazamaz, aracı doldurmak zorunda
    });
    let sonHata;
    for (let deneme = 0; deneme < 2; deneme++) {
      try {
        const yanit = await f(API, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
          body: govde,
          signal: AbortSignal.timeout(zamanAsimiMs),
        });
        if (yanit.status === 429 || yanit.status >= 500) {
          sonHata = new ModelHatasi(`Model servisi yoğun (HTTP ${yanit.status}).`, { kod: 'gecici' });
          await new Promise((r) => setTimeout(r, 800));
          continue; // geçici hata: bir kez daha dene
        }
        if (!yanit.ok) {
          const kod = await hataSinifi(yanit);
          throw new ModelHatasi(`Model isteği reddedildi (HTTP ${yanit.status}, ${kod}).`, { kod });
        }
        const veri = await yanit.json();
        kullanim({ tur, model, girdi: veri.usage?.input_tokens || 0, cikti: veri.usage?.output_tokens || 0 });
        const blok = (veri.content || []).find((b) => b.type === 'tool_use' && b.name === arac.name);
        if (!blok || typeof blok.input !== 'object') throw new ModelHatasi('Model beklenen biçimde cevap vermedi.');
        return blok.input;
      } catch (err) {
        if (err instanceof ModelHatasi && err.kod !== 'gecici') throw err;
        sonHata = err instanceof ModelHatasi ? err : new ModelHatasi(`Model servisine ulaşılamadı (${err.name}).`, { kod: 'gecici' });
      }
    }
    throw sonHata;
  }

  return {
    ad: 'anthropic',
    degerlendiriciModeli,
    async karakter({ senaryo, gecmis, soru, acilanlar, dil = 'tr' }) {
      const messages = [];
      for (const t of gecmis) {
        messages.push({ role: 'user', content: t.soru }, { role: 'assistant', content: t.cevap });
      }
      messages.push({ role: 'user', content: soru });
      const girdi = await cagir({
        model: karakterModeli, system: karakterIstemi(senaryo, acilanlar, dil), messages,
        arac: karakterAraci(senaryo), maxTokens: 400, tur: 'karakter',
      });
      return { cevap: girdi.cevap, acilan: girdi.acilan_bilgiler };
    },
    degerlendir({ senaryo, gecmis, acilanlar, tahmin, dil = 'tr' }) {
      const en = dil === 'en';
      const tam = en && senaryo.icerik_dili === 'en'; // tam İngilizce senaryo: çeviri yok
      const [system, arac] = !en ? [DEGERLENDIRICI_ISTEMI, DEGERLENDIRICI_ARACI]
        : tam ? [DEGERLENDIRICI_ISTEMI_EN_TAM, DEGERLENDIRICI_ARACI_EN_TAM] : [DEGERLENDIRICI_ISTEMI_EN, DEGERLENDIRICI_ARACI_EN];
      return cagir({
        model: degerlendiriciModeli, system,
        messages: [{ role: 'user', content: degerlendirmeMesaji({ senaryo, gecmis, acilanlar, tahmin, dil }) }],
        // Çeviri alanları da dolduğunda çıktı payı daha geniş.
        arac, maxTokens: en && !tam ? 3200 : 1800, tur: 'degerlendirme',
      });
    },
  };
}

const kucuk = (s) => String(s).toLocaleLowerCase('tr');
// İngilizce metinde Türkçe küçük harf kuralı "I"yı "ı" yapar; İngilizce eşleştirme kendi kuralıyla.
const kucukEn = (s) => String(s).toLocaleLowerCase('en');

/**
 * Sahte model: API anahtarı olmadan çalışır. Kural tabanlıdır, yapay zekâ değildir.
 * Karakter: soruda bir gizli bilginin "ipucu_kelimeler"i geçiyorsa o bilgiyi söyler.
 * Değerlendirici: soru kalıplarına bakarak etiketler. Testler ve yerel deneme içindir.
 */
export function sahteModel() {
  // Açık uçlu / yönlendirici kuralları web/soru-bicimi.js'te (rapordaki hızlı kontrolle ortak). Tam İngilizce senaryoda
  // ipucu kelimeleri İngilizce olduğundan sahte karakter İngilizce soruya bilgi açar; İngilizce dosyası olmayan
  // senaryoda (Türkçe ipuçları) açmaz.
  const EN = {
    belirsiz: "Maybe, I'm not really sure.", bilmiyorum: "I don't know; I can't say anything specific.",
    acikNot: 'An open question with none of the known leading patterns.', belirsizNot: 'Open. A "why" aimed at a person can sound like curiosity or like blame; this rule cannot tell which.', kapaliNot: 'This question can be brushed off with a short answer.',
    varsayimNot: 'This question supplies the reason itself; the other person only agrees or disagrees.', suclamaNot: 'This question carries blame; the other person gets defensive instead of explaining.',
    derinlesme: 'You followed up on some answers; others were left hanging.', tekSoru: 'You asked only one question; there was no second question to follow up with.',
    sonuc5: 'Your guess matches the root cause.', sonuc3: 'You caught one of the main causes.', sonuc1: 'Your guess stayed on the surface.',
    ozet: 'This report was produced with simple rules in the no-AI trial mode.',
  };
  return {
    ad: 'sahte',
    async karakter({ senaryo, soru, acilanlar, dil = 'tr' }) {
      if (dil === 'en') {
        const s = kucukEn(soru);
        const b = soruBicimi(soru, 'en');
        const acik = b.acik && !b.yonlendirici;
        const aday = senaryo.gizli_bilgiler.find((b) => !acilanlar.includes(b.id) && (b.ipucu_kelimeler || []).some((k) => s.includes(kucukEn(k))));
        if (aday && acik) return { cevap: aday.bilgi, acilan: [aday.id] };
        return { cevap: aday ? EN.belirsiz : EN.bilmiyorum, acilan: [] };
      }
      const s = kucuk(soru);
      const b = soruBicimi(soru, 'tr');
      const acik = b.acik && !b.yonlendirici;
      const aday = senaryo.gizli_bilgiler.find(
        (b) => !acilanlar.includes(b.id) && (b.ipucu_kelimeler || []).some((k) => s.includes(kucuk(k))),
      );
      if (aday && acik) return { cevap: aday.bilgi, acilan: [aday.id] };
      if (aday) return { cevap: 'Olabilir, tam emin değilim.', acilan: [] };
      return { cevap: senaryo.yaniltici_ipuclari[0] || 'Bilmiyorum, belirli bir şey söyleyemem.', acilan: [] };
    },
    async degerlendir({ senaryo, gecmis, tahmin, dil = 'tr' }) {
      const en = dil === 'en';
      const kk = en ? kucukEn : kucuk;
      const sorular = gecmis.map((t, i) => {
        const { acik, yonlendirici, suclama, belirsiz } = soruBicimi(t.soru, dil);
        const not = suclama
          ? (en ? EN.suclamaNot : 'Bu soru suçlama taşıyor; karşındaki anlatmak yerine savunmaya geçer.')
          : yonlendirici ? (en ? EN.varsayimNot : 'Bu soru nedeni kendisi söylüyor; karşındakine yalnızca onaylamak ya da karşı çıkmak kalıyor.')
            : !acik ? (en ? EN.kapaliNot : 'Bu soru kısa bir cevapla geçiştirilebiliyor.')
              : belirsiz ? (en ? EN.belirsizNot : 'Açık uçlu. Kişiye yönelen "neden" merak gibi de hesap sorma gibi de duyulabilir; bu kural ikisini ayıramaz.')
                : (en ? EN.acikNot : 'Açık uçlu bir soru; bilinen yönlendirme kalıplarını taşımıyor.');
        return {
          no: i + 1,
          tur: acik ? 'acik' : 'kapali',
          yonlendirici,
          not,
          daha_iyi: acik && !yonlendirici ? '' : senaryo.ideal_sorular[i % senaryo.ideal_sorular.length],
        };
      });
      const t = kk(tahmin || '');
      const isabet = (senaryo.kok_neden_kelimeler || []).filter((k) => t.includes(kk(k))).length;
      const ham = {
        sorular,
        derinlesme: {
          puan: gecmis.length > 1 ? 3 : 2, yorum: gecmis.length > 1 ? 'Bazı cevapların peşine düştün, bazıları havada kaldı.' : 'Tek soru sordun; aldığın cevabın peşine düşecek ikinci bir soru olmadı.',
          // Önceki cevaptan en az bir kelimeyi (5+ harf) kullanan sorular derinleşme dayanağıdır.
          dayanak_sorular: gecmis.map((t, i) => (i && kk(gecmis[i - 1].cevap).split(/[^\p{L}]+/u).filter((w) => w.length >= 5).some((w) => kk(t.soru).includes(w)) ? i + 1 : 0)).filter(Boolean).slice(0, 3),
        },
        sonuc: {
          dayanak: (senaryo.kok_neden_kelimeler || []).find((k) => t.includes(kk(k))) || '',
          puan: isabet >= 2 ? 5 : isabet === 1 ? 3 : 1,
          yorum: isabet >= 2 ? 'Tahminin kök nedenle örtüşüyor.' : isabet === 1 ? 'Ana nedenlerden birini yakaladın.' : 'Tahminin yüzeyde kaldı.',
        },
        ozet: 'Bu rapor yapay zekâsız deneme modunda, basit kurallarla üretildi.',
      };
      if (!en) return ham;
      // İngilizce: sabit metinler İngilizce; "cevir" verilmez (sahte model çeviremez). Tam İngilizce senaryoda
      // gerek de yok; İngilizce dosyası olmayan senaryoda rapor Türkçe senaryo metnine düşer.
      ham.derinlesme.yorum = gecmis.length > 1 ? EN.derinlesme : EN.tekSoru;
      ham.sonuc.yorum = { 5: EN.sonuc5, 3: EN.sonuc3, 1: EN.sonuc1 }[ham.sonuc.puan];
      ham.ozet = EN.ozet;
      return ham;
    },
  };
}
