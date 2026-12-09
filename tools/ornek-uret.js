// Ana sayfadaki "Örnek oturumu izle" raporunu üretir: web/ornek-oturum.json ve İngilizcesi web/ornek-oturum-en.json
// Konuşma ve etiketler elle yazılmıştır (gerçek bir kullanıcıya ait değildir); skor gerçek puanlama koduyla hesaplanır.
// Rubrik ya da senaryo değişirse yeniden çalıştır: npm run ornek
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ingilizceOzetYukle, senaryolariYukle } from '../src/cekirdek/senaryolar.js';
import { oturumServisi } from '../src/cekirdek/oturum.js';

const kok = join(dirname(fileURLToPath(import.meta.url)), '..');
const ADIMLAR = [
  { soru: 'Ekip son zamanlarda isteksiz mi çalışıyor?', cevap: 'Biraz yorgunluk var tabii, gece çalışmak kolay değil.', acilan: [],
    tur: 'kapali', yonlendirici: true, not: 'Soru, nedeni baştan "isteksizlik" olarak varsayıyor; Serkan da hazır cevaba sığındı.', daha_iyi: 'Son haftalarda gece vardiyasında işler nasıl gidiyor?' },
  { soru: 'Verim düşmeden hemen önce depoda ne değişti?', cevap: 'Üç hafta kadar önce yeni adresleme düzenine geçildi. Gündüz ekibine eğitim verildi ama bize sıra gelmedi.', acilan: ['adresleme'],
    tur: 'acik', yonlendirici: false, not: 'Zamanlamayı soran açık bir soru; ilk kritik bilgiyi ortaya çıkardı.', daha_iyi: '' },
  { soru: 'Eğitim almadan yeni düzende toplayıcılar en çok nerede zorlanıyor?', cevap: 'Sık sık "adres bulunamadı" hatası alıyorlar. Ürünü aramakla vakit geçiyor.', acilan: ['adres-hatasi'],
    tur: 'acik', yonlendirici: false, not: 'Bir önceki cevabın üzerine kurulu; derinleşmenin iyi bir örneği.', daha_iyi: '' },
  { soru: 'Bu hata gündüz vardiyasında da oluyor mu?', cevap: 'Pek olmuyor.', acilan: [],
    tur: 'kapali', yonlendirici: false, not: 'Doğru yere bakıyorsun ama evet/hayır sorusu tek kelimelik cevap aldı; farkın nedeni açılmadı.', daha_iyi: 'Gündüz ekibinde olup gece ekibinde olmayan ne var?' },
  { soru: 'Gece ekibinde kimler çalışıyor, ekibin yapısı nasıl?', cevap: 'Ekibin yüzde kırkı kadarı geçici personel, onlar da sürekli değişiyor. Her gelene baştan anlatıyoruz.', acilan: ['gecici-personel'],
    tur: 'acik', yonlendirici: false, not: 'Ekibin yapısını soran açık bir soru; ikinci kritik bilgi ortaya çıktı.', daha_iyi: '' },
];
const TAHMIN = 'Yeni adresleme düzeni gece ekibine eğitim verilmeden devreye girmiş; geçici personel sürekli değiştiği için öğrenen de kalmıyor.';

// İngilizce örnek (beta): aynı oturumun çevirisi. Kök neden, bilgiler ve ideal sorular değerlendiricinin "cevir"
// alanından gelir (gerçek İngilizce oturumda olduğu gibi).
const ADIMLAR_EN = [
  { soru: 'Has the team been working half-heartedly lately?', cevap: "There's some tiredness, of course; night work isn't easy.",
    not: 'The question assumes from the start that the cause is "unwillingness", and Serkan fell back on a ready-made answer.', daha_iyi: 'How have things been going on the night shift in recent weeks?' },
  { soru: 'What changed in the warehouse just before productivity dropped?', cevap: "About three weeks ago we moved to a new location addressing scheme. The day team got training, but our turn never came.",
    not: 'An open question about timing; it brought out the first critical fact.', daha_iyi: '' },
  { soru: 'Without training, where do pickers struggle most with the new scheme?', cevap: 'They often get a "location not found" error. Time goes on searching for the product.',
    not: 'Built on the previous answer; a good example of follow-through.', daha_iyi: '' },
  { soru: 'Does this error happen on the day shift too?', cevap: 'Not really.',
    not: "You're looking in the right place, but the yes/no question got a one-word answer; the reason for the difference didn't come out.", daha_iyi: "What does the day team have that the night team doesn't?" },
  { soru: "Who works on the night team, and how is the team made up?", cevap: "About forty percent of the team are temporary staff, and they keep changing. We explain everything from scratch to each new person.",
    not: "An open question about the team's make-up; the second critical fact came out.", daha_iyi: '' },
];
const TAHMIN_EN = "The new addressing scheme went live without training for the night team; and because temporary staff keep changing, nobody who learns it stays.";
const CEVIR_EN = {
  kok_neden: 'The addressing change was not carried over to the night shift with training and a system update; constantly changing temporary staff amplified the effect.',
  bilgiler: [
    { id: 'adresleme', bilgi: 'A new location addressing scheme went live 3 weeks ago. The day team was trained; the night team was not.' },
    { id: 'gecici-personel', bilgi: 'About 40% of the night team are temporary staff, and these people keep changing.' },
    { id: 'adres-hatasi', bilgi: 'At night the "location not found" error comes up often; pickers lose time searching for products.' },
    { id: 'el-terminali', bilgi: 'Location data on the handheld terminals stays un-updated at night; updates are done only during the day.' },
  ],
  ideal_sorular: [
    'What changed in the process or the layout just before productivity dropped?',
    'Where do pickers lose the most time while picking an order?',
    "How is the night team's make-up different from the day team's?",
    "What does the day team have that the night team doesn't?",
  ],
};

async function uret({ dil, adimlar, tahmin, yorumlar, cevir }) {
  let i = 0;
  const model = {
    ad: 'ornek', // sürüm etiketinde "elle yazılmış örnek" anlamında
    karakter: async () => ({ cevap: adimlar[i].cevap, acilan: ADIMLAR[i++].acilan }),
    degerlendir: async () => ({
      sorular: adimlar.map((a, n) => ({ no: n + 1, tur: ADIMLAR[n].tur, yonlendirici: ADIMLAR[n].yonlendirici, not: a.not, daha_iyi: a.daha_iyi })),
      derinlesme: { puan: 4, yorum: yorumlar.derinlesme },
      sonuc: { puan: 4, yorum: yorumlar.sonuc },
      ozet: yorumlar.ozet,
      cevir,
    }),
  };
  const servis = oturumServisi({
    senaryolar: senaryolariYukle(join(kok, 'senaryolar')), ingilizce: ingilizceOzetYukle(join(kok, 'senaryolar-en', 'ozet.json')),
    model, limit: () => ({ izin: true }), varyantSec: () => 'v1',
  });
  const { oturumId } = servis.baslat({ senaryoId: 'depo-verim-dususu', dil });
  for (const a of adimlar) await servis.soruSor({ oturumId, soru: a.soru });
  return servis.degerlendir({ oturumId, tahmin });
}

const tr = await uret({ dil: 'tr', adimlar: ADIMLAR, tahmin: TAHMIN, yorumlar: {
  derinlesme: 'İkinci sorudan sonra cevapların peşine düştün: "ne değişti" sorusunu "nerede zorlanıyorlar" ile sürdürdün. Dördüncü soruda zincir koptu.',
  sonuc: 'Eğitim eksikliğini ve geçici personeli doğru birleştirdin. El terminallerinin gece güncellenmediği ortaya çıkmadığı için tahmin bir parça eksik kaldı.',
  ozet: 'İlk sorudaki varsayımı bıraktığın anda bilgi gelmeye başladı. Bir sonraki denemede evet/hayır sorularını "ne" ve "nasıl" ile yeniden kur.',
} });
const en = await uret({ dil: 'en', adimlar: ADIMLAR_EN, tahmin: TAHMIN_EN, cevir: CEVIR_EN, yorumlar: {
  derinlesme: 'After the second question you followed up on the answers: you continued "what changed" with "where do they struggle". The chain broke at the fourth question.',
  sonuc: "You correctly combined the lack of training and the temporary staff. Because the night-time terminal updates never came out, the guess is slightly incomplete.",
  ozet: 'Information started to flow the moment you dropped the assumption in your first question. Next time, rebuild your yes/no questions with "what" and "how".',
} });
for (const [ad, rapor] of [['ornek-oturum.json', tr], ['ornek-oturum-en.json', en]]) {
  writeFileSync(join(kok, 'web', ad), JSON.stringify(rapor, null, 2) + '\n');
  console.log(`web/${ad} yazıldı (skor ${rapor.toplam})`);
}
