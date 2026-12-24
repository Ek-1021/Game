# Oyuna gereken model ve görsel listesi

Eren'in isteği (2026-12-23): modelleri o bulup gönderir, Claude oyuna ekler. Liste oyunun kodundan çıkarıldı. Eren seçip
göndermeden hiçbir model değişmez. İngilizce adlar oyunun kendi İngilizce metinleridir (`strings/en.ts`, wiki), çeviri değildir.

**Durum (2026-12-24):** 1–4. bölümler tamam: asker, zombiler, silahlar, ikmal sandığı ve ganimetler yenilendi. 5–10. bölümler (binalar,
araçlar, sokak eşyaları, moloz, ağaçlar, zemin) Blender ve kodla yapıldı, `claude/gelistirme` dalında Eren'in yayın onayını bekliyor.
Kalan: XP küresi (4.5), efektler (11), simgeler (12).

## Gönderirken

- Dosya türü: tercihen GLB. glTF, FBX ve OBJ de olur.
- Modelin sayfa bağlantısını da gönder; ücretsiz kullanım iznine (lisans) oradan bakarım.
- Asker ve zombilerde “rigged” ve “animated” yazanları seç. Gerisi hareketsiz olabilir.
- Tarz yarı gerçekçi (2026-12-24): dokulu, gerçek oranlı modeller seç. Low poly ve başka oyunlardan çıkarılmış model olmaz.
- Boyut ve rengi dert etme, onları ben ayarlarım. Hepsini birden bulman da gerekmez; geldikçe eklerim.

## 1. Asker

Tek karakter. İskeletli (rigged) ve animasyonlu olmalı; en önemli model bu.

| No | Ad | Oyundaki İngilizcesi | Açıklama | Boyut ve adet | Aranacak kelimeler |
|---|---|---|---|---|---|
| 1.1 | Asker (Soldier) |  | Hayatta kalan, oynadığımız karakter. Şu an: sakallı, kolları sıvalı zeytin ceket, koyu kargo pantolon, parmaksız eldiven, bot, sırt çantası, bacakta tabanca kılıfı. Gereken hareketler: silahla bekleme, koşma (ileri, geri, yana), nişan alma, ateş etme. Şu an oyunda olmayan ama gelirse iyi olacaklar: şarjör değiştirme, vurulma, ölme. | 1 model | survivor rigged, soldier rigged, post apocalyptic character |

## 2. Zombiler (Zombies)

Hepsi iskeletli ve animasyonlu olmalı. Ekranda aynı anda 180 zombi olabildiği için hafif modeller seç. Renklerini koyu toksik yeşile ben çeviririm.

| No | Ad | Oyundaki İngilizcesi | Açıklama | Boyut ve adet | Aranacak kelimeler |
|---|---|---|---|---|---|
| 2.1 | Yürüyen | Walker | Sıradan zombi, en çok bu görünür. Zayıf, yırtık gömlek ve pantolon. Hareketler: bekleme, yürüme, vurma, ölme. Birkaç farklı görünüş olursa kalabalık tek tip durmaz. | 1 model, istersen 3-4 çeşit | zombie rigged, zombie walk |
| 2.2 | Tükürgen | Spitter | Uzaktan asit tükürür. Uzun, ince, kapüşonlu; boğazında parlayan turkuaz kese var. Hareketler: yürüme, tükürme, ölme. | 1 model | spitter zombie, acid zombie, mutant |
| 2.3 | Koşucu | Runner | Dört ayak üstünde hayvan gibi koşar, üstüne atlar. Sıska, uzun kollu, pençeli. Hareketler: dört ayak koşma, atlayıp vurma, ölme. | 1 model | crawler zombie, creature quadruped, ghoul |
| 2.4 | Patlayan | Exploder | Yanına gelince patlar. Şişmiş karın, turuncu parlayan çıbanlar, ince kol ve bacak. Hareketler: yürüme, ölme. | 1 model | bloated zombie, fat zombie, exploder |
| 2.5 | Azman | Tank | İri kaslı, dev yumruklu; yere vurur. Hareketler: yürüme, iki yumrukla yere vurma, ölme. | 1 model, Yürüyen’in 1,4 katı | brute zombie, zombie tank, mutant brute |
| 2.6 | Dev | Giant | 10. dakikada çıkan boss. Şu an Yürüyen’in 2,6 kat büyütülmüş hâli; kendine özel bir modeli hak ediyor. Hareketler: yürüme, vurma, ölme, istersen kükreme. | 1 model | zombie boss, giant mutant, monster |

## 3. Silahlar (Weapons)

Kart ve düğmelerdeki silah resimleri de bu modellerden kendiliğinden çıkar. Yedisi aynı tarzda olursa iyi durur.

| No | Ad | Oyundaki İngilizcesi | Açıklama | Boyut ve adet | Aranacak kelimeler |
|---|---|---|---|---|---|
| 3.1 | Glock 17 |  | Başlangıç tabancası. Çift Tabanca eklentisinde ikincisi de bu. | 1 model | glock 17, pistol |
| 3.2 | M4A1 Karabina | M4A1 Carbine | Tüfek. | 1 model | m4a1, assault rifle |
| 3.3 | Askerî Tambur | Military Drum | M4A1’e takılan yuvarlak, büyük şarjör. | 1 model | drum magazine |
| 3.4 | Taktik Pompalı | Combat Shotgun | Pompalı. | 1 model | pump shotgun, combat shotgun |
| 3.5 | Nişancı Tüfeği | Sniper Rifle | Dürbünlü keskin nişancı tüfeği. | 1 model | sniper rifle |
| 3.6 | Altı Namlulu | Minigun | Namluları ayrı parçaysa döndürebilirim. | 1 model | minigun |
| 3.7 | Roketatar | Rocket Launcher | Omuzda taşınır. | 1 model | rocket launcher, rpg |
| 3.8 | Roket | Rocket | Roketatardan çıkıp uçan mermi. | 1 model | rocket projectile, missile |
| 3.9 | Alev Makinesi | Flamethrower | İki parça: elde tutulan alev çubuğu ve sırttaki yakıt tüpleri. Aradaki hortumu ben çizerim. | 2 parça | flamethrower |

## 4. Sandık ve ganimet (Supply crates, Loot)

Uzaktan seçilmesi gereken küçük eşyalar.

| No | Ad | Oyundaki İngilizcesi | Açıklama | Boyut ve adet | Aranacak kelimeler |
|---|---|---|---|---|---|
| 4.1 | İkmal sandığı | Supply crate | Zeytin yeşili askerî ahşap sandık, kapağında sarı yıldız. Vurularak kırılır. | 1 model | military crate, supply crate |
| 4.2 | Sağlık çantası | Medkit | Sandıktan çıkar, can verir. Beyaz haçlı. | 1 model | medkit, first aid kit |
| 4.3 | Cephane kutusu | Damage boost | Sandıktan çıkar, oyundaki adı Hasar artışı. Metal kutu, kırmızı şerit. | 1 model | ammo box, ammo can |
| 4.4 | Bantlı şarjörler | Fire rate boost | Sandıktan çıkar, oyundaki adı Atış hızı artışı. Birbirine bantlanmış iki şarjör. | 1 model | rifle magazine |
| 4.5 | XP küresi | XP orb | Zombilerden düşer. Açık yeşil kristal; çok sayıda olur, çok hafif olmalı. | 1 model | gem, crystal, orb |
| 4.6 | XP paketi | XP bundle | Sandıktan çıkar, bol XP verir. Bir arada duran birkaç yeşil kristal; XP küresinin modelinden de çoğaltabilirim. | 1 model | crystal cluster, gems |

## 5. Binalar

**Yapıldı (2026-12-24):** üç tür de oyunda, sıfırdan; model aramana gerek yok.

Kamera yukarıdan baktığı için çatılar çok görünür. Şu an her bina az, orta ya da çok yıkık olabiliyor; aynı binanın sağlam ve yıkık hâli olursa çok iyi olur.

| No | Ad | Oyundaki İngilizcesi | Açıklama | Boyut ve adet | Aranacak kelimeler |
|---|---|---|---|---|---|
| 5.1 | Dükkân |  | Tenteli, vitrinli. Tuğla ya da sıvalı. | 1-2 katlı, 2-4 çeşit | abandoned shop, ruined store |
| 5.2 | Apartman |  | Balkonlu, camları kırık. | 3-6 katlı, 2-4 çeşit | abandoned apartment, destroyed building |
| 5.3 | Yüksek bina |  | Beton, üst katları çökmüş. | 7-11 katlı, 1-3 çeşit | ruined skyscraper, destroyed tower |

## 6. Araçlar

**Yapıldı (2026-12-24):** hepsi, sıfırdan; model aramana gerek yok.

Hepsi terk edilmiş; paslı ve tozlu olanlar yakışır.

| No | Ad | Oyundaki İngilizcesi | Açıklama | Boyut ve adet | Aranacak kelimeler |
|---|---|---|---|---|---|
| 6.1 | Sedan araba |  | Şu an 6 farklı renkte. | yaklaşık 4,3 m, 1-3 çeşit | abandoned car, rusty sedan |
| 6.2 | Hatchback araba |  | Küçük, arkası düz araba. | yaklaşık 4,1 m, 1-2 çeşit | old hatchback, rusty car |
| 6.3 | Yanmış araba |  | Camsız, kararmış, paslı. | yaklaşık 4,3 m, 1 model | burnt car, wrecked car |
| 6.4 | Kargo minibüsü |  | Arkası kapalı. | yaklaşık 4,8 m, 1 model | cargo van, abandoned van |
| 6.5 | Yolcu minibüsü |  | Yanları camlı. | yaklaşık 4,8 m, 1 model | minibus, passenger van |

## 7. Sokak eşyaları

**Yapıldı (2026-12-24):** hepsi, sıfırdan; model aramana gerek yok.

| No | Ad | Oyundaki İngilizcesi | Açıklama | Boyut ve adet | Aranacak kelimeler |
|---|---|---|---|---|---|
| 7.1 | Sokak lambası, kavisli |  | Yol kenarı lambası. Işığını ben eklerim. | 6 m, 1 model | street light, street lamp |
| 7.2 | Sokak lambası, modern |  | Düz kollu, yassı başlıklı. | 6 m, 1 model | modern street light |
| 7.3 | Park feneri |  | Eski tip, kısa lamba. | 4,6 m, 1 model | park lantern, victorian lamp post |
| 7.4 | Trafik ışığı, direkli |  | Kaldırımda duran. | 3,1 m, 1 model | traffic light |
| 7.5 | Trafik ışığı, kollu |  | Yolun üstüne uzanan. | 4,8 m, 1 model | traffic light pole, hanging traffic light |
| 7.6 | Beton bariyer |  | Yol kapatan alçak beton blok. | 2 m uzunluk, 1 model | jersey barrier, concrete barrier |
| 7.7 | Trafik konisi |  | Devrilmişini aynı modelden yaparım. | 0,7 m, 1 model | traffic cone |
| 7.8 | Bank |  | Demir ayaklı, ahşap. | 1,8 m uzunluk, 1 model | park bench |
| 7.9 | Otopark kulübesi |  | Küçük, camlı bekçi kulübesi. | 2,3 × 2,3 m, 1 model | guard booth, parking booth |
| 7.10 | Yangın musluğu |  |  | 0,8 m, 1 model | fire hydrant |

## 8. Çöp, moloz ve yıkıntı

**Yapıldı (2026-12-24):** hepsi, sıfırdan; model aramana gerek yok.

Haritada en çok tekrar eden parçalar; hafif olmalı.

| No | Ad | Oyundaki İngilizcesi | Açıklama | Boyut ve adet | Aranacak kelimeler |
|---|---|---|---|---|---|
| 8.1 | Çöp konteyneri |  | Kapalı ve kapağı açık hâli var. | 1,8 m, 1-2 model | dumpster |
| 8.2 | Çöp torbaları |  | 3-6 torbalık yığın. Tek torba da yeter, ben çoğaltırım. | 1 model | trash bag, garbage bags |
| 8.3 | Yanan varil |  | Paslı varil. Ateşi ben eklerim. | 1 model | rusty barrel, burning barrel |
| 8.4 | Tuğla parçaları |  | Yerdeki küçük döküntü. | 1 model | bricks, brick debris |
| 8.5 | Kırık tahtalar |  | Yerdeki küçük döküntü. | 1 model | broken planks, wood debris |
| 8.6 | Kâğıt, kutu, şişe |  | Yerdeki çöpler. | 1 set | street litter, trash, bottle, can |
| 8.7 | Beton kırıkları |  | Yerdeki küçük taşlar. | 1 model | concrete debris, rocks |
| 8.8 | Moloz yığını |  | Beton, tuğla ve demirli olarak 3 çeşit. | 1,4-2,4 m, 1-3 çeşit | rubble pile, concrete rubble |
| 8.9 | Yıkık duvar |  | Tuğla, sıvalı ve beton olarak 3 çeşit. | yaklaşık 3 m yükseklik, 1-3 çeşit | ruined wall, broken wall |

## 9. Doğa ve park

**Yapıldı (2026-12-24):** hepsi, sıfırdan; model aramana gerek yok.

| No | Ad | Oyundaki İngilizcesi | Açıklama | Boyut ve adet | Aranacak kelimeler |
|---|---|---|---|---|---|
| 9.1 | Yapraklı ağaç |  |  | yaklaşık 5 m, 1-2 çeşit | low poly tree, oak tree |
| 9.2 | Çam |  |  | yaklaşık 5 m, 1 model | pine tree |
| 9.3 | Geniş çınar |  | Yayvan tepeli. | yaklaşık 5 m, 1 model | plane tree, wide tree |
| 9.4 | Kuru ağaç |  | Dik ve eğik duran. | 5-6 m, 1-2 çeşit | dead tree |
| 9.5 | Devrilmiş ağaç |  | Kırık gövde, yanında yatan kütük. | 3 m, 1 model | fallen tree, broken trunk |
| 9.6 | Çalı |  | Yeşil ve kurumuş. | 0,7 m yükseklik, 1-2 çeşit | bush, dry bush |
| 9.7 | Meydan çeşmesi |  | Yuvarlak havuzlu; bir sağlam, bir yıkık. | 6 m, 1-2 model | fountain, broken fountain |
| 9.8 | Beton saksı |  | İçinde çalı ya da kuru dal. | 1,7 × 1,7 m, 1 model | concrete planter |

## 10. Zemin ve duvar kaplamaları

**Yapıldı (2026-12-24):** hepsi oyunda, sıfırdan; resim aramana gerek yok.

Bunlar model değil, resim (texture). Tekrar edince ek yeri belli olmayan (seamless / tileable) olmalı.

| No | Ad | Oyundaki İngilizcesi | Açıklama | Boyut ve adet | Aranacak kelimeler |
|---|---|---|---|---|---|
| 10.1 | Asfalt |  | Yollar ve otopark. | 1-2 resim | cracked asphalt texture seamless |
| 10.2 | Kaldırım taşı |  |  | 1 resim | sidewalk pavement texture seamless |
| 10.3 | Meydan taşı |  |  | 1 resim | stone tiles texture seamless |
| 10.4 | Çimen ve toprak |  | Park zemini. | 2 resim | dry grass texture, dirt texture seamless |
| 10.5 | Molozlu zemin |  | Yıkık bloklar. | 1 resim | rubble ground texture seamless |
| 10.6 | Tuğla, sıva ve beton duvar |  | Bina modellerinin kendi kaplaması varsa gerekmez. | 3 resim | brick, plaster, concrete wall texture seamless |
| 10.7 | Yer izleri |  | Rögar kapağı, yaya geçidi, otopark çizgisi, asfalt çatlağı, su birikintisi. Arka planı saydam olmalı. | 5 resim | manhole, crosswalk, crack, puddle decal png |

## 11. Efektler

**Yapıldı (2026-12-24):** 11.2'nin yerdeki lekesi, 11.7'nin birikintisi ve 11.8; ayrıca yanık izleri.

Kalanlar kodla çiziliyor. Resim (PNG, saydam) ya da kare kare resim (sprite sheet) gerekir.

| No | Ad | Oyundaki İngilizcesi | Açıklama | Boyut ve adet | Aranacak kelimeler |
|---|---|---|---|---|---|
| 11.1 | Namlu ateşi |  |  | 1-3 resim | muzzle flash png |
| 11.2 | Kan |  | Sıçrama ve yerdeki leke. | 2-4 resim | blood splatter png |
| 11.3 | Patlama |  | Roket, Patlayan ve patlayıcı mermi için. | 1 sprite sheet | explosion sprite sheet |
| 11.4 | Alev |  | Alev makinesi, yanan zombi, napalm ve varil için. | 1 sprite sheet | fire sprite sheet |
| 11.5 | Duman ve toz |  |  | 1-2 resim | smoke png, dust png |
| 11.6 | Kıvılcım |  | Mermi duvara ya da arabaya çarpınca. | 1 resim | spark png |
| 11.7 | Asit |  | Tükürük ve yerdeki asit birikintisi. Rengini turkuaza ben çeviririm. | 1-2 resim | acid splash png, slime puddle |
| 11.8 | Yer çatlağı |  | Azman yere vurunca. | 1 resim | ground crack decal png |

## 12. Simgeler

Arayüzdeki küçük tek renk simgeler. Aynı setten gelirse iyi durur (SVG ya da PNG). Silahların simgesini modellerden çıkarabilirim.

| No | Ad | Oyundaki İngilizcesi | Açıklama | Boyut ve adet | Aranacak kelimeler |
|---|---|---|---|---|---|
| 12.1 | Geliştirmeler | Upgrades | Hasar (Damage), Saldırı Hızı (Attack Speed), Can (Health), Hareket Hızı (Move Speed), Delme (Piercing), Toplama Menzili (Pickup Range), XP Kazancı (XP Gain), Yenilenme (Regeneration), Menzil (Range), Kritik Vuruş (Critical Hit), Kaçınma (Dodge). | 11 simge | game icons, skill icons |
| 12.2 | Eklentiler | Attachments | Çift Tabanca (Dual Wielding), Askerî Tambur (Military Drum), Hızlı Doldurucu (Speedloader), Diriliş (Revive), Patlayıcı Mermiler (Explosive Bullets), Napalm Roketi (Napalm Rocket). | 6 simge | ammo icon, revive icon |
| 12.3 | Arayüz simgeleri |  | Yenile (Reroll), İlk Yardım (First Aid), Duraklat (Pause), Öldürülen (Kills), Mermi (Ammo), İkmal sandığı (Supply crate). | 6 simge | ui icons, skull icon |

## 13. Sesler ve müzik

Zombi, kalp, rüzgâr ve ateş sesleri artık gerçek kayıt (CC0); kalanlar kodla üretiliyor. Menüde ve boss'ta müzik var.

| No | Ad | Oyundaki İngilizcesi | Açıklama | Boyut ve adet | Aranacak kelimeler |
|---|---|---|---|---|---|
| 13.1 | Silah sesleri |  | 7 silahın ateşi, şarjör çıkarma ve takma, pompa, fişek doldurma, silahı ele alma, yakıt doldurma, tutuşma. | 14 ses | gunshot sound, reload sound |
| 13.2 | Zombi sesleri |  | İnleme, ölme, tükürmeye hazırlanma, tükürme, asit cızırtısı, Koşucu çığlığı, Azman hırlaması ve yere vuruşu, Dev kükremesi ve adımı. | 10 ses | zombie sounds, monster roar |
| 13.3 | Vuruş ve patlama |  | Merminin zombiye çarpması, sekmesi, kritik vuruş, patlama, sandığa vurma, sandığın kırılması. | 6 ses | impact sound, explosion sound |
| 13.4 | Oyuncu ve ödül |  | Yaralanma, kaçınma, diriliş, XP, seviye atlama, ganimet alma. | 6 ses | level up sound, pickup sound |
| 13.5 | Arayüz |  | Menü, kart seçme, kart yenileme, telsiz, zafer, yenilgi. | 6 ses | ui click, radio static, victory sound |
| 13.6 | Müzik |  | Menü, oyun ve boss için. | 3 parça | dark ambient music loop, boss music |

## 14. İsteğe bağlı

Oyunda yok ama harita resminde var; bulursan eklenebilir.

| No | Ad | Oyundaki İngilizcesi | Açıklama | Boyut ve adet | Aranacak kelimeler |
|---|---|---|---|---|---|
| 14.1 | Otobüs |  | Yolu kapatan büyük engel. | 1 model | abandoned bus |
| 14.2 | Tel örgü |  | Otopark çevresi. | 1 model | chain link fence |
| 14.3 | Demir park çiti |  |  | 1 model | iron fence |
| 14.4 | Üst geçit |  | Yıkık otoyol köprüsü. | 1 model | broken overpass, highway bridge |
| 14.5 | Sarmaşık |  | Binaların üstüne. | 1 model | ivy |
