"""Yarım kalan konuşma (denetim DIY-04, sahte model): soru sorulduktan sonra sayfa yenilenirse konuşma "Yarım kalan
konuşmana dön" düğmesiyle geri gelir, hak ikinci kez düşmez; soru sorulmadan çıkılırsa hak düşmez ve onay sorulmaz (DIY-02).
Çalıştırma: python3 tests/tarayici/yarim_test.py [chrome-yolu]"""
import os, socket, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CHROME = sys.argv[1] if len(sys.argv) > 1 else None
s = socket.socket(); s.bind(('127.0.0.1', 0)); PORT = s.getsockname()[1]; s.close()
URL = f'http://127.0.0.1:{PORT}/'
env = dict(os.environ, PORT=str(PORT), HOST='127.0.0.1', MODEL_MODE='mock', APP_URL=URL, DATA_DIR=tempfile.mkdtemp(), ZIYARETCI_GUNLUK_OTURUM='8', DAKIKALIK_ISTEK='400')
sunucu = subprocess.Popen(['node', 'server/index.js'], cwd=REPO, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
sonuc = []
def ok(ad, kosul): sonuc.append(bool(kosul)); print(('✓' if kosul else '✗'), ad)
try:
    for _ in range(50):
        try: socket.create_connection(('127.0.0.1', PORT), timeout=0.2).close(); break
        except OSError: time.sleep(0.2)
    with sync_playwright() as p:
        b = p.chromium.launch(**({'executable_path': CHROME} if CHROME else {}))
        pg = b.new_context(locale='tr-TR', viewport={'width': 390, 'height': 844}).new_page(); hatalar = []; sorulan = []
        pg.on('pageerror', lambda e: hatalar.append(str(e)))
        pg.on('dialog', lambda d: (sorulan.append(d.type), d.accept()))
        hak = lambda: pg.evaluate("fetch('/api/durum').then((r) => r.json()).then((d) => d.kalanOturum)")
        basla = lambda: (pg.get_by_role('button', name='Günün senaryosunu oyna').click(), pg.wait_for_selector('#soru'))
        def sor(metin):
            n = pg.locator('.mesaj.karakter:not(.yaziyor)').count()
            pg.fill('#soru', metin); pg.locator('button[type=submit]').first.click()
            pg.wait_for_function('n => document.querySelectorAll(".mesaj.karakter:not(.yaziyor)").length > n', arg=n)
        pg.goto(URL); pg.wait_for_selector('.kahraman'); tam = hak()
        basla(); pg.get_by_role('link', name='← Senaryolar').click(); pg.wait_for_selector('.kahraman')
        ok('soru sormadan çıkınca hak tam, onay sorulmadı', hak() == tam and not sorulan)
        basla(); pg.fill('#soru', 'Yarım soru'); pg.get_by_role('link', name='← Senaryolar').click(); pg.wait_for_selector('.kahraman')
        ok('gönderilmemiş yazı varken çıkışta sorulur, hak tam', sorulan == ['confirm'] and hak() == tam)
        basla(); pg.reload(); pg.wait_for_selector('.kahraman'); pg.wait_for_timeout(300)
        ok('soru sorulmamış konuşma için devam kutusu çıkmaz', pg.locator('#yarim-konusma').count() == 0)
        basla(); sor('Bu sorunu ilk ne zaman fark ettin?'); sor('O gün başka ne değişti?')
        metin = pg.locator('.sohbet').inner_text()
        pg.reload(); pg.wait_for_selector('#yarim-konusma', timeout=5000)
        ok('yenileyince "Yarım kalan konuşmana dön" çıkar', True)
        pg.get_by_role('button', name='Yarım kalan konuşmana dön').click(); pg.wait_for_selector('#soru')
        ok('konuşma aynen geri geldi', pg.locator('.sohbet').inner_text() == metin)
        ok('soru sayacı kaldığı yerde', 'Soru 3 / 5' in pg.locator('.sayac').inner_text())
        ok('hak bir kez düştü', hak() == tam - 1)
        sor('Kimler etkilendi?')
        pg.get_by_role('button', name='Sorularım bitti').click(); pg.fill('#tahmin', 'Süreç değişti.')
        pg.locator('button[type=submit]').first.click(); pg.wait_for_selector('.skor-halka')
        pg.goto(URL); pg.wait_for_selector('.kahraman'); pg.wait_for_timeout(300)
        ok('biten konuşma için kutu çıkmaz', pg.locator('#yarim-konusma').count() == 0)
        # Değerlendirme sürerken yenilenen sayfa: rapor sunucuda hazır, kullanıcı görmedi.
        basla(); sor('Ne değişti?'); kimlik = pg.evaluate("sessionStorage.getItem('diyalog.oturum')")
        pg.evaluate("(id) => fetch('/api/oturum/degerlendir', {method:'POST', headers:{'content-type':'application/json'}, body: JSON.stringify({oturumId:id, tahmin:'x'})})", kimlik)
        pg.reload(); pg.wait_for_selector('#yarim-konusma')
        pg.get_by_role('button', name='Raporu aç').click(); pg.wait_for_selector('.skor-halka')
        ok('hazır rapor açıldı ve gelişime bir kez yazıldı', pg.evaluate("JSON.parse(localStorage.getItem('diyalog.v1')).gecmis.length") == 2)
        pg.goto(URL); pg.wait_for_selector('.kahraman')
        basla(); sor('Ne değişti?'); pg.reload(); pg.wait_for_selector('#yarim-konusma')
        pg.get_by_role('button', name='Bırak').click(); pg.reload(); pg.wait_for_selector('.kahraman'); pg.wait_for_timeout(300)
        ok('bırakılan konuşma yeniden sorulmaz', pg.locator('#yarim-konusma').count() == 0)
        ok('üç konuşmada üç hak düştü', hak() == tam - 3)
        # Sunucu soruyu işledi, yanıt yolda kayboldu: aynı soru yeniden gönderilince ikinci hak düşmez.
        basla(); sor('Bu sorun ilk ne zaman ortaya çıktı?'); dusen = []
        def dusur(r):
            if dusen: return r.fallback()
            dusen.append(1); r.fetch(); r.abort()
        pg.route('**/api/oturum/soru', dusur)
        pg.fill('#soru', 'O gün neler değişti?'); pg.locator('button[type=submit]').first.click(); pg.wait_for_selector('.kutu.hata')
        ok('yanıt kaybolunca yazı kutuda, sayaç yerinde', pg.input_value('#soru') == 'O gün neler değişti?' and 'Soru 2 / 5' in pg.locator('.sayac').inner_text())
        sor('O gün neler değişti?')
        ok('yeniden gönderilen soru bir kez sayıldı', 'Soru 3 / 5' in pg.locator('.sayac').inner_text() and pg.locator('.mesaj.ben').count() == 2)
        sor('O gün neler değişti?')
        ok('bilerek yinelenen soru yeni sorudur', 'Soru 4 / 5' in pg.locator('.sayac').inner_text())
        # Çoğaltılan sekme: aynı konuşma gelişime bir kez yazılır; ikinci tahminin sayılmadığı söylenir.
        kayit = lambda s: s.evaluate("(JSON.parse(localStorage.getItem('diyalog.v1')) || {gecmis: []}).gecmis")
        def bitir(s, tahmin):
            s.get_by_role('button', name='Sorularım bitti').click(); s.fill('#tahmin', tahmin); s.locator('button[type=submit]').first.click(); s.wait_for_selector('.skor-halka')
        kimlik = pg.evaluate("sessionStorage.getItem('diyalog.oturum')"); once = len(kayit(pg))
        ikiz = pg.context.new_page(); ikiz.on('pageerror', lambda e: hatalar.append(str(e))); ikiz.goto(URL); ikiz.evaluate("k => sessionStorage.setItem('diyalog.oturum', k)", kimlik); ikiz.reload()
        ikiz.get_by_role('button', name='Yarım kalan konuşmana dön').click(); ikiz.wait_for_selector('#soru')
        bitir(pg, 'Plan  değişti.'); ok('kendi tahmininde uyarı yok', pg.get_by_text('burada yazdığın tahmin sayılmadı').count() == 0)
        bitir(ikiz, 'Bambaşka bir tahmin'); ok('ikinci sekme tahminin sayılmadığını söyler', ikiz.get_by_text('burada yazdığın tahmin sayılmadı').is_visible())
        ok('aynı konuşma gelişime bir kez yazıldı', len(kayit(pg)) == once + 1); ikiz.close()
        # 300 farklı ilk deneme + 250 tekrar: ilk denemelerin hepsi kalır, tekrarların son 200'ü kalır.
        pg.evaluate("() => localStorage.setItem('diyalog.v1', JSON.stringify({gecmis: [...Array(300)].map((_, i) => ({t: i, senaryoId: 's' + i, varyant: 'v1', toplam: 50, boyutlar: {}, ilk: true})).concat([...Array(250)].map((_, i) => ({t: 1000 + i, senaryoId: 's0', varyant: 'v1', toplam: 60, boyutlar: {}, ilk: false})))}))")
        pg.goto(URL); pg.wait_for_selector('.kahraman'); basla(); sor('Ne değişti?'); bitir(pg, 'x'); g = kayit(pg)
        ok('uzun geçmişte hiçbir ilk deneme silinmez', len([x for x in g if x['ilk']]) == 301 and g[0]['senaryoId'] == 's0')
        ok('tekrarların son 200 kaydı kalır', [x['t'] for x in g if not x['ilk']] == list(range(1050, 1250)))
        # Aradaki vekil 200 ile HTML döndürürse anlaşılır ileti çıkar.
        pg.goto(URL); pg.wait_for_selector('.kahraman'); pg.route('**/api/oturum', lambda r: r.fulfill(status=200, content_type='text/html', body='<html>giriş</html>'))
        pg.get_by_role('button', name='Günün senaryosunu oyna').click(); pg.wait_for_selector('.kutu.hata')
        ok('JSON olmayan yanıtta Türkçe bağlantı iletisi', 'Sunucuya ulaşılamadı' in pg.locator('.kutu.hata').inner_text())
        ok('sayfa hatası yok', not hatalar)
        if hatalar: print(hatalar[:3])
        b.close()
finally:
    sunucu.terminate()
print('SONUÇ:', 'hepsi geçti' if all(sonuc) else 'HATA')
sys.exit(0 if all(sonuc) else 1)
