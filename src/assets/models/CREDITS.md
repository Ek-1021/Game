# Modellerin kaynakları

Hepsi `scripts/models/` ile oyunun kendi biçimine (`.snm`) çevrildi. Depoda ham model dosyası (FBX, GLB, blend) yoktur ve
konmaz: Mixamo dosyaları olduğu gibi dağıtılamaz.

| Dosya | Nereden |
|---|---|
| `soldier` | Sıfırdan. Gövde ve yüz [MakeHuman](https://static.makehumancommunity.org/) ile (CC0); kask, gece görüşü, kulaklık, yelek, çanta, kılıf ve dizlikler kodla modellendi |
| `runner`, `exploder` | Sıfırdan. Gövde MakeHuman ile (CC0), üstüne yontuldu; doku yontudan pişirildi |
| `gun_*` | Sıfırdan, gerçek ölçülerle kodla modellendi |
| `crate`, `loot_*` | Sıfırdan, kodla modellendi; dokular da kodla boyandı |
| `frost.webp` | Sıfırdan, `frost_texture.py` çizer |
| `splats.webp` | Sıfırdan, `splat_texture.py` çizer |
| `walkerA`, `walkerB`, `spitter`, `tank`, `boss` | [Mixamo](https://www.mixamo.com/) karakterleri; Eren gönderdi (2026-12-24). Dosyalardaki adları: ZombieGirl, Yaku_zombie, parasiteZombie, PumpkinHulk, skeletonZombie. Sadeleştirildi, renkleri oyunun paletine çevrildi |

Zemin ve binalar (`src/assets/city/`: resimler ve `kit.bin`) sıfırdan, `scripts/city/` ile kodla yapıldı; başkasının dokusu ya da
modeli kullanılmadı.

Hareketlerin hepsi oyunun kendi kodundadır (`src/render/rig/`); Mixamo animasyonu kullanılmadı.

## İzinler

- **Mixamo**: karakterler ticari oyunlarda da ücretsiz kullanılır, ad vermek gerekmez
  ([Adobe SSS](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html)). Ham dosyaların ayrıca dağıtılması yasaktır.
- **MakeHuman** (hepsi CC0; her birinin kaydı paketinin kendi listesinde görüldü):
  sistem varlıkları (gözler, kaş, kirpik, diş, dil, `short02` saç, `male_casualsuit01`, `male_worksuit01`);
  `jartur69_middleage_slavic_male` teni (jartur69), `mindfront_aksel_skin` (Mindfront), `toigo_ankle_boots_male`
  (MargaretToigo), `learning_mma_fighting_gloves` (learning), `cortu_cargo_pants` (Cortu),
  `elvs_crude_t-shirt_male` (Elvaerwyn).

## Kullanılmayanlar

- Yüklenen Exploder (Left 4 Dead 2, "boomer") Valve'ın, yüklenen asker (Call of Duty) Activision'ındır. İkisi de oyuna ve
  depoya konmadı, yerlerine sıfırdan model yapıldı.
