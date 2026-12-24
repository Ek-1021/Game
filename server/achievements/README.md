# Başarım sayacı

Oyundaki "Oyuncuların %12'si" satırının arkasındaki küçük sunucu. Cloudflare'in **ücretsiz** planında çalışır: bir
Worker (`src/worker.ts`, `src/api.ts`) ve sayıları tutan tek bir Durable Object (`src/counter.ts`, SQLite).

**Şu an yayında değil.** Oyun bu sunucu olmadan da eksiksiz çalışır; yalnızca yüzde satırı görünmez.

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

Hesap istemeyen bir sayaç kandırılabilir. Şunlar zararı sınırlar: bir adresten dakikada yaklaşık 30 mesaj, günde en
çok 2.000 yeni oyuncu, en çok 4 KB mesaj, yalnızca bilinen başarımlar, yalnızca oyunun sayfasından gelen istek.

Yine de mümkün olanlar: biri betikle günde 2.000'e kadar sahte oyuncu ekleyip yüzdeleri kaydırabilir, o gün gerçek
yeni oyuncuların sayılmasını geciktirebilir ya da günlük istek hakkını bitirebilir. Kimsenin başarımını silemez, başka
bir oyuncunun kaydına dokunamaz, oyunu bozamaz. Sahte bir gün, `players` tablosundaki `day` sütunundan bulunup
temizlenebilir (hazır bir aracı yok, küçük bir kod ister).

## Yayınlama

Bir kez yapılır. İlk dört adım telefondaki tarayıcıdan yapılabilir.

1. <https://dash.cloudflare.com> adresinde ücretsiz hesap aç, e-postayı doğrula. Ücretsiz plan yeter.
2. **Workers & Pages** sayfasını bir kez aç ve sorarsa `workers.dev` alt alan adını seç (örnek: `sonnobet`).
3. **API Tokens → Create Token** ile **Edit Cloudflare Workers** şablonundan bir anahtar oluştur, yalnızca bu hesaba izin ver.
4. **Workers & Pages** sayfasındaki **Account ID** değerini al.
5. Anahtarı ve hesap numarasını ortam değişkeni yapıp yayınla (depoya, sohbete ya da bir dosyaya yazma):

   ```sh
   cd server/achievements
   # CLOUDFLARE_API_TOKEN ve CLOUDFLARE_ACCOUNT_ID ortamda tanımlı olmalı
   npx wrangler@latest deploy
   ```

   Komutun çalıştığı yerin `api.cloudflare.com` adresine çıkışı olmalı. Sonunda adresi yazar:
   `https://son-nobet-achievements.<alt alan adı>.workers.dev`
6. Dene: `curl https://…workers.dev/v1/stats` → `{"players":0,"counts":{…}}`
7. Bu adresi, sonunda `/` olmadan, `src/achievements/world-stats.ts` içindeki `COUNTER_URL` sabitine yaz ve oyunu yayınla.

`ratelimits` ayarının ücretsiz planda açık olduğu belgelerde açıkça yazmıyor. Yayınlama bu yüzden hata verirse
`wrangler.jsonc` içindeki o satırı sil: kod onsuz da çalışır, günlük sınır kalır.

## Yayınlamadan deneme

`npx vitest run tests/server` ağ gerektirmez. Cloudflare'in kendi çalışma ortamında, hesapsız denemek için bu
klasörde `npx wrangler@latest dev --local`.
