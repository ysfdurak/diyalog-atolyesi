# Diyalog Atölyesi: kurumda kurulum (Docker)

Diyalog Atölyesi kurumun kendi sunucusunda Docker ile çalışır; veri kurum ağında, `/data` biriminde kalır. Soru sorma ve liderlik pratiği: yapay zekâ karakterleriyle konuşma ve geri bildirim.

> **Kısaca:** [Sürümler](https://github.com/ysfdurak/diyalog-atolyesi/releases) sayfasından `diyalog-atolyesi-<sürüm>-kurulum-kiti.zip`
> indirin → `.env.ornek`'i `.env` olarak kopyalayıp doldurun → `docker compose up -d` → önüne HTTPS veren ters vekil koyun.

## 1. Gerekenler

| Gereken | Not |
|---|---|
| Linux sunucu (ya da Windows Server + Docker) | 1 çekirdek, 512 MB bellek yeter |
| Docker Engine 24+ ve Compose | `docker compose version` |
| HTTPS veren ters vekil | Caddy, nginx ya da IIS (ARR). Uygulama yalnız `127.0.0.1:8080` dinler. |
| İnternet | **Gerekmez.** İnternetsiz sunucuda imaj arşivi kullanılır (aşağıda). |

## 2. Paketi indirip doğrulayın

```bash
sha256sum -c SHA256SUMS.txt --ignore-missing
unzip diyalog-atolyesi-<sürüm>-kurulum-kiti.zip && cd diyalog-atolyesi-<sürüm>-kurulum-kiti
```

**İnternetsiz sunucu:** imajı arşivden yükleyin; compose aynı adı bulur ve dışarıdan çekmez.

```bash
gunzip -c diyalog-atolyesi-<sürüm>-docker-imaji.tar.gz | docker load
```

## 3. Ayarlar ve çalıştırma

```bash
cp .env.ornek .env
nano .env        # aşağıdaki tablodaki zorunlu alanlar
docker compose up -d
docker compose ps            # "healthy" görünmeli
curl -s http://127.0.0.1:8080/healthz
```

| Ayar | Ne yazılır |
|---|---|
| `APP_URL` | HTTPS adres |
| `DIYALOG_SAAT_DILIMI` | Kurumun saat dilimi, ör. `Europe/London` (boşsa Türkiye): günlük sınırlar o saatin gece yarısında yenilenir / Time zone of the organisation |
| `ANTHROPIC_API_KEY` | Kurumun kendi Anthropic API anahtarı (konuşmalar için zorunlu) |
| `KREDI_USD` | Aylık harcama sınırı (dolar); aşılınca yeni oturum açılmaz |
| `SITE_GUNLUK_OTURUM` | Günlük toplam oturum sınırı |
| `AG_GUNLUK_OTURUM` | Aynı ağdan günlük toplam. Kurumda herkes tek adresten görünür; site sınırıyla aynı yapın |

**Hesap yok:** kurum içi adreste açılır; kullanımı ters vekilde (iç ağ, Windows kimlik doğrulaması) sınırlayın.

## 4. HTTPS (ters vekil)

```caddy
# Caddyfile örneği
diyalog.kurum.local {
    reverse_proxy 127.0.0.1:8080
}
```

nginx'te `proxy_pass http://127.0.0.1:8080;` ile `proxy_set_header Host $host; proxy_set_header X-Forwarded-Proto https;
proxy_set_header X-Forwarded-For $remote_addr;` satırları yeter; sonuncusu olmazsa bütün çalışanlar tek adres görünür. `APP_URL` bu adresle aynı olmalı (çerezler buna göre `Secure` olur).

## 5. BT için: veri nerede, dışarıya ne gider?

| Soru | Cevap |
|---|---|
| Veri nerede? | `/data` Docker biriminde (oturum kayıtları (diyalog.db)). |
| Yedek | Uygulamayı kısa süre durdurup alın: `docker compose stop && docker compose cp diyalog:/data ./diyalog-yedek && docker compose start`. Çalışan veritabanının dosyasını doğrudan kopyalamayın (`tar`, `cp`): kopya bozuk çıkabilir. |
| Dışarıya ne gider? | Konuşma metinleri yanıt üretmek için **Anthropic API**'ye gider (kurumun anahtarıyla). Başka hiçbir yere. Yapay zekâsız deneme: `MODEL_MODE=mock`. |
| Kap güvenliği | Kök dosya sistemi salt okunur, Linux yetkileri kapalı, yetki yükseltme yok, bellek ve süreç sınırlı (`compose.yml`). |
| Güncelleme | `.env`'de `SURUM`'u yeni sürüme yazın → `docker compose pull && docker compose up -d` (internetsiz: yeni imaj arşivini `docker load`). Veri birimi korunur. |
| Claude bağlantısı (MCP) | Varsayılan **kapalı** (`MCP_ENABLED=false`). Açılırsa erişim anahtarla; ayrıntı depodaki `docs/MCP.md`. |

Ayrıntılı sunucu notları ve kurum hesabıyla giriş (OIDC): depodaki [docs/SUNUCU_KURULUMU.md](https://github.com/ysfdurak/diyalog-atolyesi/blob/main/docs/SUNUCU_KURULUMU.md).

## 6. Kullanıyorsanız haber verin (isteğe bağlı)

Uygulama kendiliğinden bildirim göndermez. Kurumunuzda kullanıyorsanız [bir e-posta](mailto:iletisim@ysfdurak.com?subject=Diyalog%20Atölyesi%20kurumda%20kullan%C4%B1l%C4%B1yor)
bizi sevindirir ve güvenlik güncellemelerinden haberdar olmanızı sağlar.

## 7. Lisans

PolyForm Shield 1.0.0: kişisel, okul ve kurum içi kullanım ücretsizdir ve izin gerektirmez; satış ve rakip ürün yazılı
izne bağlıdır (`LICENSE.md`).

---

## English summary

Diyalog Atölyesi runs on your own server with Docker; data stays in the `/data` volume on your network. Download the install kit
from [Releases](https://github.com/ysfdurak/diyalog-atolyesi/releases), copy `.env.ornek` to `.env` and fill in the required
settings, then `docker compose up -d` and put an HTTPS reverse proxy in front (the app listens on `127.0.0.1:8080`).
No internet needed: load the image archive with `docker load`. Each release is smoke-tested in CI in a container with
no network, a read-only root and no Linux capabilities. MCP (Claude connection) is off by default. Nothing is sent out
unless you configure it. Licence: PolyForm Shield 1.0.0 (free for personal, school and internal use).
