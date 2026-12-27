// Ayarlar: hepsi ortam değişkeninden okunur (.env.example). Hatalar toplu döner; sunucu eksik ayarla başlamaz.
import { saatDilimiKur } from './saat-dilimi.js';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const kok = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sayi = (v, varsayilan, alt, ust) => Math.min(ust, Math.max(alt, Number.isFinite(Number(v)) && v !== '' && v != null ? Math.round(Number(v)) : varsayilan));

export function loadConfig(env = process.env) {
  const errors = [];
  const modelMode = env.MODEL_MODE === 'mock' ? 'mock' : 'anthropic';
  const apiKey = String(env.ANTHROPIC_API_KEY || '').trim();
  if (modelMode === 'anthropic' && !apiKey) {
    errors.push('ANTHROPIC_API_KEY boş. Anahtarı .env dosyasına yaz ya da yapay zekâsız deneme için MODEL_MODE=mock kullan.');
  }

  if (!saatDilimiKur(env.DIYALOG_SAAT_DILIMI)) errors.push(`DIYALOG_SAAT_DILIMI tanınmadı: ${env.DIYALOG_SAAT_DILIMI}. Kıta/Şehir biçiminde yazın, ör. Europe/London.`);
  let appUrl = String(env.APP_URL || 'http://localhost:8080/').trim();
  if (!appUrl.endsWith('/')) appUrl += '/';
  try {
    new URL(appUrl);
  } catch {
    errors.push('APP_URL geçerli bir adres olmalı (ör. https://diyalog.ysfdurak.com/).');
  }

  // MCP_ANAHTARLARI="anahtar1,anahtar2" (her biri en az 32 karakter; üretmek için: openssl rand -hex 32)
  const mcpEnabled = env.MCP_ENABLED === 'true';
  const mcpAnahtarlari = String(env.MCP_ANAHTARLARI || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (mcpAnahtarlari.some((a) => a.length < 32 || !/^[A-Za-z0-9_-]+$/.test(a))) {
    errors.push('MCP_ANAHTARLARI: her anahtar en az 32 karakter olmalı ve yalnızca harf, rakam, tire, alt çizgi içermeli.');
  }
  if (mcpEnabled && !mcpAnahtarlari.length) errors.push('MCP_ENABLED=true için MCP_ANAHTARLARI gerekli (anahtarsız MCP kapısı açılmaz).');

  // Bildirim ve kredi takibi (docs/NASIL_CALISIR.md → Kredi biterse)
  const bildirimUrl = String(env.BILDIRIM_URL || '').trim();
  // Geçici yük testi anahtarı: yalnız tanımlıyken ve X-Yuk-Testi başlığı tutuyorsa istek kullanım ve hız sınırına girmez.
  // Yalnız sahte modelle açılır: yük testi gerçek yapay zekâ kredisini harcayamasın.
  const yukTestiAnahtari = String(env.YUK_TESTI_ANAHTARI || '').trim() || null;
  if (yukTestiAnahtari && !/^[A-Za-z0-9_-]{32,128}$/.test(yukTestiAnahtari)) errors.push('YUK_TESTI_ANAHTARI: en az 32 harf/rakam/tire olmalı (üretmek için: openssl rand -hex 32).');
  if (yukTestiAnahtari && modelMode !== 'mock') errors.push('YUK_TESTI_ANAHTARI yalnız MODEL_MODE=mock ile kullanılabilir (yük testi yapay zekâ kredisi harcamasın).');
  if (bildirimUrl && !/^https:\/\/\S+$/.test(bildirimUrl)) errors.push('BILDIRIM_URL https:// ile başlayan bir adres olmalı (ör. https://ntfy.sh/gizli-konu-adi).');
  const krediUsd = Number(env.KREDI_USD || 0);
  if (!Number.isFinite(krediUsd) || krediUsd < 0) errors.push('KREDI_USD sıfır ya da pozitif bir sayı olmalı (ör. 5).');
  const krediBaslangic = String(env.KREDI_BASLANGIC || '').trim();
  if (krediBaslangic && !/^\d{4}-\d{2}-\d{2}$/.test(krediBaslangic)) errors.push('KREDI_BASLANGIC tarihi YYYY-AA-GG biçiminde olmalı (ör. 2026-11-16).');

  const dataDir = resolve(env.DATA_DIR || join(kok, 'tmp', 'data'));
  return {
    errors,
    appUrl,
    port: sayi(env.PORT, 8080, 1, 65535),
    host: env.HOST || '0.0.0.0',
    dataDir,
    dbFile: join(dataDir, 'diyalog.db'),
    webDir: join(kok, 'web'),
    senaryoDir: join(kok, 'senaryolar'),
    senaryoEnDosyasi: join(kok, 'senaryolar-en', 'ozet.json'),
    modelMode,
    apiKey,
    // Karakter kısa ve hızlı cevap verir; değerlendirici raporun kalitesini belirler. İkisi ayrı ayrı değiştirilebilir.
    karakterModeli: env.KARAKTER_MODELI || 'claude-haiku-5-5',
    degerlendiriciModeli: env.DEGERLENDIRICI_MODELI || 'claude-haiku-5-5',
    // Kullanım limitleri: maliyetin üst sınırını bunlar belirler (docs/NASIL_CALISIR.md → Maliyet)
    ziyaretciGunluk: sayi(env.ZIYARETCI_GUNLUK_OTURUM, 3, 1, 10000),
    // Aynı internet bağlantısından (IP) açılabilecek toplam oturum. Ziyaretçi çerezle sayılır; bu tavan çerezini silen kişinin
    // günlük site hakkını tek başına bitirmesini önler. Kişi sınırından küçük olamaz (DIY-03).
    agGunluk: Math.max(sayi(env.ZIYARETCI_GUNLUK_OTURUM, 3, 1, 10000), sayi(env.AG_GUNLUK_OTURUM, 15, 1, 10000)),
    // Ziyaretçi başına dakikadaki API isteği (ekran ve hoyrat testleri yükseltir)
    dakikalikIstek: sayi(env.DAKIKALIK_ISTEK, 40, 1, 1_000_000),
    siteGunluk: sayi(env.SITE_GUNLUK_OTURUM, 30, 1, 10000),
    bildirimUrl,
    krediUsd: Number.isFinite(krediUsd) ? krediUsd : 0,
    krediBaslangic: krediBaslangic || '0000-00-00',
    krediUyariYuzde: sayi(env.KREDI_UYARI_YUZDE, 20, 1, 90),
    mcpEnabled,
    mcpAnahtarlari,
    mcpGunluk: sayi(env.MCP_GUNLUK_OTURUM, 10, 1, 1000),
    // Aynı anda açık (bitmemiş) oturum sınırı: bellek ve eşzamanlı model çağrısı. 500 oturum ≈ 225 MB (384 MB kapta güvenli);
    // 1000 için kabı 512 MB yapın (docs/SUNUCU_KURULUMU.md → Kapasite).
    azamiAcikOturum: sayi(env.AZAMI_ACIK_OTURUM, 500, 10, 2000),
    yukTestiAnahtari,
  };
}
