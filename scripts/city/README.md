# Şehir betikleri

Zeminin ve binaların resimlerini boyar, binaların modellenen parçalarını Blender'ın Python modülüyle (`bpy`) kurar. Hepsi
sıfırdan, kodla yapılır; hazır doku ya da model kullanılmaz. Oyun ve testler bunları çalıştırmaz; yalnızca görünüm değişince
gerekir. Ara ürünler `.models/city/` altında durur (git dışında). Oyunun içinden görüntü almak için: `preview/README.md`.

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
| `decals.py [marks] [stains]` | İki sayfa iz: yol izleri (çatlak, çukur, yama, boya, yağ) ve duvar izleri (is, sarmaşık, yazı, ilan) |
| `openings.py [windows\|fronts [ad …]]` | İki sayfa: pencereler, dükkân önleri (Blender'da kurulup önden çekilir) |
| `kit.py [ad …]` | 54 parça: balkon, kırık duvar üstü, kopmuş döşeme kenarı, çatı eşyası, moloz, mobilya. `slim` üçgenleri yarıya indirir; ad verilirse `.models/city/part.bin`'e yazar |
| `pack.py` | Hepsini `src/assets/city/`'ye yazar: her resim 1024 ve 512 piksel (`.s`), `kit.bin`, `pictures.json` |

Yüzeylerin sırası, metre olarak boyu ve türü `layers.json`'da. Ortak araçlar: `tex.py` (gürültü, çatlak, normal, kaydetme),
`bl_tools.py`, `bl_mesh.py` (parça biçimi), `bl_preview.py` (parçayı kendi dokusuyla gösterir).

Depoda ara ürün yoktur, gerek de yok: 2026-12-24'te boş bir klasörde hepsi sıfırdan kuruldu, bütün resimler depodakiyle bit bit
aynı çıktı. `kit.bin` 54 parça ve 9.172 üçgenle aynı, yalnız üç parçada (`ac_split`, `solar_heater`, `sofa`) köşe sayısı her
koşuda birkaç oynuyor. Süre (4 çekirdek, ilk üçü yan yana): `surfaces` 3,5 dk, `walls` 6,5 dk, `decals` 1 dk, `openings` 6,5 dk,
`kit` 12 sn, `pack` 7 sn. `openings.py`, `scripts/models/nodes.py`'yi de kullanır.

## Kurallar

- Oyun kamerası ~26 m'den bakar, bir metre 40–65 piksel. Görünen ayrıntı 5 cm – 1 m arasıdır: çatlak, leke, derz, kopuk kenar.
- Döşenen resimde tek başına göze çarpan bir şey olmaz, her tekrarda görünür. Böyle şeyler iz sayfasına konur.
- `_col`: ışıksız renk. `_nrm`: kırmızı sağa, yeşil resmin **aşağısına** eğim, mavi yükseklik (döşenen), parlaklık (pencere,
  dükkân) ya da örtme (iz). Resmin aşağısı duvarda yer, zeminde güneydir.
- Parlak yeşil, turkuaz, kırmızı ve turuncu şehirde kullanılmaz: onlar XP, tükürük ve tehlikenindir.
- Sıva, iç duvar ve metal nötr boyanır, rengini oyun verir (`CITY_TINTS`, `src/config/palette.ts`).

## Biçim

`kit.bin`: "SNK1", başlık uzunluğu, JSON başlık, ikili bloklar (konum 16 bit, normal 8 bit, ton ve yüzey 8 bit, doku yeri
16 bit). Okuyan: `src/render/city/kit.ts`.
