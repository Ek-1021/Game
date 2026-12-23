# SON NÖBET — Tasarım Belgesi (v1, temel sürüm)

> **Arşiv:** v1'in ilk belgesi; artık bağlayıcı değil. Güncel kurallar `CLAUDE.md`'de, güncel durum `HANDOVER.md`'de.

> Tarih: 2026-12-16 · Durum: kullanıcı tüm önerileri onayladı, uygulamaya geçildi.
> "SON NÖBET", "Kerem", "Dev" ve hikâye metni **geçici** adlardır; hepsi tek dosyadan
> (`src/config/strings.tr.ts`) değiştirilebilir. *Dipnot: bu adların başka bir
> yapımda kullanılıp kullanılmadığı kontrol edilmedi.*

## 1. Niyet

3 boyutlu, low poly ama özenli görünen bir **Survivors-like** (bullet heaven) oyun.
Oyuncu bir insanı yönetir; silah kendiliğinden (ya da oyuncunun nişanıyla) ateş eder,
zombi dalgaları arasında hayatta kalınır, düşen XP toplanır, seviye atlanınca
geliştirme seçilir. Süre dolunca boss çıkar; boss ölürse tur kazanılır.

Kullanıcının en çok değer verdiği şey **tasarım**: sonuç "yapay zekâ yapmış" gibi
(AI slop) durmamalı. Bu sürüm, üzerine yeni silah, düşman ve harita ekleyeceğimiz
**sağlam temel**dir; kısa yoldan gidilmeyecek, altyapı eksiksiz kurulacak.

## 2. Hedefler / Hedef olmayanlar / Başarısızlık sayılacaklar

**Hedefler**
- Bilgisayar, telefon ve tablette aynı koddan, tarayıcıda, bir linkle oynanabilmek.
- Dokunmatik kontrollerin birinci sınıf olması (sonradan eklenmiş hissi vermemesi).
- Kalabalık zombi sahnelerinde orta seviye telefonda akıcı oynanış.
- Tüm denge sayılarının tek yerde, okunur veri dosyalarında olması.
- Oyun mantığının görüntüden ayrı ve otomatik testlerle doğrulanmış olması.

**Hedef olmayanlar (bu sürümde yok)**
- İkinci silah, ek düşman türü, kalıcı ilerleme/mağaza, çoklu dil, gamepad, müzik.
- Şarjör değiştirme (mermi ∞; tabancanın tek işi tek mermi atmak).
- Hasar sayıları (ekranı kalabalıklaştırır).

**Başarısızlık sayılacaklar (çalışsa bile)**
- Kutulardan oluşmuş "Minecraft" görüntüsü ya da gerçekçi 3D.
- Paletten bağımsız rastgele renkler, varsayılan fontlar (Arial/Inter vb.), emoji ikonlar,
  jenerik neon/cam efektli arayüz.
- Ekranı kaplayan HUD; telefonda başparmağın altında kalan önemli bilgi.
- Oyuncunun tehlike ile ödülü karıştırması (tükürük ile XP aynı renk ailesinde olmamalı).

## 3. Oynanış kuralları (kullanıcıyla anlaşılanlar)

### 3.1 Tur akışı
- Tur 00:00'da başlar. **10:00'da boss ("Dev") çıkar**; ekranda uyarı görünür.
- Boss sırasında normal zombi akışı azalır.
- Boss ölürse **kazanılır** ("ŞAFAK SÖKTÜ"); oyuncu ölürse **kaybedilir** ("NÖBET BİTTİ").
- Sonuç ekranında süre, öldürme sayısı, seviye; "Tekrar" ve "Ana menü".

### 3.2 Karakter ve silah
- Karakter: insan (Kerem). Başlangıç silahı **Glock 17** görünümlü tabanca, Seviye 1.
- Tabanca her atışta **tek mermi** atar; mermi ilk çarptığı zombide durur.
- Mermiler ve tükürük binalar, araçlar gibi **yüksek engellerden** geçemez.

### 3.3 Nişan modları (Ayarlar menüsünden seçilir)
| Mod | Bilgisayar | Dokunmatik |
|---|---|---|
| **Otomatik** | WASD/ok tuşları ile hareket; silah görüş hattındaki en yakın zombiye kendisi nişan alıp ateş eder (sert dönüş serbest). | Tek joystick; parmağın değdiği yerde belirir. |
| **Manuel** | WASD ile hareket; nişan fare yönünde; **sol tık basılıyken** ateş. | Sol joystick hareket, sağ joystick nişan; **sağ joystick'e basılı tutuldukça** ateş, sürükledikçe nişan yönü değişir. |

### 3.4 Düşmanlar
- **Yürüyen (normal zombi):** normal hız ve can; yakın menzile girince kollarını kaldırır
  (kısa hazırlık), sonra vurur. Hazırlık sırasında uzaklaşan oyuncu darbeden kaçabilir.
- **Tükürgen:** belli menzile girince durur, boğaz kesesi şişer ve parlar (uyarı), sonra
  **parlak turkuaz asit tükürüğü** fırlatır. Tükürük oyuncuya değerse hasar verir.
  Görünüşü farklı: sarkık alt çene, şişkin boğaz kesesi, daha kambur ve ince yapı.
- **Dev (boss):** Yürüyen ile aynı model, ~2,6 kat büyük; canı ve hasarı yüksek,
  geri itilmez, adımlarında kamera hafif sarsılır.
- Renkler: zombiler **koyu toksik yeşil**; tükürük **parlak turkuaz**; XP **açık yeşil**.

### 3.5 XP ve seviye
- Ölen zombiden açık yeşil XP küresi düşer. Toplama menziline giren küre oyuncuya çekilir.
- Gereken XP dolunca seviye atlanır: **oyun durur**, ağırlıklı rastgele **3 kart** çıkar.
- Bir anda birden fazla seviye atlanırsa kartlar sırayla gelir.
- 10. seviyeye ulaşan geliştirme havuzdan çıkar. 3'ten az seçenek kalırsa boşluklar
  **İlk Yardım** kartı (canın %30'unu yeniler) ile dolar.

### 3.6 Geliştirmeler ve hesaplama kuralı
- 1 silah geliştirmesi (Tabanca, Sv1 → Sv10) + 4 pasif (Can, Hareket Hızı,
  Saldırı Hızı, Hasar; her biri Sv1 → Sv10).
- **Yüzdelik artışlar toplanır, temel değere bir kez uygulanır** (kullanıcı kuralı):
  - `son hasar = temel hasar × (1 + silah seviyesi % + hasar pasifi %)`
    Örnek: temel 100, silah +%10, pasif +%15 → 100 × 1,25 = **125** (110'un %15'i değil).
  - `atış hızı = temel atış hızı × (1 + silah % + saldırı hızı pasifi %)`
    (atışlar arası süre = 1 / atış hızı → hiçbir zaman sıfıra inmez)
  - `hareket hızı = temel × (1 + hareket pasifi %)`
  - `maksimum can = temel + can pasifinden gelen sabit artışlar` (seçilince eklenen
    miktar kadar can da yenilenir)

## 4. Denge v1 (tüm sayılar `src/config/` altında; test ederek ayarlanacak)

**Oyuncu:** 100 can · 5,0 m/sn hız · 2,2 m toplama menzili · hasar sonrası 0,4 sn dokunulmazlık.

**Tabanca (Sv1):** 10 hasar · 1,6 atış/sn · mermi hızı 34 m/sn · menzil 18 m.

| Tabanca seviyesi | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
|---|---|---|---|---|---|---|---|---|---|
| Hasar +% (o seviyede) | 15 | 15 | 20 | 20 | 25 | 25 | 30 | 30 | 40 |
| Atış hızı +% | 8 | 8 | 10 | 10 | 12 | 12 | 14 | 14 | 16 |

Sv10'da toplam: hasar +%220, atış hızı +%104.

| Pasif | Seviye başına | Sv10 toplamı |
|---|---|---|
| Can | +20, +20, +25, +25, +30, +30, +35, +35, +40, +40 | +300 can |
| Hareket Hızı | +%5 | +%50 |
| Saldırı Hızı | +%8 | +%80 |
| Hasar | +%10 | +%100 |

**Kart olasılık ağırlıkları:** Tabanca 30 · Hasar 22 · Saldırı Hızı 18 · Can 16 · Hareket Hızı 14.

**XP:** Yürüyen 1, Tükürgen 3. Seviye L → L+1 için gereken: `5 + 3 × (L − 1)`.

| Düşman | Can | Hız | Saldırı |
|---|---|---|---|
| Yürüyen | 20 | 2,4 m/sn (±%10) | 1,1 m menzil · 0,45 sn hazırlık · 10 hasar · 1,0 sn bekleme |
| Tükürgen | 16 | 2,0 m/sn | 7–10 m'de durur · 0,7 sn hazırlık · 12 hasar · tükürük 10 m/sn · 3 sn bekleme |
| Dev | 2200 | 1,9 m/sn | 2,4 m menzil · 0,6 sn hazırlık · 30 hasar |

Zamanla güçlenme: can × (1 + 0,18 × dakika), hasar × (1 + 0,08 × dakika). Boss etkilenmez.

**Zombi çıkışı:** ekranın hemen dışında, yürünebilir noktalarda.

| Dakika | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | Boss |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Hedef canlı sayısı | 6 | 14 | 22 | 30 | 38 | 46 | 54 | 62 | 70 | 80 | 30 |
| Çıkış/sn | 0,8 | 1,2 | 1,6 | 1,9 | 2,2 | 2,5 | 2,8 | 3,1 | 3,4 | 3,8 | 1,0 |
| Tükürgen oranı | %0 | %8 | %12 | %15 | %18 | %20 | %22 | %24 | %25 | %25 | %15 |

Her dakikanın 30. saniyesinde oyuncunun etrafında halka şeklinde bir **dalga** çıkar
(12 + 2 × dakika zombi). Çok geride kalan zombiler ekranın önüne taşınır.

## 5. Dünya: yıkık şehir

- **Sonsuz, prosedürel şehir:** 40 m'lik parçalar (30 m blok + çevresinde yollar).
  Aynı tohumla hep aynı şehir oluşur. Başlangıç noktası açık bir meydan.
- Blok türleri: binalar (alçak dükkanlar + harap yüksek binalar), park (ağaçlar, banklar,
  kuru çeşme), meydan (çeşme), otopark (terk edilmiş araçlar), çökmüş enkaz alanı.
- Yol detayları: terk edilmiş/yanmış araçlar, beton bariyerler, koniler, sokak lambaları
  (bazıları yanıyor), trafik lambaları, çöp torbaları, konteynerler, rögarlar, çatlaklar,
  yarı silinmiş yaya geçitleri, ateş varilleri.
- Binalar harap: kırık camlar, kepenkleri inik ya da sökülmüş dükkanlar (gerçek marka yok),
  yırtık tenteler, kırık üst katlar ve açıkta kalan döşemeler, diplerinde moloz.
- Kamera ile oyuncu arasına giren binalar oyuncunun çevresinde **delik açılarak**
  şeffaflaşır (oyuncu hiç kaybolmaz).
- Zombiler binaların etrafından dolaşır (yol bulma: oyuncuya göre güncellenen akış alanı).

## 6. Sanat yönü

- **Low poly, yüzeyleri belirgin (flat shading)**; kutu değil: kenarları pahlı,
  uzuvları incelen, silüeti okunur parçalar. Doku yok; renkler küçük, seçilmiş bir
  paletten köşe rengi olarak; köşelere **önceden hesaplanmış ortam gölgesi (AO)**.
- Karakter (referans görselden yorumlanarak): koyu saçlı, sakallı adam; cepli, kolları
  kıvrık haki-yeşil ceket, gri tişört, koyu kargo pantolon, parmaksız eldiven,
  kahverengi bot, sırt çantası, bacak kılıfı. Silah: Glock 17 silüeti (sürgü, tetik
  korkuluğu, kabza açısı).
- Zombiler aynı ten rengi ailesinde (koyu toksik yeşil), ayrı silüetler: Yürüyen kambur,
  bir kolu öne uzanmış, yırtık gömlek; Tükürgen şişkin parlak turkuaz boğaz kesesi,
  sarkık çene, ince uzuvlar.
- **Işık:** gece. Soğuk ay ışığı (gölgeli), mor-lacivert ortam ışığı, sis; sıcak
  turuncu sokak lambası havuzları, ateş varilleri, namlu alevi. Vurgu renkleri sadece
  oyun için önemli şeylerde: XP açık yeşil, asit turkuaz, hasar kırmızı.
- Kazanınca gökyüzü şafak rengine döner.

### Arayüz
- Fontlar: **Barlow Condensed** (başlık, sayılar) + **Barlow** (metin); OFL lisanslı,
  oyunla birlikte paketlenir (dış sunucuya bağlı değil). Türkçe karakterleri destekler.
- Kendi çizdiğimiz tutarlı SVG ikon seti (tabanca, can, hareket, saldırı hızı, hasar).
- **HUD:** üstte ince XP çubuğu + seviye; altında süre; sağda öldürme sayısı;
  sol üstte silah/pasif ikonları ve seviyeleri; sağ üstte duraklat düğmesi;
  can çubuğu karakterin ayağının altında. Boss sırasında üstte boss can çubuğu.
  Çentikli ekranlar için güvenli alan boşlukları. Dikey ve yatay ekran desteklenir.
- Seviye kartları: yatayda yan yana, dikeyde alt alta; tabanca kartında silahın 3D görüntüsü.
- Menüler: ana menü (arka planda canlı şehir), duraklatma, ayarlar, sonuç ekranı.
- Ayarlar: nişan modu, ses düzeyi / sessiz, grafik kalitesi (Otomatik / Yüksek / Düşük).
  Ayarlar cihazda saklanır.

## 7. Ses

Tüm efektler kodla sentezlenir (dosya yok, lisans sorunu yok): tabanca, zombi
inlemesi, vuruş, ölüm, tükürük hazırlığı ve atışı, asit cızırtısı, oyuncu hasarı,
XP toplama (art arda toplandıkça incelen ton), seviye atlama, kart seçimi, menü,
boss kükremesi ve adımları, zafer ve yenilgi. Ses düzeyi ve sessize alma ayarı var.
Mobil tarayıcılarda ses ilk dokunuşla açılır. Altyapı, ileride gerçek kayıtlarla
değiştirmeye hazır.

## 8. Teknik yaklaşım

### Değerlendirilen yollar
1. **Seçilen — Tarayıcı oyunu (TypeScript + Three.js), modeller kodla:** Tüm modeller
   repoda kod olarak yazılır, oyun açılırken üretilir; zombi kalabalıkları her vücut
   parçası için tek çizimle (instancing) çizilir, animasyonlar kodla. Tek dil, tek araç;
   modelleri birlikte kolayca değiştirebiliriz; telefonda kalabalık için en verimli yol.
2. **Blender ile betikle modelleme (glTF):** Modelleme araçları daha güçlü, ama ~430 MB
   ek araç; iskeletli modeller yüzlerce zombide telefonda pahalı; üretilen dosyaları
   birlikte düzenlemek zor. Elendi.
3. **Oyun motoru (Unity/Godot) web çıktısı:** Bu ortamda motorun editörünü kullanamam;
   web çıktısı daha ağır. Elendi.
4. **Yapay zekâ ile 3D model üretimi:** Kullanıcının kaçınmak istediği "AI slop" görüntüye
   en yakın yol, kontrol bizde olmaz. Elendi.

### Yapı
- **Vite + TypeScript + Three.js** (WebGL). Testler: **Vitest** (oyun mantığı),
  **Playwright** (açılış, kontroller, ekran görüntüleri).
- **Simülasyon görüntüden ayrı:** `src/sim/` saf TypeScript, Three.js bilmez, sabit
  60 Hz adımla çalışır, tohumlu rastgelelik ile test edilebilir. `src/render/` her karede
  simülasyon durumunu okuyup çizer.
- Çarpışma: 1 m'lik ızgara (yürünebilir / alçak engel / yüksek engel). Komşu sorguları
  için uzamsal ızgara. Yol bulma: oyuncu çevresinde akış alanı (BFS).
- Performans: parça başına instancing, parça başına birleştirilmiş şehir geometrisi,
  sahte parıltılar (bloom yok), kaliteye göre gölge ve çözünürlük, kare hızı düşerse
  çözünürlüğü kendiliğinden azaltma.
- **Yayın:** GitHub Actions, `main` dalına her gönderimde testleri çalıştırır, derler ve
  GitHub Pages'e yükler. Diğer dallarda sadece test + derleme.
- Geliştirici araçları: `?debug` ile kare hızı, XP verme, boss'u hemen çağırma, zaman atlama.
  `lab.html` ile modelleri oyun ışığında döndürerek inceleme sayfası.

## 9. Uygulayıcıya kalanlar

Model detayları, efekt zamanlamaları, ses sentez parametreleri, kamera açısı ve
mesafesi (ekran oranına göre sabit görüş alanı), kalite ön ayarlarının eşikleri:
uygulayıcının kararı; hepsi config dosyalarında tutulur ve test oynanışıyla ayarlanır.
