"""Diyalog Atölyesi yük senaryosu: ziyaretçilerin siteyi gerçekte nasıl kullandığı.

Kaynak çerçeve: ysfdurak.com/sablonlar/kurum-paketi/yuk/tarayici.py (katman 1) ve oynat.mjs (katman 2).
Sunucu MODEL_MODE=mock ve YUK_TESTI_ANAHTARI ile açılır: karakter kurallarla cevap verir (yapay zekâ kredisi harcanmaz),
test istekleri günlük oturum ve hız sınırına girmez. Ölçülen şey sunucunun kendisi: oturum açma, soru kaydı,
değerlendirme raporu ve sayfa/statik dosyalar. Gerçek modelin bekleme süresi bu testin konusu değildir.

Roller (alan gözüyle, bir eğitim sitesinin ziyaretçileri):
- pratik: senaryo seçer, 3-5 soru sorar (her soruyu yazmak 20-60 sn), bitirir ve tahminini yazıp değerlendirir.
- gozatan: senaryolara ve örnek oturuma bakar, sonra bir oturum açıp birkaç soru sorup bırakır.

Kurum kipi (kurulum/KURULUM.md): hesap ve rol yoktur; fark ayarlardadır ve çalışanlar kurumun ters vekilinin arkasından
gelir. YUK_KURUM_IP verilirse (ör. 10.20.30.40) tarayıcı vekil gibi her isteğe X-Forwarded-For ekler: bütün çalışanlar
tek ofis adresinden görünür, her tarayıcı bağlamı ayrı kişidir (kendi çerezi). Sunucu bu kipte yük testi anahtarı
olmadan, kurulum kitinin ayarlarıyla (kurulum/.env.ornek) açılır; bir ofisin aynı gün açtığı oturumlar kitteki
bağlantı ve site sınırlarına sığmalı (hata defteri 24 Aralık 2026: aynı ofisten dördüncü kişi oturum açamıyordu).
"""
import os
import random

ROLLER = {"pratik": 3, "gozatan": 2}
ROL_EKRAN = {"gozatan": 390}  # gözatanların bir kısmı telefondan gelir
DUSUNME = {"pratik": (20, 60), "gozatan": (10, 30)}
ADRES = {}
KURUM_IP = os.environ.get("YUK_KURUM_IP")

SORULAR = [
    "Bu durumu ilk ne zaman fark ettiniz?",
    "En çok hangi vardiyada ya da günde oluyor?",
    "Elinizde bunu gösteren bir kayıt ya da rapor var mı?",
    "Daha önce bunun için neler denendi, sonuç ne oldu?",
    "Bundan en çok kim etkileniyor?",
    "Değişiklikten önce ve sonra rakamlar nasıl?",
]


def basla(sayfa, adres, rol):
    ADRES[id(sayfa)] = adres
    if KURUM_IP:
        sayfa.set_extra_http_headers({"X-Forwarded-For": KURUM_IP})
    sayfa.goto(adres)
    sayfa.wait_for_selector("text=Senaryolar")


def ana_sayfa(sayfa):
    sayfa.goto(ADRES[id(sayfa)])
    sayfa.wait_for_selector("button:has-text('Başla'):not([disabled])")


def soru_sor(sayfa, soru):
    sayfa.locator("textarea").fill(soru)
    sayfa.get_by_role("button", name="Sor", exact=True).click()
    # Cevap gelene kadar gönder düğmesi kilitli kalır
    sayfa.wait_for_function("() => { const b = document.querySelector('button[type=submit]'); return !b || !b.disabled; }")


def oturum(sayfa, soru_sayisi, degerlendir=True):
    ana_sayfa(sayfa)
    dugmeler = sayfa.locator("button:has-text('Başla'):not([disabled]):visible")
    dugmeler.nth(random.randrange(min(8, dugmeler.count()))).click()
    sayfa.wait_for_selector("textarea")
    for soru in random.sample(SORULAR, soru_sayisi):
        soru_sor(sayfa, soru)
    if not degerlendir:
        return
    bitti = sayfa.get_by_role("button", name="Sorularım bitti")
    if bitti.count():  # beşinci sorudan sonra oturum kendiliğinden değerlendirmeye geçer
        bitti.click()
    tahmin = sayfa.locator("textarea")
    if tahmin.count():
        tahmin.first.fill("Asıl neden süreçteki bir aksama gibi görünüyor; kayıtlarla doğrulamak gerek.")
    sayfa.get_by_role("button", name="Değerlendir").click()
    sayfa.wait_for_selector("h2, h3", timeout=30000)


def tam_oturum(sayfa):
    oturum(sayfa, random.randint(3, 5))


def kisa_oturum(sayfa):
    oturum(sayfa, random.randint(1, 2), degerlendir=False)


def ornek_oturum(sayfa):
    ana_sayfa(sayfa)
    sayfa.get_by_text("Örnek oturumu izle").first.click()
    sayfa.wait_for_selector("main h1, main h2")


ADIMLAR = {
    "pratik": [("tam_oturum", tam_oturum), ("tam_oturum", tam_oturum), ("ornek_oturum", ornek_oturum)],
    "gozatan": [("ornek_oturum", ornek_oturum), ("kisa_oturum", kisa_oturum), ("tam_oturum", tam_oturum)],
}
