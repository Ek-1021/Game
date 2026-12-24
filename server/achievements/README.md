# Başarım sayacı

Oyundaki "Oyuncuların %12'si" satırının arkasındaki küçük sunucu. Cloudflare'in **ücretsiz** planında çalışır: bir
Worker (`src/worker.ts`, `src/api.ts`) ve sayıları tutan tek bir Durable Object (`src/counter.ts`, SQLite).

**Yayında** (2026-12-24, Eren'in Cloudflare hesabı): `https://son-nobet-achievements.son-nobet.workers.dev`. Oyun bu sunucu
olmadan da eksiksiz çalışır; yalnızca yüzde satırı görünmez.

## Ne yapar

| Adres | Ne işe yarar |
| --- | --- |
| `POST /v1/sync` `{"player": "<32 hex>", "ids": ["firstKill"]}` | Oyuncuyu bir kez, her başarımını bir kez sayar |
| `GET /v1/stats` | Yalnızca toplamları verir (1 dakika bellekten) |

İkisi de `{"players": 120, "counts": {"firstKill": 97, …}}` döndürür. Yüzde = başarımı olanlar ÷ oyunu sayaç
ulaşılabilirken açan herkes. Oyun, 10 oyuncudan az varken yüzde göstermez (`MIN_PLAYERS`, `src/achievements/world-stats.ts`).

- **Kişisel veri yok.** Oyuncu, kendi cihazında üretilen rastgele bir sayıdır. İsim ve IP adresi saklanmaz, istek
  günlüğü kapalıdır. Dakikalık sınır için Cloudflare IP'yi kısa süre kendi belleğinde sayar, buraya yazılmaz.
- **Başarım listesi** doğrudan oyunun kodundan gelir (`src/achievements/definitions.ts`), ikinci bir kopyası yoktur.
  Yeni başarım eklenince sunucu yeniden yayınlanmalıdır. O zamana kadar oyun yenileri bekletir, sonra gönderir.
- **Maliyet.** Her mesaj en çok 2 satır yazar, toplamları okumak hiç satır okumaz. Ücretsiz planın günlük sınırları
  (100.000 istek, 100.000 satır yazma) aşılırsa sayaç ertesi güne kadar cevap vermez; oyun bunu fark ettirmez.

## Kötüye kullanım

Hesap istemeyen bir sayaç kandırılabilir. Şunlar zararı sınırlar: bir adresten dakikada yaklaşık 30 mesaj (Cloudflare bunu her
makinesinde ayrı sayar: aynı anda çok bağlantı açan daha fazlasını gönderebilir), günde en
çok 2.000 yeni oyuncu, en çok 4 KB mesaj, yalnızca bilinen başarımlar, yalnızca oyunun sayfasından gelen istek.

Yine de mümkün olanlar: biri betikle günde 2.000'e kadar sahte oyuncu ekleyip yüzdeleri kaydırabilir, o gün gerçek
yeni oyuncuların sayılmasını geciktirebilir ya da günlük istek hakkını bitirebilir. Kimsenin başarımını silemez, başka
bir oyuncunun kaydına dokunamaz, oyunu bozamaz. Sahte bir gün, `players` tablosundaki `day` sütunundan bulunup
temizlenebilir (hazır bir aracı yok, küçük bir kod ister).

## Yeniden yayınlama

Yeni bir başarım eklenince ya da buradaki kod değişince gerekir. Sayılar silinmez.

1. Anahtar ortamın kasasındadır, `api.cloudflare.com` isteklerine kendiliğinden eklenir. Çalışıyor mu:
   `curl https://api.cloudflare.com/client/v4/user/tokens/verify`. Çalışmıyorsa Eren <https://dash.cloudflare.com/profile/api-tokens> sayfasında **Create Token → Edit Cloudflare Workers** şablonuyla yalnızca
   bu hesap için bir anahtar oluşturur. Anahtar sohbete, depoya ya da bir dosyaya yazılmaz: Claude güvenli bir form açar
   (`request_credential`, `api.cloudflare.com`). Kendi bilgisayarında yayınlayan, `CLOUDFLARE_API_TOKEN` değişkenini kullanır.
2. Hesap numarası: `curl https://api.cloudflare.com/client/v4/accounts` (anahtarı vekil ekler).
3. Yayınla:

   ```sh
   cd server/achievements
   CLOUDFLARE_API_TOKEN=proxy-injected CLOUDFLARE_ACCOUNT_ID=… npx wrangler@latest deploy
   ```

   Önce denemek için sonuna `--name son-nobet-achievements-test` ekle: ayrı sayıları olan bir kopya kurulur. İşi bitince
   `npx wrangler@latest delete --name son-nobet-achievements-test`. Gerçek sayaca deneme oyuncusu gönderme.
4. Bak: `curl https://son-nobet-achievements.son-nobet.workers.dev/v1/stats`

Anahtar yalnızca yayınlamak içindir. Oyun ve sayaç onsuz çalışır; oyunun koduna hiçbir anahtar girmez.

Adres `src/achievements/world-stats.ts` içindeki `COUNTER_URL` sabitinde yazılıdır. Bütün ayarlar (`ratelimits` dahil) ücretsiz
planda çalışıyor (2026-12-24'te denendi: aynı bağlantıdan gelen 31. mesajdan sonrası geri çevrildi).

## Yayınlamadan deneme

`npx vitest run tests/server` ağ gerektirmez. Cloudflare'in kendi çalışma ortamında, hesapsız denemek için bu
klasörde `npx wrangler@latest dev --local`.
