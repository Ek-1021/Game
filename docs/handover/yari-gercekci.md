# Yarı gerçekçi görünüm (beta 1.4)

Eren, 2026-12-24: "Artık low poly istemiyorum … Tüm geliştirmeleri, yapımları … artık semi-realistic tarzda yapacağız."
Aynı mesajdaki "3B tarzında bir oyun olmayacak" sözü low poly'yi bırakmak olarak anlaşıldı; oyun 3B kaldı.

## Ne değişti

- Asker, altı zombi türü (yürüyenin iki görünüşü var) ve bütün silahlar yarı gerçekçi modellerle değişti. Kodla kurulan eski
  modeller ve onları çizen kod silindi.
- Eren'in gönderdiği Mixamo modelleri: Yürüyen (iki tane), Tükürgen, Azman, Dev. Renkleri koyu toksik yeşile çevrildi.
- Sıfırdan yapılanlar: Asker, Koşucu, Patlayan ve silahların hepsi.
- Gönderilen Exploder (Valve) ve asker (Activision) kullanılmadı; kaynak ve izinler `src/assets/models/CREDITS.md`'de.

## Nasıl çalışıyor

- Hareketler hâlâ oyunun kendi kodu (`src/render/rig/`). Simülasyonla aynı ölçüyü paylaşır: namlu merminin çıktığı yerde,
  Azman'ın yumrukları darbenin ortasında, ayaklar adımın bastığı yerde. Bu yüzden hazır animasyon kullanılmadı.
- `src/render/skin/`: bir tür zombinin hepsi tek çizimle çizilir; kemikler bir dokudan okunur.
- Zombilerin üç ayrıntı düzeyi var (Asker ile Dev'in iki): görünen toplam zombi arttıkça hafif modele geçilir, sınırlar
  grafik ayarına göre `CHARACTER_VIEW.detailBodies`. Azman ve Dev, yüksek ve orta ayarda bir düzey daha ayrıntılı kalır.
- Işık: oyun kamerası karanlık şehre yukarıdan bakar; gerçek renkler orada siyaha döner. `SKIN_LOOK` koyu tonları açar ve
  kamera tarafından hafif bir dolgu ışığı verir. Değerler oyunun içinde bakılarak seçildi; `day…` ile başlayanlar gündüzün.
- Modeller dosyadan yüklenir (toplam ≈ 10 MB, ilk ziyarette bir kez; sonra çevrimdışı da var). Menü hemen açılır, oyun
  karakterler gelene kadar bekler ve yüzdeyi yazar. İnmeyen dosya yeniden istenir (`src/core/persist.ts`, seslerle ortak).
- Modeller nasıl yapılır: `scripts/models/README.md`.

## Şehir: zemin, binalar, sokak eşyaları

Ayrıntısı, denenip olmayanlar ve ölçümler `sehir-devri.md`'de.

- Bütün yüzeyler tek bir doku dizisinde (22 katman), blok başına üç çizim: `ground`, `marks`, `buildings` (binalar ve eşyalar). Dosyalar
  `src/assets/city/`, nasıl yapıldıkları `scripts/city/README.md`.
- `src/render/city/`: `material.ts` (iki yüzeyi yüksekliğe göre karıştırır, su birikintisi, dolgu ışığı), `textures.ts` (inene kadar
  her yüzey ortalama renginde çizilir; yazılı sayfalar oyunun dilinde iner), `mesh-builder.ts`, `kit.ts`, `strips.ts` (bloğun yalnız görünen
  şeritleri çizilir), `cutaway.ts` (askeri örten bina açılır, ağaç yaprağını döker). Şehri kuran: `art/ground.ts`, `art/buildings.ts`,
  `art/props/`.
- Çatlak, çukur, yama, boya, is, yazı gibi izler ayrı bir ağdır (`marks`): döşenen resim tekrar ettiğini belli etmesin diye tek
  seferlik her şey orada.
- Yüksek grafikte 1024, orta ve düşükte 512 piksel iner. Düşükte kabartma, su ve yansıma yoktur.
- Sokak lambasının ve varilin ışığını şehrin kendi malzemesi hesaplar (`city/lamp-light.ts`), yere serilen parlak daire kalktı.
  Lambalar gece görüş konisinin dışında da yeri aydınlatır; zombiler orada yine görünmez.
- Zemin bilerek koyu ve sakin: Asker ile zombiler üstünde seçilmeli. Resimlerin küçük boyları (mipmap) olmazsa uzaktan her şey
  karıncalanır; `tests/render/city/textures.test.ts` bunu denetler.

Güncellemede yalnız değişen dosyalar iner: `build/sw.js` adı aynı kalan (`assets/`, adında özeti olan) dosyaları eski önbellekten alır.
Otomatik kalite artık saniyede bir kareden yavaş ya da kesik kesik çizen cihazı da kurtarır (`AUTO_QUALITY.maxPauses`); önceden o kareleri
duraklama sayıyordu. e2e, oyunu denetlemeden önce şehrin ve çizimin yetişmesini bekler (`settled`).

`skin-material.ts`'teki ters normal hatası şehirde yok: şehir kendi normalini hesaplar. Işığın yönü 2026-12-24'te eğik deneme
yüzeyleriyle ölçüldü (zemin, iki yöne bakan duvar, izler).

## Sandık, ganimet ve efektleri (2026-12-24)

- Sandık ve yedi ganimet modeli tek doku takımını paylaşır; silah ganimeti silahın kendi modelidir (`supply-rack.ts`).
- Donma: zombilerin saati durur (`GameView.stoodStill`), son pozlarında kalırlar. Kırağı gövdelerin kendi gölgelendiricisindedir
  (`skin/rime.ts`): ek çizim yok, her ayrıntı düzeyinde aynı. Ekran ve yer buzu, ışığın mavileşmesi ve kırağı aynı değeri
  izler (`fx/cold.ts`); oyun durunca o da durur. Ekran buzu oyunun kendi tuvalindedir, arayüzü örtmez, dokunuş almaz.
- Mıknatıs: çekilen kürelerin izleri tek çizimdir. Barut zinciri: patlama sıklaştıkça her biri daha az parça atar, kamera
  sarsıntısı bir patlamanınkini geçmez, parlama saniyede en çok birkaç kez yanar.
- Yeni efektlerin gölgelendiricileri modeller yüklenince bir kez görünmeden çizilerek hazırlanır (`warm`); ganimet alınırken
  derleme olmaz.
- Bilinen eski hata: `skin-material.ts` içindeki `normalPatch`, three 0.187'de kullanılmayan dalı değiştiriyor; mavisi 0 olan
  normal dokularında (karakterler ve silahlar) yüzey normali içeri bakıyor. Işık ayarı bu hâle göre yapıldığı için
  düzeltilmedi: düzeltilirse `SKIN_LOOK` ile birlikte ele alınmalı.

## Dövüşün yerde bıraktığı izler (2026-12-24)

- Kan, asit, yanık, patlama izi ve Azman'ın yer çatlağı tek bir boyanmış sayfadan gelir (`splats.webp`, `scripts/models/splat_texture.py`).
  Eskiden düz renkli çokgenlerdi, yeni zeminde delik gibi duruyordu. Çizim sayısı aynı; sayfa karakter dosyalarıyla birlikte iner.
- Azman'ın ineceği yeri gösteren halka bilerek sade kaldı: o bir uyarı işaretidir.

## Eren'in kendi görselleri (2026-12-24)

- Meydan okuma resmi (`src/assets/maps/challenges.webp`) ve 50 başarım rozeti (`src/assets/badges/`) Eren'in gönderdiği
  resimlerdir; yerlerine kodla çizilmiş bir şey konmaz.
- Rozetler tek bir resimden kesildi (`scripts/badges/cut_badges.py`, kaynak `sheet.jpg`). Kaynakta her rozet ~185 piksel:
  oyundaki boyutta net, daha büyük gösterilecekse Eren'den ayrı ayrı büyük resim gerekir.

## Bakarken bilinmesi gerekenler

- Karakter boyu ve eklem yerleri modelden okunur (`frameOf`). Yeni model aynı 15 parçaya ayrılıp `.snm` yazılınca hareketler
  kendiliğinden uyar; `tests/render/cast-models.test.ts` ve `gun-hold.test.ts` boyu, tutuşu ve hortumu denetler.
- Rengi delikli olmayan türler (`surfaceOf`) alfa denetimi yapmaz: telefonda ucuzdur, gereksiz yere açma.
- Elde tutma ölçüleri `gun-hold.ts`'de; silahın ölçüleri `guns.ts`'de ve dosyadakiyle aynı olmalı.

## Hâlâ low poly olanlar

Sırayla değişecek: alev ve patlama parçaları (barut fıçısının patlaması dışında), XP küreleri, arayüz simgeleri.

## Denenmeyenler

- Gerçek telefonda hız, ısınma ve doku belleği; Safari'de görüntü yalnız GitHub'daki WebKit denetimiyle görüldü.
