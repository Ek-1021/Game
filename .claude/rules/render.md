---
paths:
  - "src/render/**"
  - "src/lab/**"
  - "tests/render/**"
---

# Görüntü ve modeller

- Model uzayında y yukarı, yüz +Z yönünde, karakterin sağı −X. `headingOf = atan2(x, z)`.
- `+rx` sarkan uzvu geriye, gövdeyi öne eğer. Bir faz birimi tam bir adım döngüsüdür.
- Ton eşleme bilerek kapalı (`NoToneMapping`): ACES gece paletini karartıyordu.
- Aydınlatılan her yüzey gece yamasını kullanır (`src/render/art/vision.ts`); düz olmayan malzemede `withVision`.
- Uzun bir silahın `STANCES` duruşunda sol elin silaha yetiştiği test edilir.
- Modeli `lab.html`'de incele. Araçlar `docs/handover/tools/`: `shot.mjs` tek kare, `sheet.sh` dört açı,
  `tsheet.sh` animasyon şeridi. Dönmemesi için `&angle=0&still` ekle. Görüntüleri depoya koyma.
- Kerem'in yeni silah ya da eklenti görünümü `src/render/survivor-rigs.ts` üzerinden, oyun duraklamışken kurulur; açılışta
  ya da savaş sırasında kurma (açılışı ~4 sn uzatmıştı).
