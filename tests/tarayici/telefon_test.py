"""Diyalog telefon görünümü testi (sahte model, yapay zekâ çağrısı yok).
360 px (%125 yazı), 390 px ve 414 px telefon taklidinde (is_mobile), Türkçe ve İngilizce arayüzde ana sayfa, oturum,
rapor ve örnek rapor açılır. Her ekranda:
  - yatay taşma yok: document.documentElement.scrollWidth <= clientWidth (is_mobile'da innerWidth büyür, clientWidth ölçülür);
  - basılabilir her öğe (düğme, bağlantı, alan) en az 32 x 32 px; metin içi bağlantılar kural dışı.
Ölçüm, ortak ajanın telefon personasıyla (ysfdurak.com sablonlar/kurum-paketi/yuk/ajan.py) ve görsel fark testiyle
(araclar/gorsel/gorsel.py) aynıdır; bu test eşik koymaz, tek piksel taşma ya da tek küçük öğe kırmızıdır.
Neden (Aralık 2026): İngilizce/Türkçe dil düğmesi 390 px üst çubuğa sığmıyordu (429 px), ajan her gece 360 px + %125'te
taşma ve 32 px'ten küçük dokunma alanı buluyordu.
Çalıştırma: python3 tests/tarayici/telefon_test.py [--ekran klasör] [chrome-yolu]   (gerekenler: pip install playwright; Node.js)"""
import os, secrets, socket, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
arg = sys.argv[1:]
EKRAN = arg[arg.index('--ekran') + 1] if '--ekran' in arg else None
if EKRAN: i = arg.index('--ekran'); del arg[i:i + 2]
CHROME = arg[0] if arg else None
s = socket.socket(); s.bind(('127.0.0.1', 0)); PORT = s.getsockname()[1]; s.close()
URL = f'http://127.0.0.1:{PORT}/'
# 6 görünümün her biri oturum açar: yük testi anahtarı günlük oturum ve hız sınırını kaldırır (yalnız sahte modelle açılır)
ANAHTAR = secrets.token_hex(24)
env = dict(os.environ, YUK_TESTI_ANAHTARI=ANAHTAR, PORT=str(PORT), HOST='127.0.0.1', MODEL_MODE='mock', APP_URL=URL, DATA_DIR=tempfile.mkdtemp())
sunucu = subprocess.Popen(['node', 'server/index.js'], cwd=REPO, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
sonuc = []
def ok(ad, kosul, ayrinti=''):
    sonuc.append(bool(kosul)); print(('✓' if kosul else '✗'), ad, '' if kosul else ayrinti)

# Taşma ve taşan en içteki öğeler (görsel fark testiyle aynı mantık)
TASMA_JS = """() => {
  const g = document.documentElement.clientWidth, sw = document.documentElement.scrollWidth;
  const tasan = sw <= g ? [] : [...document.querySelectorAll('body *')].filter(e => {
    const st = getComputedStyle(e), r = e.getBoundingClientRect();
    if (!r.width || st.position === 'fixed') return false;
    return r.right > g + 1 || (e.scrollWidth > e.clientWidth + 1 && st.overflowX === 'visible');
  }).filter((e, _, a) => !a.some(c => c !== e && e.contains(c))).slice(0, 4)
    .map(e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.classList[0] ? '.' + e.classList[0] : '') + ' ' + Math.round(e.getBoundingClientRect().right) + 'px');
  return { sw, g, tasan };
}"""
# Dokunma alanı (ajan.py DOKUNMA_JS ile aynı ölçü), bütün sayfa: ajan yalnız ilk ekranı ölçer, test hepsini.
# Ekran dışına itilmiş "İçeriğe geç" bağlantısı da sayılır: odaklanınca görünür ve basılır.
DOKUNMA_JS = """() => [...document.querySelectorAll('button, a[href], select, input:not([type=hidden]), textarea, summary, [role=button]')]
  .filter(e => { let r = e.getBoundingClientRect(); const s = getComputedStyle(e);
    const l = e.labels && e.labels[0]; if (l) { const lr = l.getBoundingClientRect(); if (lr.width * lr.height > r.width * r.height) r = lr; }
    if (!(r.width > 0 && r.height > 0 && s.visibility !== 'hidden')) return false;
    if (e.closest('p, li > span, td') && e.tagName === 'A') return false;   // metin içi bağlantı: kural dışı
    const a = getComputedStyle(e, '::after'); const ek = a.content !== 'none' && a.position === 'absolute' ? -2 * (parseFloat(a.top) || 0) : 0;
    return r.height + ek < 32 || r.width + ek < 32; })
  .map(e => { const r = e.getBoundingClientRect();
    return (e.innerText || e.getAttribute('aria-label') || e.tagName).trim().slice(0, 24) + ` (${Math.round(r.width)}x${Math.round(r.height)})`; })"""

def denetle(pg, etiket):
    t = pg.evaluate(TASMA_JS)
    ok(f'{etiket}: yatay taşma yok ({t["sw"]} <= {t["g"]} px)', t['sw'] <= t['g'], 'taşan: ' + ', '.join(t['tasan']))
    k = pg.evaluate(DOKUNMA_JS)
    ok(f'{etiket}: dokunma alanları >= 32 px', not k, ', '.join(k[:10]))

GORUNUMLER = [(360, '125%'), (390, None), (414, None)]
try:
    for _ in range(50):
        try: socket.create_connection(('127.0.0.1', PORT), timeout=0.2).close(); break
        except OSError: time.sleep(0.2)
    with sync_playwright() as p:
        b = p.chromium.launch(**({'executable_path': CHROME} if CHROME else {}))
        for dil in ('tr', 'en'):
            for genislik, yazi in GORUNUMLER:
                # %125 yazı satır içi stil ister; sitenin CSP'si (default-src 'self') bunu engeller, yalnız burada atlanır.
                c = b.new_context(viewport={'width': genislik, 'height': 800}, is_mobile=True, has_touch=True,
                                  device_scale_factor=2, locale='en-GB' if dil == 'en' else 'tr-TR', bypass_csp=bool(yazi), extra_http_headers={'X-Yuk-Testi': ANAHTAR})
                pg = c.new_page(); hatalar = []; pg.on('pageerror', lambda e: hatalar.append(str(e)))
                def yazi_uygula():
                    if yazi: pg.add_style_tag(content=f'html{{font-size:{yazi}!important}}')
                on = f'{dil.upper()} {genislik}px' + (f' +{yazi}' if yazi else '')
                pg.goto(URL + ('?lang=en' if dil == 'en' else '')); pg.wait_for_selector('.senaryo-kartlari .kart'); yazi_uygula()
                denetle(pg, f'{on} ana sayfa')
                if EKRAN and genislik == 390: pg.screenshot(path=os.path.join(EKRAN, f'ana-{dil}-390.png'))
                pg.locator('.senaryo-kartlari .kart button.dugme:visible').first.click(); pg.wait_for_selector('#soru')
                pg.fill('#soru', 'What happened the first day you noticed it?' if dil == 'en' else 'Bu sorunu ilk ne zaman fark ettin, o gün neler oldu?')
                pg.locator('button[type=submit]').first.click(); pg.wait_for_selector('.mesaj.karakter:not(.yaziyor) >> nth=1')
                denetle(pg, f'{on} oturum')
                pg.get_by_role('button', name="I'm done asking" if dil == 'en' else 'Sorularım bitti').click(); pg.wait_for_selector('#tahmin')
                pg.fill('#tahmin', 'The new process was never explained to the team.' if dil == 'en' else 'Yeni düzen ekibe anlatılmadı.')
                pg.locator('button[type=submit]').first.click(); pg.wait_for_selector('details.dayanak')
                denetle(pg, f'{on} rapor')
                pg.goto(URL + ('?lang=en' if dil == 'en' else '')); pg.wait_for_selector('.senaryo-kartlari .kart'); yazi_uygula()
                pg.locator('.kahraman .dugmeler button').last.click(); pg.wait_for_selector('details.dayanak')
                denetle(pg, f'{on} örnek rapor')
                ok(f'{on}: sayfa hatası yok', not hatalar, hatalar[:2])
                c.close()
        b.close()
finally:
    sunucu.terminate()
print('SONUÇ:', 'hepsi geçti' if all(sonuc) else 'HATA')
sys.exit(0 if all(sonuc) else 1)
