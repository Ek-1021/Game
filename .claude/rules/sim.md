---
paths:
  - "src/sim/**"
  - "src/config/balance.ts"
  - "tests/sim/**"
---

# Simülasyon ve denge

- 60 Hz sabit adım ve tohumlu rastgelelik: aynı tohum aynı turu verir. `Math.random` kullanma.
- Aynı adımda öncelik: zafer, yenilgi, seviye atlama.
- Yeni silah `WEAPONS` ve `WEAPON_IDS`'e girer; Eren'in silah sıralamaları (atış hızı, menzil, şarjör, dönüş hızı)
  1–10 her seviyede korunur ve `tests/sim/gun-order.test.ts` ile denetlenir.
- Azman (kodda `tank`) hiçbir zorlukta Dev'den güçlü olmaz.
- Dengeyi hisle değil botla ölç (`tests/sim/kiting-bot.ts`), önceki ve sonraki sonucu yaz.
