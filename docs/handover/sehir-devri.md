# Şehir: zemin, binalar ve sokak eşyaları nasıl yapıldı

Bu işi hiç görmemiş bir oturum için (2026-12-24). Kısa teknik özet `yari-gercekci.md`'de, betikler `scripts/city/README.md`'de. Burada
onların yazmadıkları var: neden böyle, ne denendi, ne açık.

## Eren'in istediği

- Ölçü, oyundaki yarı gerçekçi Asker. "Low poly değil." Zemindeki çatlaklara ayrıca dikkat istedi. "Beni şaşırt."
- "Yakınındayken veya bu binanın arkasına geçince otomatik şeffaflaşma … özenli bir şekilde ayarla, kodla, modelle."
- "Beğenmezsem diye eski modellere de dönebilelim": `eski-modeller.md`.
- İş sürerken ön izleme görmek ister: her parçada görsel gönder, oyun içi mi Blender mi olduğunu yaz.
- Görünümü beğendiğini henüz yazmadı. **Yayın için onayı ve sürüm adını Eren verir.**

## Ne bitti

- **Zemin:** asfalt, kaldırım, meydan, toprak, çimen, moloz, beton avlu. Üstünde ayrı izler: çatlak, çukur, yama, yağ, yol çizgisi, DUR,
  yaya geçidi, yaprak, çöp, kırık döşeme. Islaklık ve su birikintisi.
- **Binalar:** dükkân, apartman, yüksek bina; az, orta, çok yıkık. Arkalarına geçilince bel hizasına kadar açılırlar, içlerinde eşyalı odalar
  görünür.
- **Eşyalar:** sedan, hatchback, yanmış araba, iki minibüs, üç lamba, iki trafik ışığı, bariyer, koni, bank, kulübe, musluk, çöp, konteyner,
  varil, moloz, yıkık duvar, ağaçlar, çalı, saksı, çeşme. Haritada low poly eşya kalmadı.
- **Yazılar iki dilde:** tabela, ilan, duvar yazısı ve yoldaki DUR / STOP oyunun diline uyar.
- **Gündüz:** Eren "gündüz pek gündüz gibi durmuyor" deyince eklendi (2026-12-24); öncesinde iki modda da ay ışığı vardı. Tek anahtar
  `src/render/daylight.ts` (`uDay`): güneş, gökyüzü ve sis `scene-setup.ts`'te; dokuların ne kadar açılacağı `CITY_LOOK` ve `SKIN_LOOK`
  içindeki `day…` değerlerinde (dokular geceye göre koyu boyandı). Lambalar gündüz söner. Işıyan her şey (küre, mermi, asit, halka)
  `fx/day-glow.ts` ile gündüz zemini boyar, yoksa açık zeminde beyaza karışır. Menünün arkasındaki şehir bilerek akşam ışığında kaldı.
- **Işık:** lambaların ve varillerin ışığını şehrin malzemesi hesaplar.

## Zemin ve binalar nasıl yapıldı

1. **Yüzeyler (`surfaces.py`, `walls.py`, numpy).** Her yüzey önce bir **yükseklik alanıdır**: taşlar, derzler, çatlaklar metre
   cinsinden çizilir. Kabartma (normal) ondan türetilir, renk de ona bakar: kir çukurda, aşınma tepede. Gerçek görünmesinin asıl
   nedeni budur; rengi ve kabartması birbirinden habersiz resim plastik durur. Resimler kenarlarında kusursuz tekrar eder.
2. **İzler (`decals.py`).** Döşenen resimde göze çarpan tek bir çatlak her 4–8 metrede tekrar görünür. Bu yüzden döşenen resim
   sakin tutuldu, tek seferlik her şey iki iz sayfasına boyandı ve oyunda yerlerine kod serpiyor (`art/ground.ts`, `mark`).
   Dört kat büyük boyanıp küçültülür.
3. **Pencere ve dükkân önleri (`openings.py`, Blender).** Her biri gerçek 3B kurulur (kasa, kırık cam, perde, kepenk, içerideki raf),
   önden düz kamerayla iki kez çekilir: bir kez ışıksız renk, bir kez normal ve parlaklık. Sonuç bir sayfaya dizilir. Oyunda bu, duvarın
   17–26 cm içine çekilmiş tek bir dörtgendir. **Çok ayrıntı, iki üçgen.**
4. **Parçalar (`kit.py`, `bl_mesh.py`, Blender).** Silueti değiştiren şeyler modellenir: balkon, tente, kırık duvar üstü, su deposu, moloz.
   54 parça, toplam 9.172 üçgen. Parçanın kendi dokusu yoktur: her yüzü ortak yüzeylerden birini (`metal`, `concrete`, `brick` …)
   metre ölçüsünde taşır, üstüne köşe rengi ve ışınla hesaplanan gölgelenme gelir. `slim` üçgenleri yarıya indirir.
5. **Paket (`pack.py`).** 22 yüzey, 1024 ve 512 piksel; `kit.bin`, `props.bin`; koda yerleri anlatan `pictures.json`.
6. **Oyunda kurma.** İşçi (worker) her 40 m'lik blok için `MeshBuilder` ile üç ağ üretir: `ground`, `marks`, `buildings` (binalar ve sokak
   eşyaları birlikte). Köşede yüzeyin numarası yazılıdır, bütün şehir tek doku dizisini okur. Bu yüzden yeni parça eklemek
   **çizim sayısını artırmaz**.
7. **Malzeme (`city/material.ts`).** Zeminde iki yüzey yüksekliğe göre karışır (toprak derzlere dolar). Ay, kameranın gördüğü duvarların
   arkasında kaldığı için kamera tarafından bir dolgu ışığı kabartmayı ortaya çıkarır.
8. **Yalnız görünen çizilir (`city/strips.ts`).** Bloğun üçgenleri kuzeyden güneye 10 şeride dizilir; çizimden önce görüş alanındaki
   şeritler seçilir. Gölge haritası her parçanın daha kaba bir listesini kullanır (`shades.mjs`). Görüntü aynı, yük yarıya yakın azaldı.
9. **Bakma.** Her değişiklik oyunun kendi kamerasından görüldü (`scripts/city/preview/`). Blender'da güzel duran parça oyunda
   sık sık fazla koyu, fazla ince ya da fazla gürültülü çıktı.

## Sokak eşyaları nasıl yapıldı

- Araç ve sokak eşyası, binaların penceresi gibi: ayrıntı resimde, siluet modelde. Fark: resimleri Blender çekmez, `vehicles.py` ve `street.py`
  numpy ile boyar. Aynı çizgiler (`vehicles.py`) hem resmi hem gövdeyi kurar, bu yüzden kapı aralığı ve far tam yerine düşer.
- Boya nötrdür (`painted`: mavi ≈ 0,45), rengi oyun verir (`PAL.carPaints`). Pas, kir, lastik ve cam kendi renginde kalır.
- Yanan şeyler ayrı parçadır (`lit_1`–`lit_3`). Şehrin elektriği yok sayılır: trafik ışıkları sönüktür, parlak yeşil ve kırmızı XP ile
  tehlikenindir.
- Yaprak kesmesi (`cutout`) yarı saydam değildir: piksel ya vardır ya yok. Sıralama gerekmez, gölge de doğru çıkar.
- Tekrar eden eşya hafif kalmalı: lambalar 300–540 üçgen, araçlar 1.360–1.700 üçgen, ağaçlar 1.330–1.500.

## Binaların ve ağaçların açılması (`src/render/city/cutaway.ts`)

- Bina ya bütündür ya bel hizasına (0,95 m) kadar açık; geçiş 0,45 sn sürer ve bina en az 0,6 sn olduğu gibi kalır, kenarında yürürken
  yanıp sönmez. Karar binanın gerçek biçimine, askerin çevresindeki 51 noktadan kameraya giden ışınlara bakılarak verilir.
- Ağaç yalnız askerin 2,7 m yakınını örtünce yapraklarını döker, 4,1 m içinde örttüğü bir yer kalmayınca geri alır. Odunu hep durur.
- Gölgeler değişmez: bina oradadır, yalnız gözden çekilmiştir. Odalar loştur (`CITY_LOOK.indoors`), girilecek yer sanılmasın.

## Özel yerler (`src/sim/special-places.ts`)

- Eren'in kararı (2026-12-25): şehri yine kod kurar, içine elle tasarlanmış yerler konur. İlki askeriye. Bir blokluk kamp küçük geldi,
  yerine 2×2 blokluk tek yerleşke istedi: aradaki yollar duvarın içinde kalır.
- Yerleri yalnız tohumdan çıkar (`placesOf`), bloklar yine birbirinden bağımsız kurulur. Yerleşke şehrin ortasındaki meydana iki blok uzaktadır ve dört
  yönden birine dönüktür; iki kontrol noktası onun kapılarına giden yollarda, ikisi şehrin başka yerindedir.
- Çizimler listedir: `CAMP` (u sağa, v kameraya doğru, metre) ve `CHECKPOINTS`. `tests/sim/special-places.test.ts` eşyaların iç içe
  girmediğini, her kapı ve gedikten iki metre genişliğinde geçildiğini, içeride kapalı kalan yer olmadığını denetler.
- Duvarın önündeki kaldırıma gediklerin hizasında sokak eşyası konmaz (`beforeBreach`); yoksa bir çöp kutusu gediği kapatabiliyor.
- Yarım kalmış eski oyunlar (`run-save`'de `places` yok) eski şehirleriyle açılır.
- Tıbbi işaret yeşil zeminde beyaz haçtır. Kızılhaç amblemi korunan bir işarettir, kullanılmaz.

## Denendi, olmadı

| Denenen | Ne oldu | Yerine |
|---|---|---|
| Doku dizisini varsayılan ayarla açmak | Küçük boylar (mipmap) hiç oluşmadı, uzaktan her şey karıncalandı | `generateMipmaps = true`, yer ayrılırken `mipmapsAutoUpdate = false` (`textures.ts`) |
| Lamba altına parlak daire sermek | Kabartmanın üstünde yüzen düz leke | Işığı malzeme hesaplar (`lamp-light.ts`) |
| Duvarları iki yüzlü çizmek | Yük üçte bir arttı | Tek yüz, kesik yerlere gerçek yüzler (`SECTION`) |
| Her pikselde lamba hesabı (zemin) | Pahalı | Zeminde köşe başına, duvarda piksel başına |
| Binada askerin çevresine yuvarlak delik açmak | Yürürken kenar çatıda sürünüyor, yarım duvarlar havada kalıyordu | Bina bütünüyle açılır ya da bütün durur (`cutaway.ts`) |
| Ağacı da binaların kuralıyla açmak | Parktaki ağaçlar asker yanlarından geçerken hep seyrekti | Ağaç yalnız askerin yakınını örtünce açılır (`CUTAWAY.tree`) |
| Seyrelen ağaçta yaprakların beşte birini bırakmak | Birkaç iri yaprak kümesi havada asılı kaldı | Yaprakların hepsi gider, dallar ve ince sürgünler modellendi |
| Moloz bloğuna düz dikdörtgen döşeme parçası sermek | Kâğıt gibi durdu | Boyanmış kırık döşeme izleri (`slab_1`, `slab_2`) |
| Beton avluyu gürültüyle lekelemek | Benekli, sahte | Dökülmüş plakalar, derzleri ve içinden çıkan ot |
| Güçlü kabartma ve canlı doku | Asker ile zombiler kayboldu | Koyu, sakin zemin; odalar loş |
| Açılan odaları aydınlık bırakmak | Girilebilir yer sanılıyordu | `CITY_LOOK.indoors` 0,42 |
| Tentelerin üçgenini azaltmak | Çizgili desen bozuldu | Tenteler `slim` dışında |
| Kırık duvar üstünü her yerde duvarla aynı hizaya koymak | İçeri çekik dükkân önünün üstünde raf gibi çıktı | Altı açıksa üstü de geri çekilir |

## Ölçülen

- **Bir karedeki üçgen** (orta ayar, 412×800, gece, 120 zombi, aynı üç yer): beta 1.5 342 / 545 / 596 bin; yeni şehir ilk hâlinde 580 / 804 /
  870 bin; son hâlde (şeritler, kaba gölgeler, dallı ağaçlar) 392 / 559 / 586 bin. Çizim sayısı 39–44, beta 1.5 ile aynı. Yükün büyük
  payı zombilerdir.
- **Bina bloğu:** bina ve eşya birlikte ortalama 36 bin, en çok 50 bin üçgen; gölgede 15 / 21 bin (`count.mjs`).
- **Askeri yerleşke:** blok başına ortalama 35 bin, en çok 47 bin üçgen; kontrol noktası olan bir bina bloğu en çok 56 bin (tohum 3).
- **İlk açılışta inen** (orta ayar, ölçüldü): beta 1.5 7,5 MB, yeni şehirle 21,0 MB; bir kez iner, sonra önbellekten açılır.
- **İndirme:** şehrin resimleri yüksekte 10,9 MB, orta ve düşükte 2,6 MB (tek dil); parçalar 2,2 MB (özel yerlerle 11,3 / 2,7 / 3,9 MB). Yeni bir sayfa ≈ 0,5 MB (yüksek), ≈ 0,12 MB
  (küçük).
- **Kare süresi ve ısınma gerçek telefon ya da tablette hiç ölçülmedi.**

## Açık işler

- Yayından sonra ilk sorulacak şey telefondaki hız ve ısınma. Takılırsa sırayla: orta ayarda `full: false` (kabartma ve su kalkar),
  `LAMP_COUNT`, binaların gölgesi.
- Yayından önce bir kez Safari denetimi (GitHub'da `e2e.yml`, elle başlatılır): buradaki makinede Safari'nin motoru yok.
- Gazete manşetleri (`windows` sayfası) iki dilde de Türkçe: harfler ~4 cm, oyun kamerasından okunmaz.
- `skin-material.ts`'teki ters normal hatası karakterlerdedir, şehirde yok (`preview/lit.mjs` ile ölçüldü).

## Şehirde bir şey değişince

Işık değiştiyse `node lit.mjs` · `node count.mjs` önce ve sonra · `shot.mjs` ile gündüz, gece, düşük ayar · `npm test` · `npx tsc --noEmit` · `npm run e2e` ·
bu dosya ve `yari-gercekci.md` güncel.
