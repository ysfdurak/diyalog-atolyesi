"""Gelişim ve rapor indirilir, kayıt olmazsa ekran söyler (DIY-05); ilk ekranda her sektörden kart var (DIY-07); yeni ziyaretçi,
aynı bağlantıdaki çerezsizlerin bitirdiği hakkı kendi hakkı sanmaz (DIY-03). Sahte model, TR ve EN, telefon genişliği.
Çalıştırma: python3 tests/tarayici/indir_test.py [chrome-yolu]"""
import csv, io, json, os, socket, subprocess, sys, tempfile, time, urllib.request
from playwright.sync_api import sync_playwright

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CHROME = sys.argv[1] if len(sys.argv) > 1 else None
s = socket.socket(); s.bind(('127.0.0.1', 0)); PORT = s.getsockname()[1]; s.close()
URL = f'http://127.0.0.1:{PORT}/'
env = dict(os.environ, PORT=str(PORT), HOST='127.0.0.1', MODEL_MODE='mock', APP_URL=URL, DATA_DIR=tempfile.mkdtemp())
sunucu = subprocess.Popen(['node', 'server/index.js'], cwd=REPO, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
sonuc = []
def ok(ad, kosul): sonuc.append(bool(kosul)); print(('✓' if kosul else '✗'), ad)
METIN = {
    'tr': dict(bitti='Sorularım bitti', baslik=['Tarih', 'Senaryo', 'Alan', 'Skor'], ayrac=';', rapor='KÖK NEDEN', uyari='kaydedilemedi'),
    'en': dict(bitti=None, baslik=['Date', 'Scenario', 'Area', 'Score'], ayrac=',', rapor='ROOT CAUSE', uyari='could not be saved'),
}
def oku(pg, secici):
    with pg.expect_download() as d: pg.click(secici)
    return d.value.suggested_filename, open(d.value.path(), encoding='utf-8', newline='').read()
def post(yol, g):
    return json.load(urllib.request.urlopen(urllib.request.Request(URL + yol, json.dumps(g).encode(), {'content-type': 'application/json'})))
try:
    for _ in range(50):
        try: socket.create_connection(('127.0.0.1', PORT), timeout=0.2).close(); break
        except OSError: time.sleep(0.2)
    with sync_playwright() as p:
        b = p.chromium.launch(**({'executable_path': CHROME} if CHROME else {}))
        for dil, m in METIN.items():
            c = b.new_context(viewport={'width': 390, 'height': 844}, accept_downloads=True); pg = c.new_page(); hatalar = []
            pg.on('pageerror', lambda e: hatalar.append(str(e))); pg.on('dialog', lambda d: d.accept())
            pg.goto(URL + '?lang=' + dil); pg.wait_for_selector('.senaryo-kartlari .kart')
            tum = pg.evaluate("new Set([...document.querySelectorAll('.kart')].map(k => k.dataset.sektor)).size")
            on = pg.evaluate("new Set([...document.querySelectorAll('.kart:not([hidden])')].map(k => k.dataset.sektor)).size")
            ok(f'{dil}: açılan ilk kartlarda {tum} sektörün hepsi var', tum >= 5 and on == tum)
            ilkler = pg.evaluate("n => [...document.querySelectorAll('.kart')].slice(0, n).map(k => k.dataset.sektor)", tum)
            ok(f'{dil}: ilk {tum} kart birbirinden farklı sektörde', len(set(ilkler)) == tum)
            ok(f'{dil}: kart sayısı değişmedi', pg.evaluate("fetch('/api/durum').then(r => r.json()).then(d => d.senaryolar.length)") == pg.locator('.kart').count())

            def oyna():
                pg.locator('.kahraman .dugme.ana').first.click(); pg.wait_for_selector('#soru')
                pg.fill('#soru', 'Son haftalarda ne değişti; "önce" nasıldı?' if dil == 'tr' else 'What changed; how was it "before"?')
                pg.locator('button[type=submit]').first.click(); pg.wait_for_function("() => document.querySelectorAll('.mesaj.karakter:not(.yaziyor)').length > 1")
                pg.locator('.form-alani button[type=button]').first.click(); pg.fill('#tahmin', 'Süreç; değişti'); pg.locator('button[type=submit]').first.click()
                pg.wait_for_selector('.skor-halka')
            oyna()
            ad, metin = oku(pg, '#rapor-indir')
            soru = pg.locator('.soru blockquote').first.inner_text()
            ok(f'{dil}: rapor indirildi ({ad}); başlık, kök neden ve soru içinde', ad.endswith('.txt') and pg.locator('h1').inner_text() in metin and m['rapor'] in metin and soru in metin and 'undefined' not in metin and '[object' not in metin)
            pg.locator('.dugmeler.bolum .dugme.ana').click(); pg.wait_for_selector('#gelisim-indir')
            ad, metin = oku(pg, '#gelisim-indir')
            satir = list(csv.reader(io.StringIO(metin.lstrip('\ufeff')), delimiter=m['ayrac']))
            ok(f'{dil}: gelişim tablosu Excel biçiminde ({ad})', metin.startswith('\ufeff') and satir[0][:4] == m['baslik'] and len(satir) == 2 and len(satir[1]) == len(satir[0]) and satir[1][3].isdigit())
            kutu = pg.locator('#gelisim-indir').bounding_box()
            ok(f'{dil}: düğme telefonda taşmıyor, en az 44 px', kutu['height'] >= 44 and kutu['x'] + kutu['width'] <= 390)
            # Depo dolu: skorun kaybolduğu iki ekranda da söylenir, indirme yine bütün kayıtları verir
            pg.evaluate("() => { Storage.prototype.setItem = function () { throw new DOMException('dolu', 'QuotaExceededError') } }")
            oyna()
            ok(f'{dil}: rapor ekranı kaydedilemediğini söyler', m['uyari'] in pg.locator('[role=alert]').first.inner_text())
            pg.locator('.dugmeler.bolum .dugme.ana').click(); pg.wait_for_selector('#gelisim-indir')
            ok(f'{dil}: ana ekran da söyler', any(m['uyari'] in x for x in pg.locator('[role=alert]').all_inner_texts()))
            ok(f'{dil}: kaydedilemeyen skor indirilen dosyada', oku(pg, '#gelisim-indir')[1].count('\r\n') == 3)
            ok(f'{dil}: sayfa hatası yok', not hatalar)
            if hatalar: print(hatalar[:3])
            c.close()
        # Çerezsiz üç oturum: yeni gelen kişi ilk açılışta kendi üç hakkını görür
        for _ in range(3): post('api/oturum/soru', {'oturumId': post('api/oturum', {'senaryoId': 'geciken-teslimler'})['oturumId'], 'soru': 'Ne değişti?'})
        pg = b.new_page(); pg.goto(URL); pg.wait_for_selector('.hak')
        ok('yeni ziyaretçi çerezsizlerin bitirdiği hakkı görmez', pg.locator('.kahraman .dugme.ana').first.is_enabled())
        b.close()
finally:
    sunucu.terminate()
print('SONUÇ:', 'hepsi geçti' if all(sonuc) else 'HATA')
sys.exit(0 if all(sonuc) else 1)
