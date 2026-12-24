# Model betikleri

Karakterleri ve silahları Blender'ın Python modülüyle (`bpy`) kurar, oyunun okuduğu dosyalara çevirir. Oyun ve testler bunları
çalıştırmaz; yalnızca model değişince gerekir. Şehrin (zemin ve binalar) betikleri ayrı: `scripts/city/README.md`. Ham dosyalar ve ara ürünler depoya konmaz (`.models/`, git dışında).

## Kurulum

```
python3 -m venv .models/venv && .models/venv/bin/pip install bpy==5.3.1 pillow numpy
git clone --depth 1 https://github.com/makehumancommunity/mpfb2 .models/mpfb2
```

MakeHuman varlık paketleri (`makehuman_system_assets`, `skins02`, `shoes01`, `gloves01`, `pants01`, `shirts01`; CC0 sürümleri)
`.models/mh/data/` altına açılır. Yollar `MODELS_WORK` ve `MPFB` değişkenleriyle değiştirilebilir (`paths.py`).

## Sıra

Her betik bir öncekinin blend dosyasını (`sol/`) açar, sonuç `snm/` altına yazılır ve `src/assets/models/`'a kopyalanır.

| Model | Sıra |
|---|---|
| Asker | `soldier_1_body` → `soldier_2_kit` → `soldier_3_helmet` → `soldier_4_materials` → `soldier_5_bind` → `soldier_6_bake 4096` → `soldier_7_export 13000 2600 0.977 7000` → `soldier_8_textures` |
| Koşucu | `horror_1_body runner` → `runner_2_sculpt` → `horror_3_bake runner 1024` → `horror_4_export runner` |
| Patlayan | `horror_1_body exploder` → `exploder_2_sculpt` → `horror_3_bake exploder 1024` → `horror_4_export exploder` |
| Silahlar | `guns` → `guns_2_bake 2048` → `guns_3_export` |
| Sandık ve ganimet | `loot` → `loot_2_bake 1024` → `loot_3_export` |
| Buz dokusu (dondurma) | `frost_texture src/assets/models/frost.webp` (Blender gerekmez) |
| Kan, asit, yanık ve yer çatlağı | `splat_texture src/assets/models/splats.webp` (Blender gerekmez) |
| Mixamo zombileri | `uploads_1_import <fbx> .models/sol/<m1..m5>.blend <evre> <boy> <eğim>` → `uploads_2_textures` → `uploads_3_islands` → `uploads_4_paint <m1..m5>` ve `uploads_5_export <m1..m5>` |

`m1`–`m5`: walkerA (.12 1.70 14), walkerB (.62 1.82 12), spitter (.30 1.88 16), tank (.10 2.35 14), boss (.55 2.75 14).
Ortak parçalar: `kit` ve `sculpt` (giysi ve yontu araçları), `gunkit`, `pose` (iskelet), `nodes`, `gunmat`, `hmat`, `lootmat` (malzemeler),
`lootstencil` (sandık ve ganimetin boya ve yazı kalıpları), `rigid` (kemiksiz modeller için `.snm` yazar: silah, sandık, ganimet),
`togame` (Mixamo iskeletini oyunun parçalarına çevirir, `.snm` yazar). `check.py <dosyalar>` üçgen yönlerini ve normalleri denetler.

## Biçim

`.snm`: "SNM1", başlık uzunluğu, JSON başlık, ikili bloklar. İki ya da üç ayrıntı düzeyi; konum 16 bit, normal 8 bit, en çok 4 kemik.
Okuyan: `src/render/skin/skin-model.ts`. Doku dosyaları: `_col.webp` renk (gerekirse saydamlık), `_nrm.jpg` kırmızı ve yeşilde
yüzey normali, mavide parlama, `_orm.jpg` gölgelenme, pürüzlülük, metal (yalnız asker, silahlar ve ganimet).
Ganimetin hiçbir yeri kendiliğinden parlamaz: `loot_nrm.jpg` mavide normalin z'sini taşır.
`frost.webp` ekranın kenarından içeri uzanan bir şerittir: kırmızı o noktanın ne zaman donduğu, yeşil buzun miktarı, mavi kabartısı.

`splats.webp` dövüşün yerde bıraktığı izlerdir: saydamlık yerin ne kadarının örtüldüğü, gri ton (0,5 oyunun verdiği renk, altı koyu, üstü
parlak). Yerleri `src/render/fx/decals.ts`'teki `SPLAT_PLACES` ile aynı olmalı.
