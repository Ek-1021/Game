# Şehir betikleri

Zeminin, binaların ve sokaktaki bütün eşyaların resimlerini boyar, modellerini Blender'ın Python modülüyle (`bpy`) kurar. Hepsi
sıfırdan, kodla yapılır; hazır doku ya da model kullanılmaz. Oyun ve testler bunları çalıştırmaz; yalnızca görünüm değişince
gerekir. Ara ürünler `.models/city/` altında durur (git dışında). Oyunun içinden görüntü almak için: `preview/README.md`.
Eski modellere dönmek için: `docs/handover/eski-modeller.md`.

## Kurulum

```
python3 -m venv .models/venv && .models/venv/bin/pip install bpy==5.3.1 pillow numpy scipy
```

`openings.py` tabela ve ilan yazıları için sistem yazı tiplerini kullanır: FreeSans, Liberation Serif, Carlito, DejaVu Sans
(Debian/Ubuntu: `fonts-freefont-ttf fonts-liberation fonts-crosextra-carlito fonts-dejavu-core`). Yazılar resme çizilir, yazı tipi
dosyası oyuna girmez.

## Sıra

`scripts/city/` içinde, `../../.models/venv/bin/python` ile. Ad verilirse yalnız o yüzey yapılır, verilmezse hepsi.

| Betik | Yaptığı |
|---|---|
| `surfaces.py [ad …]` | Zemin: asfalt, kaldırım, meydan taşı, toprak, çimen, moloz, beton |
| `walls.py [ad …]` | Duvar, çatı ve iç yüzeyler: tuğla, sıva, beton panel, zift, karo, parke, duvar kâğıdı, metal, sac |
| `decals.py [marks] [stains]` | İki sayfa iz: yol izleri (çatlak, çukur, yama, boya, yağ, kırık beton) ve duvar izleri (is, sarmaşık, yazı, ilan) |
| `openings.py [windows\|fronts [ad …]]` | İki sayfa: pencereler, dükkân önleri (Blender'da kurulup önden çekilir) |
| `things.py [ad …]` | `things` sayfası: araçların ve sokak eşyalarının beş yönden resmi. Çizimleri `vehicles.py` ve `street.py`'de. `army` ve `hangar` sayfalarını da boyar (`army_views.py`, `hangar_views.py`) |
| `leaves.py` | `leaves` sayfası: yaprak dalları, iğne yaprak, kuru ot, ağaç kabuğu |
| `kit.py [ad …]` | Binaların 54 parçası: balkon, kırık duvar üstü, kopmuş döşeme kenarı, çatı eşyası, moloz, mobilya |
| `props.py [ad …]` | Sokaktaki 107 parça: araçlar, lambalar, trafik ışıkları, bariyer, moloz, yıkık duvar, ağaç, çeşme. Bitkiler `nature.py`'de, askeriyenin çadırları, engelleri ve araçları `army.py`'de, tank, helikopter ve konteyner `hangar.py`'de |
| `pack.py` | Hepsini `src/assets/city/`'ye yazar: her resim 1024 ve 512 piksel (`.s`), `kit.bin`, `props.bin`, `pictures.json`. Sonunda `shades.mjs`'i çalıştırır |
| `shades.mjs` | Her parçaya gölge için ikinci, kaba bir üçgen listesi ekler (en çok 2,5 cm sapma) |
| `old-models.mjs <grup …>` | Seçilen eşyaları beta 1.5'teki modellerine döndürür |

- `kit.py` ve `props.py`: ad verilirse yalnız o parçalar `.models/city/part.bin`'e yazılır, `bl_preview.py` onu gösterir. Oyuna girmesi için
  betik adsız çalıştırılır (`props.py` ≈ 2 dk), sonra `pack.py`.
- `pack.py` `.models/city/`'de bulunmayan sayfaya dokunmaz: tek bir sayfayı boyayıp paketlemek yeter, bütün şehri baştan yapmak gerekmez.
- **Diller:** üstünde yazı olan sayfalar (`layers.json`'da `spoken`: `fronts`, `marks`, `stains`, `army`) iki kez boyanır, `-tr` ve `-en`. Oyun yalnız
  oynanan dilinkini indirir. Yazılar bir sahne metnidir, birebir çeviri gerekmez.
- **Çarpışma:** molozun kutuları `props.py`'den çıkar (`src/sim/heaps.json`), yıkık duvarınki tersine elle yazılıdır ve model ona göre kurulur
  (`src/sim/ruins.json`). Öbürleri `src/sim/prop-shapes.ts`'te; `tests/render/prop-shapes.test.ts` modelle uyuşmalarını denetler.

Yüzeylerin sırası, metre olarak boyu ve türü `layers.json`'da. Ortak araçlar: `tex.py` (gürültü, çatlak, normal, kaydetme),
`bl_tools.py`, `bl_mesh.py` (parça biçimi), `bl_preview.py` (parçayı kendi dokusuyla gösterir).

Depoda ara ürün yoktur, gerek de yok: betikler boş klasörde hepsini yeniden kurar. Zemin ve bina betikleri 2026-12-24'te böyle denendi,
resimler bit bit aynı çıktı; sonradan eklenen `things`, `leaves` ve `props` boş klasörde ayrıca denenmedi. Süre (4 çekirdek, ilk üçü yan
yana): `surfaces` 3,5 dk, `walls` 6,5 dk, `decals` 1 dk, `openings` 6,5 dk, `kit` 12 sn, `props` 2 dk, `pack` 7 sn. `openings.py`,
`scripts/models/nodes.py`'yi de kullanır.

## Kurallar

- Oyun kamerası ~26 m'den bakar, bir metre 40–65 piksel. Görünen ayrıntı 5 cm – 1 m arasıdır: çatlak, leke, derz, kopuk kenar.
- Döşenen resimde tek başına göze çarpan bir şey olmaz, her tekrarda görünür. Böyle şeyler iz sayfasına konur.
- Oyun kamerası yukarıdan baktığı için bir eşyanın üstü yanından önemlidir: tavan, kaput, kasa üstü boş bırakılmaz.
- `_col`: ışıksız renk. `_nrm`: kırmızı sağa, yeşil resmin **aşağısına** eğim, mavi yükseklik (döşenen), parlaklık (pencere,
  dükkân) ya da örtme (iz). Resmin aşağısı duvarda yer, zeminde güneydir.
- Parlak yeşil, turkuaz, kırmızı ve turuncu şehirde kullanılmaz: onlar XP, tükürük ve tehlikenindir.
- Sıva, iç duvar ve metal nötr boyanır, rengini oyun verir (`CITY_TINTS`, `src/config/palette.ts`).

## Biçim

`kit.bin` ve `props.bin`: "SNK1", başlık uzunluğu, JSON başlık, ikili bloklar (konum 16 bit, normal 8 bit, ton ve yüzey 8 bit, doku yeri
16 bit). Başlıkta her parçanın köşeleri (`v`), üçgenleri (`i`) ve gölge üçgenleri (`s`) yazar. Okuyan: `src/render/city/kit.ts`.
Yapraklarda normalin dördüncü baytı yaprağın düşme sırasıdır (1–127), ağacın odununda 0'dır; bkz. `src/render/city/cutaway.ts`.
