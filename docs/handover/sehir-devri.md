# Şehir devri: zemin ve binalar nasıl yapıldı, sıradaki eşyalar nasıl yapılmalı

Bu işi hiç görmemiş bir oturum için (2026-12-24). Eren, zemin ve binaları yapan oturumun işini Claude Code oturumuna verdi:
şehri o bitirir, sonra sık görülen eşyalara geçer: arabalar, trafik lambaları, bariyerler ve benzerleri, aynı yarı gerçekçi
tarzda. Yayın için Eren'in onayı hâlâ gerekiyor.

Kısa teknik özet `yari-gercekci.md`'nin "Zemin ve binalar" bölümünde, betikler `scripts/city/README.md`'de. Burada onların
yazmadıkları var: neden böyle, ne denendi, ne açık.

## Eren'in istediği

- Ölçü, oyundaki yarı gerçekçi Asker. "Low poly değil." Zemindeki çatlaklara ayrıca dikkat istedi. "Beni şaşırt."
- İş sürerken ön izleme görmek ve onlara göre yön vermek ister. Sessiz çalışınca "feedback almıyorum" dedi: her parçada görsel
  gönder, görselin oyun içi mi Blender mi olduğunu yaz.
- Şimdiye kadar gönderilen görüntülere bir düzeltme istemedi, beğendiğini de yazmadı. Görünüm onaylanmış sayılmaz.

## Ne bitti

- **Zemin:** asfalt, kaldırım, meydan, toprak, çimen, moloz, beton. Üstünde ayrı izler: çatlak, çukur, yama, yağ, yol çizgisi, DUR,
  yaya geçidi, yaprak, çöp. Islaklık ve su birikintisi.
- **Binalar:** dükkân, apartman, yüksek bina; az, orta, çok yıkık. Pencere, dükkân önü, balkon, tente, klima, çatı eşyası,
  kırık duvar üstleri, içi açılınca eşyalı odalar.
- **Işık:** lambaların ve varillerin ışığını şehrin malzemesi hesaplar; kendi başına parlayan daireler kalktı.
- **Yan işler:** otomatik kalitenin çok yavaş cihazı kaçırması, telefona büyük resimlerin inmesi ve açılışta boş dizi için
  yapılan mipmap hesabı düzeltildi.

## Adım adım nasıl yapıldı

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
5. **Paket (`pack.py`).** 20 yüzey, 1024 ve 512 piksel; `kit.bin`; koda yerleri anlatan `pictures.json`.
6. **Oyunda kurma.** İşçi (worker) her 40 m'lik blok için `MeshBuilder` ile dört ağ üretir: `ground`, `marks`, `buildings`, `props`.
   Köşede yüzeyin numarası yazılıdır, bütün şehir tek doku dizisini okur. Bu yüzden yeni parça eklemek **çizim sayısını artırmaz**.
7. **Malzeme (`city/material.ts`).** Zeminde iki yüzey yüksekliğe göre karışır (toprak derzlere dolar). Ay, kameranın gördüğü duvarların
   arkasında kaldığı için kamera tarafından bir dolgu ışığı kabartmayı ortaya çıkarır.
8. **Bakma.** Her değişiklik oyunun kendi kamerasından görüldü (`scripts/city/preview/`). Blender'da güzel duran parça oyunda
   sık sık fazla koyu, fazla ince ya da fazla gürültülü çıktı.

## Denendi, olmadı

| Denenen | Ne oldu | Yerine |
|---|---|---|
| Doku dizisini varsayılan ayarla açmak | Küçük boylar (mipmap) hiç oluşmadı, uzaktan her şey karıncalandı | `generateMipmaps = true`, yer ayrılırken `mipmapsAutoUpdate = false` (`textures.ts`) |
| Lamba altına parlak daire sermek | Kabartmanın üstünde yüzen düz leke | Işığı malzeme hesaplar (`lamp-light.ts`) |
| Duvarları iki yüzlü çizmek | Yük üçte bir arttı | Tek yüz, kesik yerlere gerçek yüzler (`SECTION`) |
| Her pikselde lamba hesabı (zemin) | Pahalı | Zeminde köşe başına, duvarda piksel başına |
| Kesilen parçaları yalnız pikselde atmak | Görünmeyen piksel de tam bedel ödedi | Bütünüyle kesilen yüz çizilmeden atlanır (`OCCLUSION.skip`) |
| Güçlü kabartma ve canlı doku | Asker ile zombiler kayboldu | Koyu, sakin zemin; odalar loş |
| Açılan odaları aydınlık bırakmak | Girilebilir yer sanılıyordu | `CITY_LOOK.indoors` 0,42 |
| Tentelerin üçgenini azaltmak | Çizgili desen bozuldu | Tenteler `slim` dışında |
| Kırık duvar üstünü her yerde duvarla aynı hizaya koymak | İçeri çekik dükkân önünün üstünde raf gibi çıktı | Altı açıksa üstü de geri çekilir |

## Ölçülen sınırlar

- **Üçgen:** bina bloğunda binalar ortalama 21 bin, en çok 31 bin; eşyalar (`props`) bugün blok başına 6–11 bin, en çok 15 bin.
  Zemin 3–8 bin. Bir karede gölge ve 14 zombiyle 412 bin (şehirden önce 279 bin), 39 çizim.
- **İndirme:** şehir yüksek ayarda 10,9 MB, orta ve düşükte 2,9 MB. Bir yüzey ya da sayfa eklemek ≈ 0,5 MB (yüksek) ve ≈ 0,12 MB (küçük).
  Oyunun tamamı telefonda 18,6 MB (beta 1.5: 15,7).
- **Doku belleği (hesap):** yüksekte ≈ 224 MB, orta ve düşükte ≈ 56 MB. Yeni her katman ≈ 11 MB ya da ≈ 2,8 MB ekler.
- **Kare süresi:** ekran kartı olmadan eskisinin 1,4–1,65 katı. Bu, telefonun hızı değildir.

## Açık işler

- **Gerçek telefon ve tablette hiç ölçülmedi:** hız, ısınma, bellek. Yayından sonra ilk sorulacak şey bu. Takılırsa sırayla: orta ayarda
  `full: false` (kabartma ve su kalkar), `LAMP_COUNT`, binaların gölgesi.
- **Beta 1.5 ile birleşik hâlde Chromium akışları koşmadı.** Şehri yapan oturumun makinesinde tarayıcı yok, GitHub'da da artık yalnız Safari denetimi
  var. Birleşmeden önceki kodda (9eefe4b) Chromium ve Safari akışlarının hepsi geçmişti. Yayından önce `npm run e2e` şart.
- Safari denetimi birleşik kodda (36a1ff2) geçti. Sonrasında yalnız belgeler, ön izleme araçları ve üretim betikleri değişti; `src/` aynı.
- Birim testleri (1500) ve tip denetimi son hâlde geçti. Betiklerin hepsi boş klasörde sıfırdan kuruldu, resimler birebir aynı çıktı.
- `skin-material.ts`'teki ters normal hatası karakterlerdedir, şehirde yok (`preview/lit.mjs` ile ölçüldü).
- Metal yüzeydeki pas benekleri biraz eşit dağılmış; eşyalarda `metal` çok görüneceği için yakından bakmaya değer.

## Eşyalar için öneri

Bugün eşyalar `src/render/art/props/` içinde kodla kurulan, dokusuz, köşe renkli modeller. Öneri: onları da kit parçası yapıp şehrin
malzemesiyle çizmek. Aşağıdakiler öneridir, denenmedi.

### Önce altyapı

1. `props` katmanını da `MeshBuilder`'a çevir ve malzemesini `createCityMaterial('building', …, { patches: [occlusionPatch(u)] })` yap.
   Yakın kesim (`near`) ve atlama (`skip`) yalnız binalar içindir, eşyaya verme. `MeshBuilder()`'ı `skips` olmadan kur.
2. Geçiş boyunca eski ve yeni eşyalar bir arada durmalı: ya geçici beşinci ağ (blok başına bir çizim daha), ya da bütün eşyalar bitince
   tek seferde değiştirme. Parça parça gösterebilmek için birincisi, sonunda eski ağı silmek şartıyla.
3. Parçaları `kit.bin`'e değil ayrı bir `props.bin`'e yaz (aynı biçim, aynı okuyucu). Biçimin sınırları: parça başına 65.535 köşe,
   merkezden ±5,4 m (konum 1/6000 m). Kavisli lamba 6,1 m boyundadır, **sığmaz**: `write`'ın `scale`'ini o dosyada büyüt.
4. Çarpışma kutuları `src/sim/prop-shapes.ts`'te ve `tests/render/prop-shapes.test.ts` modelin kutusuna uyduğunu denetler. Önce kutuya sığan model
   yap; kutu değişirse mermi, yol bulma ve denge de değişir.

### Arabalar ve minibüs (blok başına ≈ 4 tane, en çok göze çarpan eşya)

- Yöntem `openings.py`'nin aynısı: ayrıntılı arabayı Blender'da kur, **beş yönden düz kamerayla çek** (yan, üst, ön, arka; öbür yan aynalanır),
  yeni bir sayfaya diz (`layers.json`'a `vehicles`, tür `atlas`: mavi parlaklık, cam 1). Oyundaki hafif gövdeye bu resimleri aynı yönlerden yansıt.
  Kapı aralığı, silecek, far, plaka çerçevesi, pas resimden gelir; siluet modelden.
- Kamera yukarıdan 58° bakar: kaput, tavan ve ön cam yandan daha önemlidir. Tavanı ve kaputu boş bırakma: toz, kuru yaprak, pas halkası, kırık cam.
- Bütçe önerisi: araba 1.000–1.400, minibüs 1.200 üçgen (bugünkü 620–730). Tekerlek 14–16 kenar, çamurluk boşluğu gerçek delik.
- Boya rengi tek resimden: gövde boyası nötr çekilir, rengi köşe verir. Parçada `tag`'li köşeler `cloth` rengini alır, binaların tentesi
  böyle boyanıyor; renkler `PAL.carPaints`. Yakılmış araba (`carBurnt`) aynı gövde, ayrı resim: camsız, jantlar yerde.
- Ölçüler: sedan 4,3 × 1,9 × 1,5 m, minibüs 4,8 × 2,0 × 2,0 m. Testler 4,35 × 1,95 ve 4,85 × 2,05 m'yi aşmasına izin vermez.
- Gerçek marka, amblem ya da tanınan bir modelin birebir kopyası olmasın. 80'ler–90'lar kasası genel bir biçimle yeter.

### Sokak lambası (blok başına ≈ 10, en çok tekrar eden)

- Tekrar çok olduğu için hafif kal: 200–300 üçgen. Direk 8 kenar, dipte flanş ve cıvata, kapaklı kutu, `metal` yüzeyi, dipten yukarı pas.
- `LAMP_HEADS`'teki ampul yerleri korunmalı: ışığın yeri (`city-layout`, `streetlights.ts`) ona bağlı. Yanan cam `glow` baytıyla parlar.
- Yukarıdan bakınca direk ince bir çizgidir; okunan şey baş ve gölgesidir. Emeği başa ver.

### Trafik lambası (≈ 1,4)

- 300–450 üçgen. Siperlikler gerçek yarım boru olsun, siluetin yarısı odur. Camlar `atlas` sayfasında çekilsin.
- Şehrin elektriği yok: camlar **sönük ve koyu** kalmalı. Parlak yeşil XP'nin, kırmızı tehlikenindir. Kolu düşmüş, kablodan sarkan bir çeşit hikâye katar.

### Beton bariyer, koni, bank, musluk

- Bariyer 2,0 × 0,7 × 0,9 m, 150–250 üçgen: `loft` ile New Jersey kesiti, köşeleri `slab`'daki gibi kopuk, kırıkta `rubble`, iki uçta demir halka.
  Yansıtıcı şerit ve yazı için iz sayfasındaki resimler (`marks.picture`) kullanılabilir, yeni doku gerekmez.
- Koni 100–150 üçgen, turuncu ama solgun: doygun turuncu ateş ve tehlikeyle karışır. Çöp konteyneri ve varil `sheet` ve `metal` ile çıkar.
- Moloz yığını ve yıkık duvar en kolay kazanç: `heap`, `chunk`, `top` ve `slab` parçaları zaten var, yalnız dizilecek.
- Ağaç ve çalı ayrı iş: yaprak kartı saydamlık ister, `mark` malzemesi buna uygun değil. En sona bırak.

### Önerilen sıra

Moloz ve yıkık duvar (hazır parçalarla) → bariyer ve koni → lambalar → arabalar → bank, konteyner, varil, musluk, kulübe → ağaçlar. İlk ikisi
altyapıyı ucuza dener; arabaya geçmeden malzeme ve ışık oturmuş olur. Eren en çok arabaları görecektir: tek bir arabayı bitirip
`preview/scenes/street-props.json` ile yakından ve oyun kamerasından gösterip yön almak, hepsini birden yapmaktan iyidir.

### Bitti demeden

Işık değiştiyse `node lit.mjs` · `node count.mjs` önce ve sonra · `shot.mjs` ile gündüz, gece, düşük ayar · `npm test` · `npx tsc --noEmit` · `npm run e2e` ·
bir kez Safari denetimi · bu dosya ve `yari-gercekci.md` güncel.
