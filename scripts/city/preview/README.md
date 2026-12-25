# Tarayıcısız ön izleme

Oyunun gerçek sahnesini (kendi kodu, gölgelendiricileri ve dosyalarıyla) Node'da, yazılımla çizer. Bir değişikliği ~15 saniyede görmek,
iki sürümü yan yana koymak ve yükü ölçmek içindir. Oyun ve testler bunları kullanmaz; paketi oyunun `package.json`'ına girmez.

## Kurulum

```
cd scripts/city/preview && npm install
```

`gl` paketi Node 22 ister. Ayrıca `convert` (ImageMagick) ve Pillow'lu bir Python gerekir: önce `.models/venv`, yoksa `python3`
denenir, `PYTHON=` ile değiştirilir.

## Araçlar

| Komut | Yaptığı |
|---|---|
| `node shot.mjs scenes/game.json` | Sahne dosyasındaki işleri çizer, `out/` altına yazar (git dışında) |
| `node count.mjs [tohum]` | 81 blokta üçgen, kurulum süresi ve bellek (ortalama/en çok); en çok üçgen harcayan parçalar |
| `node lit.mjs` | Kabartmanın ışığı doğru yönden aldığını eğik deneme yüzeyleriyle denetler |

Ortam değişkenleri: `GAME=<klasör>` oyunun başka bir kopyasını çizer (`git worktree add` ile eski sürüm, içine `node_modules`
bağlantısı); `HIDE=ground,marks,buildings,props` o katmanları çizmez: neyin pahalı olduğu böyle bulunur.

## Hazır sahneler

`game` oyun kamerasından kavşak, park, gece · `overview` şehre dışarıdan · `street-props` araba ve lambalar yakından · `crates`
sandık, ganimet, dondurma · `bench` kare süreleri.

## Bir işin alanları

| Alan | Anlamı |
|---|---|
| `out`, `w`, `h`, `dpr` | Dosya, boy, piksel oranı |
| `seed`, `at: [x, z]` | Harita ve Asker'in yeri (en yakın boş yere konur; yazdığı son satırda görünür) |
| `time` | `day` ya da `night` |
| `quality` | `high`, `medium`, `low` |
| `lang` | Tabela ve duvar yazılarının dili: `en` ya da `tr` |
| `crowd`, `facing` | Zombi sayısı, Asker'in yönü (derece) |
| `cam` | Oyun kamerası yerine: `pos`, `look`, `fov`; `abs` dünya konumu, `uncut` binalar kesilmez, `shadow` gölge alanı (m) |
| `crate`, `loot` | Asker'e göre sandık `[x, z, dönüş]`, ganimetler `[tür, x, z, silah]` |
| `orbs` | Asker'e göre XP küreleri `[x, z, değer, kritik mi]` |
| `cheat`, `live` | Ganimeti ayağına bırakır; o kadar adım (1/60 sn) oynatır |
| `bench` | O kadar kare çizip ortancayı yazar |

Süreler ekran kartı olmadan ölçülür: yalnız iki sürümü aynı makinede kıyaslamak için anlamlıdır (±%15), telefonun hızını söylemez.
