# Eski modellere dönüş

Eren: "Ayrıca beğenmezsem diye eski modellere de dönebilelim" (2026-12-24). İki yol var, ikisi de ayrı bir kopyada gerçekten denendi.
Eski kod oyunda durmaz; deponun geçmişinden gelir. Bu yüzden oyuna yük bindirmez.

## Yalnız bazı eşyalar eski olsun

```
node scripts/city/old-models.mjs vehicles            # yalnız arabalar
node scripts/city/old-models.mjs vehicles nature     # arabalar ve ağaçlar
node scripts/city/old-models.mjs booth               # tek bir tür
```

Gruplar: `vehicles` (araba, yanmış araba, minibüs), `street` (bariyer, koni, lamba, trafik ışığı, bank, kulübe, musluk), `junk`
(çöp torbası, konteyner, varil, döküntü, moloz, yıkık duvar), `nature` (ağaç, kuru ağaç, çalı, saksı, çeşme).

- Her çalıştırma listeyi baştan yazar: eski kalacakların **hepsi** birlikte yazılır. Vazgeçmek için değişiklikler geri alınır.
- Eski çarpışma kutuları da gelir (`src/sim/plain-shapes.ts`), yani mermi ve yürüyüş eski modele uyar.
- Eski ağaçlar da askerin üstünde seyrelir.
- Denemede (2026-12-24, `d9e3b46`): yalnız arabalar eskiyken ilgili 145 testin hepsi, dört grup birden eskiyken 180 testin 177'si geçti.
  Kalan üçü yeni modelleri anlatır (yaprakların sırası, moloz ve yıkık duvarın ölçüsü); o gruplar gerçekten eskiye dönerse testleri de değişir.
- Zemin, binalar ve ışık yeni kalır.

## Bütün şehir eski olsun

Yeni şehirden önceki son sürüm `8be349c` (beta 1.5). `<son>`, şehrin son commit'idir:

```
git diff --binary <son> 8be349c -- src build tests e2e/run.mjs > /tmp/eski-sehir.patch
git apply --3way /tmp/eski-sehir.patch
```

Yama yalnız şehirle gelenleri geri alır, sonradan eklenen başka işler kalır; aynı satırlara dokunan iş varsa git çakışma gösterir ve elle
çözülür. Denemede (2026-12-24) çakışmadan uygulandı, tip denetimi ve `tests/render`, `tests/app`, `tests/build` (414 test) geçti.

İki yolda da sonra: `npm test`, `npx tsc --noEmit`, `npm run e2e`, ekran görüntüsü.
