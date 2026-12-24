---
paths:
  - "e2e/**"
  - ".github/workflows/**"
---

# Tarayıcı testleri

- Chromium akışları burada koşar (`npm run e2e`), GitHub'da ikinci kez koşmaz (Eren'in kararı, 2026-12-24).
- Safari'nin motoru (WebKit) burada yok. O denemeler GitHub'da, yalnızca elle başlatılınca koşar: `e2e.yml`. Arayüzü,
  dokunmayı ya da çizimi değiştiren bir sürümden önce bir kez başlat; aynı kod için tekrarlama.
- Yeni akış ya da cihaz `e2e/shards.mjs`'te bir parçaya eklenir; eklenmezse `checkShards` koşuyu durdurur.
- GitHub'ın makinesi de burası da oyunu yazılımla çizer, kareler uzayabilir: pencereleri saatle değil oyun zamanıyla (`run.time`) say.
- `window.__app` ve `window.__gameView` yalnız `?debug` ile vardır. rAF içinde atılan hata `page.evaluate`'i bekletir, zaman sınırı koy.
- Bir silahın atış sayısını, zombileri koyan aynı `page.evaluate` içinde oku.
