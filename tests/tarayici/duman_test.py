"""Diyalog tarayıcı duman testi (sahte model, yapay zekâ çağrısı yok): ana sayfa açılır, bir senaryo başlar,
ilk soruda veri notu ve gizlilik bağlantısı görünür, soru gönderilince karakter cevap verir, gizlilik sayfası açılır.
Çalıştırma: python3 tests/tarayici/duman_test.py [chrome-yolu]   (gerekenler: pip install playwright; Node.js)"""
import os, socket, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CHROME = sys.argv[1] if len(sys.argv) > 1 else None
s = socket.socket(); s.bind(('127.0.0.1', 0)); PORT = s.getsockname()[1]; s.close()
URL = f'http://127.0.0.1:{PORT}/'
env = dict(os.environ, PORT=str(PORT), HOST='127.0.0.1', MODEL_MODE='mock', APP_URL=URL, DATA_DIR=tempfile.mkdtemp())
sunucu = subprocess.Popen(['node', 'server/index.js'], cwd=REPO, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
sonuc = []
def ok(ad, kosul): sonuc.append(bool(kosul)); print(('✓' if kosul else '✗'), ad)
try:
    for _ in range(50):
        try: socket.create_connection(('127.0.0.1', PORT), timeout=0.2).close(); break
        except OSError: time.sleep(0.2)
    with sync_playwright() as p:
        b = p.chromium.launch(**({'executable_path': CHROME} if CHROME else {}))
        pg = b.new_page(locale='tr-TR'); hatalar = []; pg.on('pageerror', lambda e: hatalar.append(str(e)))
        pg.goto(URL); pg.wait_for_timeout(1500)
        # Sabit senaryo: ilk "Başla" günün senaryosudur ve her gün değişir. 23 Aralık 2026'da ekip yönetimi senaryosu gelince
        # aşağıdaki "yaklaşım notu yok" beklentisi kodda değişiklik olmadan kırmızıya döndü.
        kart = pg.locator('article.kart', has_text='Gişe çalışanları ilk yılda ayrılıyor')
        while not kart.is_visible() and pg.locator('#daha-fazla').is_visible():
            pg.locator('#daha-fazla').click(); pg.wait_for_timeout(300)
        kart.get_by_role('button', name='Başla').click(); pg.wait_for_timeout(1500)
        ok('soru alanı açıldı', pg.locator('#soru').count() == 1)
        ok('veri notu ve gizlilik bağlantısı var', pg.locator('#veri-notu a[href="/gizlilik.html"]').count() == 1)
        # Metin uzunluğu değil mesaj sayısı: kısa cevaplı senaryoda veri notu kalkınca metin kısalabiliyor.
        onceki = pg.locator('.mesaj.karakter:not(.yaziyor)').count()
        pg.fill('#soru', 'Bu sorunu ilk ne zaman fark ettin, o gün neler oldu?')
        pg.locator('button[type=submit]').first.click(); pg.wait_for_timeout(2000)
        ok('karakter cevap verdi', pg.locator('.mesaj.karakter:not(.yaziyor)').count() == onceki + 1)
        # Rapor: her boyutta "Neden bu puan?" dayanağı; yönlendirici soru kendi metniyle gösterilir.
        pg.fill('#soru', 'Ekip isteksiz mi çalışıyor?')
        pg.locator('button[type=submit]').first.click(); pg.wait_for_timeout(1500)
        pg.get_by_role('button', name='Sorularım bitti').click(); pg.wait_for_timeout(500)
        # Tarayıcı deposu doluysa skor uyarısız kaybolmaz (24 Aralık 2026)
        pg.evaluate("() => { let n = 1 << 20, i = 0; while (n > 0) { try { localStorage.setItem('dolgu' + (i++), 'x'.repeat(n)); } catch { n = n >> 1; } } }")
        pg.fill('#tahmin', 'Yeni düzen ekibe anlatılmadı ve kimse eğitim almadı.')
        pg.locator('button[type=submit]').first.click(); pg.wait_for_timeout(2500)
        ok('dolu depoda raporun başında "skor kaydedilemedi" uyarısı', pg.locator('text=skoru tarayıcıya kaydedilemedi').count() == 1)
        pg.evaluate("() => Object.keys(localStorage).filter((k) => k.startsWith('dolgu')).forEach((k) => localStorage.removeItem(k))")
        ok('raporda beş "Neden bu puan?" kutusu', pg.locator('details.dayanak').count() == 5)
        pg.locator('details.dayanak').nth(2).locator('summary').click()
        ok('yönlendirici soru dayanağı kullanıcının kendi sorusu', 'Ekip isteksiz mi çalışıyor?' in pg.locator('details.dayanak').nth(2).inner_text())
        ok('ekip yönetimi dışı raporda yaklaşım notu yok', pg.locator('section.yaklasim').count() == 0)
        # Ö-026: Ekip yönetimi senaryosunda "Çalışana yaklaşım" notu (puana girmez), dayandığı soru metniyle.
        pg.goto(URL); pg.wait_for_timeout(1500)
        kart = pg.locator('article.kart', has_text='Yeni sistem gelirken deneyimli çalışan kaygılı')
        while not kart.is_visible() and pg.locator('#daha-fazla').is_visible():
            pg.locator('#daha-fazla').click(); pg.wait_for_timeout(300)
        kart.get_by_role('button', name='Başla').click()
        pg.wait_for_timeout(1500)
        for soru in ['Eğitimi bu hafta mı almak istersin yoksa gelecek hafta mı?', 'Bu geçişle ilgili bana neler sormak istersin?']:
            pg.fill('#soru', soru); pg.locator('button[type=submit]').first.click(); pg.wait_for_timeout(1500)
        pg.get_by_role('button', name='Sorularım bitti').click(); pg.wait_for_timeout(500)
        pg.fill('#tahmin', 'Kontrolü kaybetme kaygısı'); pg.locator('button[type=submit]').first.click(); pg.wait_for_timeout(2500)
        ok('depoda yer varken uyarı yok', pg.locator('text=skoru tarayıcıya kaydedilemedi').count() == 0)
        y = pg.locator('section.yaklasim')
        ok('ekip yönetimi raporunda yaklaşım notu ve "Puana girmez" etiketi', y.count() == 1 and 'Puana girmez' in y.inner_text())
        ok('yaklaşım notu kullanıcının sorusunu gösterir', 'bana neler sormak istersin' in (y.inner_text() if y.count() else ''))
        ok('rapor yine beş boyutlu', pg.locator('details.dayanak').count() == 5)
        ok('mevzuat notu olmayan senaryoda bölüm yok', pg.locator('section.mevzuat-notu').count() == 0)
        # İSG eğitim yönetmeliği (RG 02.04.2026, sayı 33212): "Zorunlu eğitimler" sonuna kadar oynanır; rapor
        # yanlış pratiğin doğrusunu kaynağıyla gösterir (varyant rastgele; üçünde de not var).
        pg.goto(URL); pg.wait_for_timeout(1500)
        kart = pg.locator('article.kart', has_text='Zorunlu eğitimlerin tamamlanma oranı düşük')
        while not kart.is_visible() and pg.locator('#daha-fazla').is_visible():
            pg.locator('#daha-fazla').click(); pg.wait_for_timeout(300)
        kart.get_by_role('button', name='Başla').click(); pg.wait_for_timeout(1500)
        ok('zorunlu eğitimler açılışı "yıllık" demiyor', 'yıllık' not in pg.locator('main').inner_text())
        for soru in ['Eğitimler nerede, ne zaman ve nasıl veriliyor?', 'Çalışanlar eğitimden nasıl haberdar oluyor?', 'Eğitimi tamamlayanlarla tamamlamayanlar arasında ne fark var?', 'Eğitim süresi çalışma saatinden mi düşülüyor, nasıl planlanıyor?', 'Bunu en çok hangi vardiyada görüyorsun?']:
            pg.fill('#soru', soru); pg.locator('button[type=submit]').first.click(); pg.wait_for_timeout(1200)
        if pg.get_by_role('button', name='Sorularım bitti').count(): pg.get_by_role('button', name='Sorularım bitti').click(); pg.wait_for_timeout(500)
        pg.fill('#tahmin', 'Çalışanlar eğitime ulaşamıyor ya da vardiyada zaman ayrılmıyor; takip de yok.')
        pg.locator('button[type=submit]').first.click(); pg.wait_for_timeout(2500)
        m = pg.locator('section.mevzuat-notu')
        mt = m.inner_text() if m.count() else ''
        ok('raporda mevzuat notu: 8 ders saati, 45+15 dk, yüz yüze', m.count() == 1 and all(k in mt for k in ['en az 8 ders saati', '45 dakika ders + 15 dakika ara', 'yüz yüze', '2 yılda bir']))
        ok('mevzuat notunda kaynak ve madde', 'Kaynak:' in mt and '33212' in mt and 'm. 12' in mt and 'm. 14' in mt)
        ok('mevzuat notu puana girmez yazıyor', 'puanına etkisi yok' in mt)
        ok('zorunlu eğitimler raporu yine beş boyutlu', pg.locator('details.dayanak').count() == 5)
        pg.goto(URL + 'gizlilik.html'); pg.wait_for_timeout(500)
        ok('gizlilik sayfası açılıyor', 'Gizlilik ve veri' in pg.locator('h1').inner_text())
        ok('sayfa hatası yok', not hatalar)
        if hatalar: print(hatalar[:3])
        b.close()
finally:
    sunucu.terminate()
print('SONUÇ:', 'hepsi geçti' if all(sonuc) else 'HATA')
sys.exit(0 if all(sonuc) else 1)
