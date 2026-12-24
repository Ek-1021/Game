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
  kamera tarafından hafif bir dolgu ışığı verir. Değerler oyunun içinde gece ve gündüz bakılarak seçildi.
- Modeller dosyadan yüklenir (toplam ≈ 10 MB, ilk ziyarette bir kez; sonra çevrimdışı da var). Menü hemen açılır, oyun
  karakterler gelene kadar bekler ve yüzdeyi yazar. İnmeyen dosya yeniden istenir (`src/core/persist.ts`, seslerle ortak).
- Modeller nasıl yapılır: `scripts/models/README.md`.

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

Sırayla değişecek: araçlar ve şehir eşyaları, alev ve patlama parçaları (barut fıçısının patlaması dışında), XP küreleri, arayüz
simgeleri. Zemin ve binalar ayrı bir dalda yapılıyor (`claude/yari-gercekci-sehir-2satfk`).

## Denenmeyenler

- Gerçek telefonda hız ve ısınma; Safari'de görüntü yalnız GitHub'daki WebKit denetimiyle görüldü.
