"""Diyalog İngilizce tarayıcı testi (sahte model, yapay zekâ çağrısı yok).
?lang=en ile ana sayfa, bir oturum, rapor ve örnek rapor açılır; her ekranda i18nEksik() boş olmalı ve görünen
metinde Türkçe kalmamalı (kullanıcı ve sunucu içeriği translate="no" ile ayrılır; sahte model senaryo bilgisini
Türkçe döndürebildiği için o alanlar sayılmaz). Ekran görüntüleri: docs/ekranlar/*-en.png (--ekran ile).
Çalıştırma: python3 tests/tarayici/ingilizce_test.py [--ekran] [chrome-yolu]   (gerekenler: pip install playwright; Node.js)"""
import os, re, socket, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
EKRAN = '--ekran' in sys.argv
argumanlar = [a for a in sys.argv[1:] if a != '--ekran']
CHROME = argumanlar[0] if argumanlar else None
s = socket.socket(); s.bind(('127.0.0.1', 0)); PORT = s.getsockname()[1]; s.close()
URL = f'http://127.0.0.1:{PORT}/'
env = dict(os.environ, PORT=str(PORT), HOST='127.0.0.1', MODEL_MODE='mock', APP_URL=URL, DATA_DIR=tempfile.mkdtemp())
sunucu = subprocess.Popen(['node', 'server/index.js'], cwd=REPO, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
sonuc = []
def ok(ad, kosul, ayrinti=''):
    sonuc.append(bool(kosul)); print(('✓' if kosul else '✗'), ad, '' if kosul else ayrinti)

# translate="no" dışında kalan görünür metin; marka ve kişi adları hariç Türkçeye özgü harf aranır
GORUNEN = """() => {
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const out = [];
  for (let d = w.nextNode(); d; d = w.nextNode()) {
    const e = d.parentElement;
    if (!e || e.closest('[translate="no"], script, style, textarea, [hidden]')) continue;
    if (!e.getClientRects().length) continue;
    const t = d.nodeValue.trim();
    if (t) out.push(t);
  }
  return out;
}"""
TURKCE = re.compile(r'[çğışöüÇĞİŞÖÜ]')
# Türkçe harfsiz Türkçe kelime de aranır ("gece", "oturum"): ortak yardımcı, katalogdaki Türkçe kelime kümesiyle karşılaştırır
GORUNEN_TR = open(os.path.join(REPO, 'tools', 'i18n', 'gorunen_turkce.js'), encoding='utf-8').read()
IZINLI = ('Diyalog Atölyesi', 'Türkçe')

def denetle(pg, ekran):
    eksik = pg.evaluate('window.i18nEksik()')
    ok(f'{ekran}: çevrilmemiş metin yok', not eksik, eksik[:5])
    kalan = [t for t in pg.evaluate(GORUNEN) if TURKCE.search(re.sub('|'.join(IZINLI), '', t))]
    ok(f'{ekran}: görünen metinde Türkçe yok', not kalan, kalan[:5])
    kelime = pg.evaluate(GORUNEN_TR, {'izin': list(IZINLI)})
    ok(f'{ekran}: Türkçe harfsiz Türkçe kelime yok', not kelime, kelime[:8])
    # Nitelikler: metin kutusu ipucu ve erişilebilirlik etiketleri de İngilizce olmalı (çevirmen hatası, Aralık 2026)
    nit = pg.evaluate("""() => [...document.querySelectorAll('[placeholder],[aria-label],[title]')]
      .filter((e) => !e.closest('[translate="no"]')).flatMap((e) => ['placeholder', 'aria-label', 'title'].map((n) => e.getAttribute(n)).filter(Boolean))""")
    kalan_nit = [t for t in nit if TURKCE.search(re.sub('|'.join(IZINLI), '', t))]
    ok(f'{ekran}: ipucu ve etiketlerde Türkçe yok', not kalan_nit, kalan_nit[:5])

try:
    for _ in range(50):
        try: socket.create_connection(('127.0.0.1', PORT), timeout=0.2).close(); break
        except OSError: time.sleep(0.2)
    with sync_playwright() as p:
        b = p.chromium.launch(**({'executable_path': CHROME} if CHROME else {}))
        pg = b.new_page(locale='en-GB', viewport={'width': 1100, 'height': 900}); hatalar = []
        pg.on('pageerror', lambda e: hatalar.append(str(e)))
        pg.goto(URL + '?lang=en'); pg.wait_for_timeout(1500)
        ok('dil İngilizce', pg.evaluate('window.DIL') == 'en' and pg.evaluate('document.documentElement.lang') == 'en')
        ok('dil düğmesi Türkçeye döner', pg.locator('#dil').inner_text() == 'Türkçe')
        ok('senaryo başlıkları İngilizce', (bas := pg.locator('.senaryo-kartlari .kart h3').first.inner_text()) and not TURKCE.search(bas), bas)
        if pg.locator('details.filtre-kutusu:not([open])').count(): pg.locator('details.filtre-kutusu summary').first.click()
        denetle(pg, 'ana sayfa')
        if EKRAN: pg.screenshot(path=os.path.join(REPO, 'docs/ekranlar/ana-en.png'))

        pg.get_by_role('button', name='Start').first.click(); pg.wait_for_timeout(1500)
        ok('soru alanı açıldı', pg.locator('#soru').count() == 1)
        ok('brifing İngilizce', 'situation' in pg.locator('dl.brifing').text_content().lower())
        onceki = pg.locator('.mesaj.karakter:not(.yaziyor)').count()
        pg.fill('#soru', 'What changed in the last few weeks, and how did you notice it?')
        pg.locator('button[type=submit]').first.click(); pg.wait_for_timeout(1500)
        ok('karakter cevap verdi', pg.locator('.mesaj.karakter:not(.yaziyor)').count() == onceki + 1)
        pg.fill('#soru', "The team is lazy, isn't it?")
        pg.locator('button[type=submit]').first.click(); pg.wait_for_timeout(1500)
        denetle(pg, 'oturum')
        if EKRAN: pg.screenshot(path=os.path.join(REPO, 'docs/ekranlar/oturum-en.png'))

        pg.get_by_role('button', name="I'm done asking").click(); pg.wait_for_timeout(500)
        pg.fill('#tahmin', 'The new process was never explained to the team.')
        pg.locator('button[type=submit]').first.click(); pg.wait_for_timeout(2500)
        ok('rapor açıldı', pg.locator('details.dayanak').count() == 5)
        etiketler = pg.locator('.sorular .soru-ust').all_inner_texts()
        ok('ilk soru açık uçlu, ikincisi yönlendirici (İngilizce kurallar)', 'Open' in etiketler[0] and 'Leading' in etiketler[1], etiketler)
        for d in pg.locator('details.dayanak').all(): d.locator('summary').click()
        pg.locator('.yeniden-dene button').first.click()
        pg.locator('.yeniden textarea').first.fill('What happened on the night shift last week?')
        pg.locator('.yeniden button.ana').first.click(); pg.wait_for_timeout(300)
        ok('yeniden dene İngilizce kalıpla açık uçlu buldu', 'Open' in pg.locator('.yeniden-sonuc .etiketler').nth(1).inner_text())
        denetle(pg, 'rapor')

        # Regulation note (İSG training regulation, 2 April 2026, No. 33212): English report shows it in English.
        pg.goto(URL + '?lang=en'); pg.wait_for_timeout(1500)
        kart = pg.locator('article.kart', has_text="Mandatory training isn't getting done")
        while not kart.is_visible() and pg.locator('#daha-fazla').is_visible():
            pg.locator('#daha-fazla').click(); pg.wait_for_timeout(300)
        kart.get_by_role('button', name='Start').click(); pg.wait_for_timeout(1500)
        ok('zorunlu eğitimler açılışı "annual" demiyor', 'annual' not in pg.locator('main').inner_text().lower())
        for soru in ['Where, when and how is the training delivered?', 'How do employees find out about the training?']:
            pg.fill('#soru', soru); pg.locator('button[type=submit]').first.click(); pg.wait_for_timeout(1200)
        pg.get_by_role('button', name="I'm done asking").click(); pg.wait_for_timeout(500)
        pg.fill('#tahmin', 'Employees cannot reach the training.')
        pg.locator('button[type=submit]').first.click(); pg.wait_for_timeout(2500)
        m = pg.locator('section.mevzuat-notu')
        mt = m.inner_text() if m.count() else ''
        ok('İngilizce raporda mevzuat notu', m.count() == 1 and 'Regulation note' in mt and 'at least 8 lesson hours' in mt and 'No. 33212' in mt and 'Source:' in mt, mt[:200])
        ok('mevzuat notu Türkçe değil', not TURKCE.search(re.sub(r'\b[A-ZÇĞİÖŞÜ][\wçğıöşüÇĞİÖŞÜ]*', '', mt)), TURKCE.findall(mt)[:5])
        denetle(pg, 'mevzuat notlu rapor')

        pg.goto(URL + '?lang=en#ornek'); pg.wait_for_timeout(1500)
        ok('örnek rapor İngilizce', 'sample report' in pg.locator('.ustbaslik').text_content().lower() and 'night shift' in pg.locator('h1').text_content())
        for d in pg.locator('details.dayanak').all(): d.locator('summary').click()
        denetle(pg, 'örnek rapor')
        # Görüntü örnek rapordan: sahte model senaryo metnini çeviremez (gerçek modelde "cevir" alanı doldurur).
        if EKRAN: pg.screenshot(path=os.path.join(REPO, 'docs/ekranlar/rapor-en.png'), full_page=True)
        icerik = re.sub('Diyalog Atölyesi|Serkan', '', pg.locator('main').inner_text())
        ok('örnek rapor içeriği İngilizce', not TURKCE.search(icerik), TURKCE.findall(icerik)[:5] and [l for l in icerik.splitlines() if TURKCE.search(l)][:3])

        pg.goto(URL + '?lang=tr'); pg.wait_for_timeout(1200)
        ok('Türkçeye dönüş: arayüz ve başlıklar Türkçe', pg.evaluate('window.DIL') == 'tr' and pg.get_by_role('button', name='Başla').count() > 0
           and 'English' == pg.locator('#dil').inner_text())
        ok('sayfa hatası yok', not hatalar, hatalar[:3])
        b.close()
finally:
    sunucu.terminate()
print('SONUÇ:', 'hepsi geçti' if all(sonuc) else 'HATA')
sys.exit(0 if all(sonuc) else 1)
