# Sunucu kurulumu: diyalog.ysfdurak.com

Diyalog Atölyesi, ysfdurak.com ortak altyapısında (Docker + ortak Caddy) çalışır. Pusula ve Destek Merkezi ile aynı düzen.

```
Cloudflare (turuncu bulut, Full strict) ─▶ ortak Caddy ─(web ağı)─▶ diyalog:8080 ─▶ SQLite /data (yalnızca sayaçlar)
                                                                        └─▶ Anthropic API
```

## 1. Anthropic API anahtarı

1. [console.anthropic.com](https://console.anthropic.com) → hesap aç, ödeme yöntemi ekle ve küçük bir bakiye yükle (ör. 5 $).
2. **Limits** bölümünde **aylık harcama limiti** koy (ör. 10 $). Bu, maliyetin kesin üst sınırıdır.
3. **API Keys → Create Key**. Anahtarı kopyala; bir daha gösterilmez. Kimseyle paylaşma, GitHub'a koyma.

## 2. Cloudflare DNS

Cloudflare → `ysfdurak.com` → **DNS** → **Kayıt ekle**: `A` · ad `diyalog` · içerik SUNUCU_IP · **Proxied (turuncu bulut)**.

## 3. Sunucuda tek komut

Caddy bloğu ve kurulum betiği `ysfdurak.com` deposundadır (`sunucu/altyapi/Caddyfile`, `sunucu/kurulum-diyalog.sh`).

```bash
ssh ysf
cd ~/ysfdurak.com && git pull && bash sunucu/kurulum-diyalog.sh
```

Betik API anahtarını sorar (yazarken görünmez), `.env` dosyasını yalnızca senin okuyabileceğin şekilde oluşturur, uygulamayı derleyip başlatır ve Caddy'yi yeniden yükler.

## 4. Kontrol

- `https://diyalog.ysfdurak.com/healthz` → `{"ok":true}`
- Ana sayfada sarı "Deneme modu" kutusu **görünmemeli**. Görünüyorsa `.env` içinde `MODEL_MODE=mock` kalmıştır.
- Bir oturum oyna, raporu gör.
- `sudo docker logs diyalog --tail 20` → açılış satırında model adları ve limitler yazar.

## Güncelleme

```bash
bash ~/ysfdurak.com/sunucu/kurulum-diyalog.sh
```

## Sık kullanılanlar

| İş | Komut |
|---|---|
| Kullanım ve tahmini maliyet | `sudo docker exec diyalog node server/istatistik.js` |
| Limitleri değiştir | `.env` içinde `ZIYARETCI_GUNLUK_OTURUM`, `SITE_GUNLUK_OTURUM`; sonra güncelleme komutu (`.env` dosyası: `~/diyalog-atolyesi/.env`) |
| Değerlendiriciyi güçlendir | `.env` içinde `DEGERLENDIRICI_MODELI=claude-sonnet-5-5` |
| Kalan krediyi gör | `sudo docker exec diyalog node server/istatistik.js` → `kredi` alanı |
| Geçici olarak kapat | `sudo docker stop diyalog` |

## Kredi yükledikten sonra

`~/diyalog-atolyesi/.env` içinde iki satırı güncelle, sonra güncelleme komutunu çalıştır:

```
KREDI_USD=5                  # yeni yüklediğin tutar + önceki tahmini kalan
KREDI_BASLANGIC=2026-12-20   # yükleme tarihi
```

Kredi bittiği için kapanmış oturumlar, yüklemeden sonra en geç 30 dakikada kendiliğinden açılır.

## Kapasite (aynı anda kaç kişi?)

İki ayrı sınır var, ikisi de `.env`'de:

| Ayar | Ne sınırlar | Varsayılan | Ne zaman değiştirilir |
|---|---|---|---|
| `SITE_GUNLUK_OTURUM`, `ZIYARETCI_GUNLUK_OTURUM` | Günde kaç oturum (yapay zekâ maliyeti) | 30 / 3 | Kurum kendi anahtarıyla kullanıyorsa yükseltir (en çok 10.000 / 10.000) |
| `AG_GUNLUK_OTURUM` | Aynı internet bağlantısından günde kaç oturum | 15 | Kurumda herkes tek adresten görünür: `SITE_GUNLUK_OTURUM` ile aynı yapılır |
| `AZAMI_ACIK_OTURUM` | Aynı anda açık oturum (bellek, eşzamanlı model çağrısı) | 500 | Aynı anda 500'den fazla kişi pratik yapacaksa |

Ölçüm (ortak yük testi, 1000 sanal kullanıcı, sahte model, Aralık 2026): 500 açık oturumda kap belleği **≈ 225 MB**. Kural:

- 500 oturum → `mem_limit: 384m` (varsayılan kurulum) yeter.
- 1000 oturum → `AZAMI_ACIK_OTURUM=1000` **ve** `deploy/docker-compose.ortak.yml`'de `mem_limit: 512m`.

Sınırı bellek artırmadan yükseltmeyin: 384 MB'lık kap 800 oturumda sınıra dayanır, aşarsa sistem kabı kapatır ve açık oturumların hepsi kaybolur.

## Bildirimler (ntfy)

1. Telefona **ntfy** uygulamasını kur (App Store / Google Play).
2. Kurulum betiğinin sonunda yazan adresteki konu adına abone ol. Adres `.env` içinde `BILDIRIM_URL` satırında da durur.
3. Denemek için sunucuda: `curl -d "Deneme bildirimi" "$(grep ^BILDIRIM_URL ~/diyalog-atolyesi/.env | cut -d= -f2)"`

## Yedek

Veritabanında yalnızca günlük sayaçlar ve anonim özetler durur; kaybı kullanıcıyı etkilemez. Bu yüzden gece yedeğine eklenmedi.

## Sorun giderme

- **"Yapay zekâ servisi şu an cevap vermiyor":** `sudo docker logs diyalog --tail 50`. "HTTP 401" anahtar yanlış, "HTTP 400" model adı yanlış ya da bakiye bitmiş, "HTTP 429" Anthropic tarafında hız limiti demektir.
- **Herkes aynı ziyaretçi sayılıyor:** Caddy'nin `X-Forwarded-For` başlığını ilettiğinden emin ol (varsayılan olarak iletir). Cloudflare proxy açıkken `CF-Connecting-IP` kullanılır.

## Yapay zekâ bağlantısı (MCP) ve dışarıya giden veri

MCP için ayrı bir "MCP'siz sürüm" yoktur: tek paket, bağlantı bir ayarla açılır. Kurum kurulumunda varsayılan **kapalıdır**;
açma kararı kurumun BT'sinindir (yapay zekâ kullanım politikasına bakın).

| Durum | Nasıl | Dışarıya ne gider |
|---|---|---|
| Kapalı (varsayılan) | Ayar yazılmaz | Hiçbir şey. `/mcp` 404 döner; yapay zekâ aracı sunucuya bağlanamaz. |
| Açık | `MCP_ENABLED=true` ve `MCP_ANAHTARLARI` (en az 32 karakter) | Yalnız kurumun bağladığı yapay zekâ istemcisi (ör. Claude) bir araç çağırdığında, o aracın döndürdüğü kayıtlar o istemciye gider. Sunucu kendiliğinden hiçbir yere veri göndermez. Araç listesi: README → MCP. |

Kapalı kipin testi CI'da koşar (`/mcp` → 404). Portföy demosu (ysfdurak.com) bağlantıyı açık çalıştırır.
