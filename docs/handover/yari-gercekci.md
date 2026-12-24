# Yarı gerçekçi görünüm (beta 1.4)

Eren, 2026-12-24: "Artık low poly istemiyorum … Tüm geliştirmeleri, yapımları … artık semi-realistic tarzda yapacağız."
Aynı mesajdaki "3B tarzında bir oyun olmayacak" sözü low poly'yi bırakmak olarak anlaşıldı; oyun 3B kaldı.

## Ne değişti

- Asker, altı zombi türü (yürüyenin iki görünüşü var) ve bütün silahlar yarı gerçekçi modellerle değişti. Kodla kurulan eski
  modeller ve onları çizen kod silindi.
- Eren'in gönderdiği Mixamo modelleri: Yürüyen (iki tane), Tükürgen, Tank, Dev. Renkleri koyu toksik yeşile çevrildi.
- Sıfırdan yapılanlar: Asker, Koşucu, Patlayan ve silahların hepsi.
- Gönderilen Exploder (Valve) ve asker (Activision) kullanılmadı; kaynak ve izinler `src/assets/models/CREDITS.md`'de.

## Nasıl çalışıyor

- Hareketler hâlâ oyunun kendi kodu (`src/render/rig/`). Simülasyonla aynı ölçüyü paylaşır: namlu merminin çıktığı yerde,
  Tank'ın yumrukları darbenin ortasında, ayaklar adımın bastığı yerde. Bu yüzden hazır animasyon kullanılmadı.
- `src/render/skin/`: bir tür zombinin hepsi tek çizimle çizilir; kemikler bir dokudan okunur.
- Zombilerin üç ayrıntı düzeyi var (Asker ile Dev'in iki): görünen toplam zombi arttıkça hafif modele geçilir, sınırlar
  grafik ayarına göre `CHARACTER_VIEW.detailBodies`. Tank ve Dev, yüksek ve orta ayarda bir düzey daha ayrıntılı kalır.
- Işık: oyun kamerası karanlık şehre yukarıdan bakar; gerçek renkler orada siyaha döner. `SKIN_LOOK` koyu tonları açar ve
  kamera tarafından hafif bir dolgu ışığı verir. Değerler oyunun içinde gece ve gündüz bakılarak seçildi.
- Modeller dosyadan yüklenir (toplam ≈ 9 MB, ilk ziyarette bir kez; sonra çevrimdışı da var). Menü hemen açılır, oyun
  karakterler gelene kadar bekler ve yüzdeyi yazar. İnmeyen dosya yeniden istenir (`src/core/persist.ts`, seslerle ortak).
- Modeller nasıl yapılır: `scripts/models/README.md`.

## Bakarken bilinmesi gerekenler

- Karakter boyu ve eklem yerleri modelden okunur (`frameOf`). Yeni model aynı 15 parçaya ayrılıp `.snm` yazılınca hareketler
  kendiliğinden uyar; `tests/render/cast-models.test.ts` ve `gun-hold.test.ts` boyu, tutuşu ve hortumu denetler.
- Rengi delikli olmayan türler (`surfaceOf`) alfa denetimi yapmaz: telefonda ucuzdur, gereksiz yere açma.
- Elde tutma ölçüleri `gun-hold.ts`'de; silahın ölçüleri `guns.ts`'de ve dosyadakiyle aynı olmalı.

## Hâlâ low poly olanlar

Sırayla değişecek: şehir (binalar, araçlar, eşyalar, zemin), ikmal sandığı ve ganimetler, alev ve patlama parçaları,
arayüz simgeleri.

## Denenmeyenler

- Gerçek telefonda hız ve ısınma; Safari'de görüntü yalnız GitHub'daki WebKit denetimiyle görüldü.
