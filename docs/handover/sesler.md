# Sesler: ne, neden

2026-12-23'te Gemini oyunun 3 dakikalık kaydını dinledi; Eren aşağıdaki beş maddeyi onayladı.

1. **Karışık yol.** Zombi, kalp, rüzgâr ve ateş gerçek kayıt; silahlar ve arayüz kodla. Beğenilen sniper, pompalı,
   silah değiştirme ve yenilgi melodisine dokunulmaz.
2. **Hasar sesi hep duyulur.** `PRIORITY` (`sfx.ts`): ses yeri dolunca en önemsiz ve en eski ses kesilir; `hurt` anında
   dünya kısılır (`DUCK`, `audio-engine.ts`).
3. **Tek melodi.** Seviye atlama, yenilgi melodisinin yukarı çıkan hâli: sol–do–mi–sol, mi bemol yerine mi.
4. **Sessizlikle gerilim.** Sürüden ve Dev'den 5 sn önce rüzgâr diner, bütün iniltiler kesilir (saldırı hazırlığınınki de;
   kalkan kollar görünür, öteki uyarı sesleri sürer); can %30'un altında kalp atar
   (`soundscape.ts`).
5. **Müzik yalnız menüde ve boss'ta.** Eren'in Gemini'de ürettiği iki parça (2026-12-23). Menününki her ölçüde değiştiği
   için bütünü çalar (63 sn, 76 BPM, 10 ölçü). Boss'unki 9,3 sn'lik girişten sonra 41,5 sn'lik kısmı tekrarlar (104 BPM, 72 vuruş).

6. **Ganimetin kendi sesi var** (2026-12-24, sentez; Eren henüz dinlemedi). Donma, buzun çatlaması, mıknatıs, silah ve seviye
   ganimeti ayrı sesler; ötekiler aynı çanı kendi perdesinde çalar. Donma sürerken zombiler inlemez.
7. **Barut zinciri tek yükseklikte kalır.** Her patlamanın sesi, kulakta hâlâ süren öteki patlamalar kadar kısılır
   (`powderFade`, `sound-director.ts`): saniyede 5 de 60 da olsa ölçülen toplam ses 1,5 dB içinde kaldı.

## Ölçülenler

- 90 zombi ve 40 sn'de hiçbir hasar sesi atılmıyordu (en çok 19 ses, sınır 32). Sorun tınıydı: enerjisi 200 Hz altındaydı,
  telefon hoparlörü orayı çalmaz. 300 Hz üstünde kalabalığın 1,3 dB üstündeydi, şimdi yaklaşık 5,5 dB.
- İnilti eskisinden yaklaşık 3 dB kısık. Yeni bir kayıt eklenince düzeyini `MIX`'te yeniden ayarla: kayıtlar sentezden gürültülü gelir.
- Eren örnek dosyaları dinleyip onayladı (2026-12-23); gerçek telefonda oyun içinde henüz denenmedi.

## Kayıt eklemek

- Yalnızca CC0. Sonniss GDC paketi gibi "oyunda ücretsiz" sesler bu herkese açık depoya konamaz.
- `src/audio/samples/<ad>-<n>.mp3`, `samples.ts` içindeki `TAKES`, `CREDITS.md`. Toplam 600 KB sınırını test denetler.
- Müzik `scripts/sounds/build_music.py` ile kesilir, sınırı ayrı: toplam 2 MB. Çözülünce stereo dakikası ~20 MB bellek
  tutar; yeni parça eklerken 60 sn civarında kal.
