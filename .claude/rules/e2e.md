---
paths:
  - "e2e/**"
  - ".github/workflows/**"
---

# Tarayıcı testleri

- E2E, `claude/**` dallarında GitHub Actions'ta Chromium ve WebKit ile koşar. Yerelde tarayıcı varsa `npm run e2e`.
- Yeni akış ya da cihaz `e2e/shards.mjs`'te bir parçaya eklenir; eklenmezse `checkShards` koşuyu durdurur.
- CI oyunu yazılımla çizer, kareler uzayabilir: pencereleri saatle değil oyun zamanıyla (`run.time`) say.
- `window.__app` ve `window.__gameView` yalnız `?debug` ile vardır. rAF içinde atılan hata `page.evaluate`'i bekletir, zaman sınırı koy.
- Bir silahın atış sayısını, zombileri koyan aynı `page.evaluate` içinde oku.
