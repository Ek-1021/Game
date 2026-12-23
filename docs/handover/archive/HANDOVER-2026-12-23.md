# HANDOVER — SON NÖBET (devir notu)

> Sohbet geçmişi olmayan yeni bir Claude Code oturumu bu belgeyle işi kaldığı yerden
> sürdürebilsin diye yazıldı. Her kilometre taşında güncellenir.
> Son güncelleme: 2026-12-21 — U1–U8, V1–V3, W1–W5, 0.8v (X1–X8), 0.9v (Y1–Y8), beta 1.0 (Z0–Z7), beta 1.1 (A1–A9) ve beta 1.2 (B1–B9) bitti; oyun GitHub Pages'te yayında: https://ek-1021.github.io/Game/
> Oyunun sürümü: **beta 1.2** (`src/config/version.ts`; her ekranın sol alt köşesinde). Yeni bir sürümde Eren'e sor, burayı da güncelle.
> Oyun wikisi (PDF, koddan üretilir): https://ek-1021.github.io/Game/wiki/son-nobet-wiki-tr.pdf

---

## 0. İlk 10 dakika: başlangıç kontrol listesi (sırayla yap)

1. **Dalı al.** Güncel iş `main`'de (V1–V3, W1–W5, 0.8v, 0.9v, beta 1.0, beta 1.1 ve beta 1.2 `claude/project-thread-hlx19q` dalında yapılıp main'e alındı; ondan önce
   U1–U8 `claude/bold-goldberg-222li8`, Task 1–11 `claude/determined-maxwell-3chxag` dalındaydı).
   ```bash
   git fetch origin main
   git checkout -B <sana-verilen-dal> FETCH_HEAD
   ```
   Oturumun sistem talimatı sana **başka bir geliştirme dalı** verdiyse o dala push edeceksin.
   O dalı bu commit'ten oluştur: `git checkout -B <sana-verilen-dal> FETCH_HEAD`.
   Aynı geçmişi sürdürürsün. `main`'e push yok, PR yok (Eren istemedikçe).
2. **Kurulum ve doğrulama.** Hepsi temiz olmalı:
   - `npm ci`
   - `npm test`: **1276 test geçmeli** (denge testi ~30 sn sürer)
   - `npx tsc --noEmit`
   - `npx vite build`
3. **Kayıt defterini geri koy.** `.superpowers/` git dışıdır; kopyası depoda:
   ```bash
   mkdir -p .superpowers/sdd/2026-12-16-son-nobet-v1
   cp docs/handover/progress.md .superpowers/sdd/2026-12-16-son-nobet-v1/progress.md
   ```
4. (Task 12'nin yarım testi artık gerçek test: `tests/render/crowd.test.ts`. Geri koyulacak dosya yok.)
5. **Belgeleri oku:** bu belgenin tamamını, sonra spec'i ve planın Task 17'den sonraki bölümlerini.
   - Spec (bağlayıcı otorite): `docs/superpowers/specs/2026-12-16-son-nobet-design.md`
   - Plan: `docs/superpowers/plans/2026-12-16-son-nobet-v1.md`
6. **Becerileri yükle:**
   - `superpowers:executing-plans` (satır içi yürütme, alt ajan yok)
   - `superpowers:test-driven-development`
   - Görev betikleri şu komutla bulunur:
     `find / -path '*skills/executing-plans/scripts/task-start' 2>/dev/null | head -1`.
     `task-done` aynı klasördedir.
   - Betikler yoksa defter satırını aynı biçimde elle yaz (§9).
7. §4'teki işten devam et.

---

## 1. Oyunun amacı

- Tarayıcıda oynanır: PC, telefon ve tablet, tek link, GitHub Pages.
- **3B low poly ama özenli** bir *Survivors-like / bullet heaven*.
- Mekân: gece, yıkık bir şehir.
- Oyuncu insan karakter Kerem'i yönetir. Silahı Glock 17 görünümlü tabanca; her atışta tek mermi atar.
- Zombi dalgaları gelir. Ölen zombiden açık yeşil XP küresi düşer. Seviye atlanınca 3 ağırlıklı kart çıkar.
- **10:00'da boss gelir: "Dev" = Yürüyen modeli × 2,6.**
  - Boss ölürse kazanılır: "ŞAFAK SÖKTÜ".
  - Oyuncu ölürse kaybedilir: "NÖBET BİTTİ".

## 2. Eren'in kararları ve kuralları (değiştirme, uygula)

**En üst öncelik (2026-12-20, Eren'in sözü): "Kısa yollara başvurmak yasak."**
- Nasıl yapılması gerekiyorsa öyle yap; varsayım ve tahmin yok; zaman ve token sınırı yok; niyet ve yapılanlar hakkında hiçbir
  şey gizlenmez.
- **Bağlı her şeyi güncelle (2026-12-20, kalıcı):** her yeni özellik ya da değişiklikte ona bağlı her şey de güncellenir: hile
  paneli ve hile ayarları, istatistik ekranı (yeni değer varsa yeni satır), wiki (PDF ve oyun içi wiki: ikisi de
  `src/wiki/wiki-doc.ts`'in aynı belgesinden; Eren 2026-12-21: "bundan sonraki güncellemeleri de oyunun içindeki o kısma
  güncellemeye devam et"), kart metinleri, HUD, nasıl oynanır, iki dil,
  e2e, README ve bu belge. Kart metnindeki sayılar metne elle yazılmaz, `balance.ts`'ten parametre olarak gelir
  (ör. eklentiler için `attachmentDesc`). Eren'in sözüyle: "Oyuna eklediğim her yeni şeyler eski özellikleri ve kurulumları veya bağlantılı
  şeyleri unutma. Onları da güncelle."
- **Dil (2026-12-20, Eren):** her dosya daha önce hangi dilde yazıldıysa öyle devam eder ("daha öncekiler hangi dilde
  yapıldıysa öyle devam etsin"): belgeler (HANDOVER, README, görev dosyaları) Türkçe; kod açıklamaları ve commit mesajları
  İngilizce; oyunun ve wikinin metinleri iki dilde (`strings/en.ts` + `tr.ts`, `wiki-text.ts` içinde `wikiEn` + `wikiTr`).

**İletişim ve çalışma biçimi**
- Eren Türkçe yazar; **her zaman Türkçe yanıt ver**.
- Bu görev için Eren her şeyi onaylıyor ve **durup soru sorulmasını istemiyor**.
  Açık bir seçimde makul varsayılanı seç, §8'deki "İncelenecek kararlar" listesine yaz, devam et.
- Eren'in kalıcı tercihleri:
  - emin olunmayan bilgi kullanılmaz, tahmin ve varsayım yapılmaz;
  - belirsizlik varsa kısa bir dipnotla belirtilir;
  - güncel ve doğrulanmış bilgi kullanılır (kütüphane API'si için Context7 ya da `node_modules` kaynağı);
  - önce düşün, sonra planla, sonra eldeki tüm araçları kullan;
  - Eren'in sözüyle: "sakın kaytarma veya basit tutma; altyapıyı kısa yoldan gitmeden kur".
- Kilometre taşları:
  - her görev bitince commit + push;
  - bu belgeyi ve `docs/handover/progress.md` kopyasını güncelle.
- **İki dil kuralı (2026-12-17, kalıcı):** oyunun varsayılan dili İngilizce, ek dili Türkçe.
  Bundan sonraki **her** ekleme ve düzenlemede metinler iki dilde birden yazılır
  (yeni zombi, silah, ayar, düğme…). Eren'in sözüyle: "İngilizce bir yeni zombi eklediğimizde
  onun Türkçe karşılığını da yazmanı istiyorum. Bunu unutmamak lazım." 

**Sanat yönü**
- Low poly, yüksek kalite, **"AI slop" değil**.
- Gerçekçi 3B değil; Minecraft gibi kutu yığını da değil.
- Tasarım en önemli şey. Her görsel iş ekran görüntüsüyle elle incelenir (§7 araçları).
- Renk kuralı:
  - zombiler koyu toksik yeşil;
  - **tükürük parlak turkuaz**;
  - **XP açık yeşil**;
  - tehlike ve ödül renkleri asla karışmaz.
- Renkler yalnızca `src/config/palette.ts` içinde tanımlanır.
- Kaçınılacaklar:
  - varsayılan fontlar (Barlow ve Barlow Condensed pakette var);
  - emoji ikonlar;
  - jenerik neon ya da cam efektli arayüz.

**Oynanış**
- Düşmanlar:
  - **Yürüyen:** yaklaşır, kollarını kaldırır, vurur.
  - **Tükürükçü:** farklı ağız ve şekil (çene + parlayan kese); menzile girince parabolik turkuaz asit tükürür.
- Tabanca seviye 1→10; her seviyede hasar ve atış hızı artar.
- Pasifler, her biri 1→10:
  - maksimum can: düz artışlar, ikiye katlama değil;
  - hareket hızı;
  - saldırı hızı;
  - hasar.
- Yüzdeler **toplanır ve temele bir kez uygulanır**: `temel × (1 + Σ%)`. Örnek: 100 → 110 → 125.
- Nişan modu ayarlardan seçilir:
  - **otomatik** — dokunmatikte tek, yüzen joystick;
  - **manuel** — dokunmatikte çift joystick; sağ joystick basılı tutuldukça ateş;
  - **PC** — WASD + fare; manuel modda sol tık ateş.
- Bütün denge sayıları yalnızca `src/config/balance.ts` içinde. Dengeyi Claude kurar; sonra test edilip düzeltilir.
- HUD az olacak:
  - üstte ince XP ve seviye barı ile süre;
  - köşelerde silah ve pasifler;
  - ekran dolmayacak.
- Dokunmatik birinci sınıf: çoklu dokunuş, sayfa kayma ve yakınlaşma engeli.

**Metin ve ses**
- Arayüz İngilizce (varsayılan) ve Türkçe (2026-12-17'den beri; ilk sürüm yalnızca Türkçeydi). Metinler yalnızca `src/config/strings/` içinde (`en.ts` biçimi belirler, `tr.ts` `satisfies Strings`).
- Ad ve hikâye Claude'a bırakıldı. "SON NÖBET", "Kerem" ve "Dev" geçici adlar.
- Ses: kodla sentezlenen efektler, ses düzeyi ayarı ve sessize alma. Müzik yok.

**Teknik kurallar**
- Çalışma anında dış sunucuya bağımlılık yok.
- Vite `base` = `/Game/`.
- `src/sim/**` hiçbir yerden `three` import etmez.

**Gizlilik ve atıf**
- Commit mesajının sonuna, **yeni oturumun sistem hatırlatmasında verilen** atıf satırlarını ekle
  (`Co-Authored-By: …` ve `Claude-Session: …`).
- Commit'e, PR'a, kod yorumuna ya da depodaki herhangi bir dosyaya model adı veya kimliği yazılmaz.
- Eren'in e-postası ve kişisel bilgileri hiçbir dış servise gönderilmez.
- Kullanıcı istemedikçe alt ajan başlatılmaz.

## 3. Yapılanlar

| Görev | Commit | İçerik |
|---|---|---|
| Spec | d243405 | Tasarım belgesi |
| Plan | 1dd2413 | 17 görevlik uygulama planı |
| T1 | df230f9 | Vite + TS + Vitest iskeleti. CI: `ci.yml` main dışındaki dallarda tip denetimi, test ve derleme yapar. `deploy.yml`: main'e push'ta GitHub Pages yayını |
| T2 | 4e2e992 | `config/` (balance, palette, strings.tr), `core/rng.ts` (tohumlu), `core/vec2.ts` |
| T3 | 3e03042 | `sim/stats.ts`, `sim/upgrades.ts` (ağırlıklı 3 kart; 3'ten az kalırsa 1 İlk Yardım kartı), `sim/leveling.ts` |
| T4 | 2978df9 | `sim/city-layout.ts` (parça tabanlı yıkık şehir), `sim/world-map.ts` (çarpışma, görüş hattı, mermi engeli) |
| T5 | fd212df | `sim/flowfield.ts` (zombi yol bulma), `sim/spatial-hash.ts` |
| T6 | 5bcc741 | `sim/run.ts`: tur simülasyonu (60 Hz sabit adım, olay kuyruğu, oyuncu, silah, düşman, tükürük, XP, spawn, boss, zafer ve yenilgi, debug yardımcıları) |
| T7 | 6643e7a | Girdi: klavye ve fare, dokunmatik joystick (`StickTracker`, pointerId ayrımı), ekrandan dünyaya dönüşüm |
| T8 | 0f074dc | Ayarlar: localStorage'da saklanır, doğrulanır |
| T9 | bf3f81f | Render temeli: sabit adımlı döngü, kamera düzeni, gece ışıkları, kalite profilleri, `App` ve `AppSystem` kancaları |
| T10 | d7da66d | Modelleme araç seti (`art/geo.ts`), BVH ile köşe başına AO (`art/ao.ts`), düz gölgeli parlama malzemesi (`art/material.ts`), `lab.html` |
| T11 | 0238662 | Kerem, Yürüyen, Tükürükçü ve Glock 17 modelleri; rig ve iskeletler; prosedürel pozlar (yürüme, koşu, nişan, geri adım, saldırı aşamaları, ölüm düşüşü) |
| Devir | f7257ce | `HANDOVER.md`, `HANDOVER_PROMPT.txt`, `docs/handover/` |
| T12 | 13f7436 | `render/crowd.ts` (parça başına InstancedMesh + örnek başına `aFlash`), `art/material.ts` `flashPatch`, `fx/blob-shadows.ts`, `render/enemy-anim.ts` (durum → poz, saf), `render/game-view.ts` (AppSystem), `app/debug.ts` (`?debug&crowd=N`). Sim düzeltmesi: ölen zombinin vuruş parlaması artık söner |
| T13 | b07cb4e | Şehir: `art/props/*` (kategori modülleri, şablon başına bir kez AO), `art/buildings.ts`, `art/ground.ts` (2 m karo tonları, aşınma, enkaz kabartısı), `city-chunk.ts`, `city-builders.ts` + `city-worker.ts` (Web Worker, eşzamanlı yedek), `city-view.ts` (3×3 akış), `occlusion.ts` (zemin-disk kesimi + yakın kat kesimi + taralı kesit kapağı), lab galerileri (`art/city-catalog.ts`), `?debug&at=x,z` |
| T14 | 5525806 | Efektler: `render/fx-view.ts` (FxView, AppSystem: olay → efekt, sim saatinde), `fx/particles.ts` (halka tamponlu InstancedMesh parçacık), `fx/tracers.ts`, `fx/muzzle.ts` (+nokta ışık), `fx/orbs.ts` (XP kristali + zemin parıltısı), `fx/spit.ts` (ark, iz, gölge), `fx/decals.ts` (örnek başına solan leke), `fx/streetlights.ts` (sabit ışık havuzu + zemin havuzları), `fx/damage.ts` + `ui/damage-overlay.ts` (kırmızı kenar), `fx/fx-config.ts` (FX), `fx/shared.ts` |
| T15 | 0c2df5e | Ses: `audio/sfx.ts` (17 sentez tarifi, MIX, MAX_VOICES, gürültü bankası), `audio/audio-engine.ts` (dokunuşla açılan AudioContext, ana ses + sessiz, ses başına ve toplam ses sınırı, kompresör, `setSample` ile gerçek kayıt kancası), `audio/sound-director.ts` (SoundDirector: olay → ses, yön/uzaklık, inleme bekleme süresi, yükselen XP perdesi, kare sınırı; SoundSystem: çevredeki kalabalığın ara sıra inlemesi), `audio/connect.ts` (dokunuş, ayarlar, sekme gizlenince durdurma) |
| T16 | d5260f5 | Arayüz: `ui/ui-system.ts` (UiSystem, AppSystem: ekran → görünüm, Esc, ayak izdüşümü), `ui/hud.ts` (XP çubuğu, seviye, saat, öldürülen, geliştirme yuvaları, duraklat, boss çubuğu, uyarı bandı, ayak altı can çubuğu), `ui/levelup.ts` (kartlar, 1/2/3, 10 basamaklı seviye merdiveni), `ui/menus.ts` (ana, nasıl oynanır, duraklat, ayarlar, sonuç), `ui/joystick-view.ts`, `ui/icons.ts` (8 SVG), `ui/dom.ts` (applyTheme: palet → CSS değişkeni), `ui/fonts.ts`, `ui/styles.css`, `render/thumbnail.ts` (kart için tabanca resmi) |
| T17 | 760caf1 | `app/debug.ts` (`?debug` tuşları G/B/T/K/I, yalnız oyun ekranında), `ui/fps-view.ts` (kare hızı; ayarla ya da `?debug` ile), `FrameContext.frameSec`, `render/quality.ts` `FpsMeter` + `QualityGovernor` (otomatik kalite), `e2e/run.mjs` (Playwright, 17 denetim), `tests/sim/kiting-bot.ts` + `tests/sim/balance.test.ts` (denge testi), `README.md` |

Task 17 sonunda 353 test geçiyordu (Task 16: 341); yayın sonrası düzeltme ve ana ekran bilgileriyle 365, çevrimdışı oynamayla 378, dil desteğiyle 400; `npm run e2e` 32/32 geçiyor; tip denetimi ve derleme temiz (worker paketi `dist/assets/city-worker-*.js`, Barlow woff2 dosyaları `dist/assets/`).
Arayüz ekran görüntüleriyle denetlendi: masaüstü 1440×900, Pixel 7 dikey ve yatay, iPad Pro 11 (güvenli alanlar CSS değişkeniyle taklit edildi).
300 zombi (yüksek kalite, gölge geçişi dahil): 76 çizim çağrısı; düşük kalitede 39 (şehir öncesi ölçüm). Şehir 3×3 parça × 4 ağ = 36 çizim çağrısı ekler.

Şu an `npm run dev` ana menüyle açılır (canlı şehir arkada); BAŞLA ile oyun, seviye atlayınca kartlar, Esc ile duraklatma, ayarlar ve sonuç ekranı çalışır. `?autostart` menüyü atlar. İlk tıklama/dokunuştan sonra ses gelir. İlk parçalar worker'da ~2–3 sn'de gelir (bu sırada alt ortada yükleme işareti).
`?debug` ile sol altta kare hızı ve G/B/T/K/I/C/P tuşları açılır (C: çarpışma şekillerini çizer, P: yakına ikmal sandığı düşürür). Grafik ayarı Otomatik iken kare hızı 3 sn 50'nin altında kalırsa çözünürlük, sonra kalite düşer. Planın 17 görevi bitti.

## 4. Şu anki iş

### beta 1.2 (2026-12-21): `docs/handover/tasks-2026-12-21b.md`

- B5: oyun içi wiki. Wiki belgesi `src/wiki/` altına taşındı (`wiki-data.ts`, `wiki-text.ts`, `wiki-doc.ts`); PDF
  (`scripts/wiki/build_wiki.py`) ve oyun içi wiki (`src/ui/wiki-view.ts`, `Menus.showWikiWarning` / `showWiki`) aynı
  belgeyi çizer. Ana menüde ve duraklatmada WIKI; önce spoiler uyarısı. Belge ayrı parça olarak yüklenir ve çevrimdışı
  önbellekte durur. **Kural (Eren): her güncellemede oyun içi wiki de güncellenir; belge tek olduğu için `wiki-doc.ts`'i
  güncellemek ikisini birden günceller.**
- B6: silah ağırlığı hareket hızını düşürür (`WeaponDef.carryMovePct`: tabanca 0 … minigun −%18; hareket hızı toplamına
  girer, `computeStats`'ta). İstatistik satırı ayrıntısı "Ağırlık <silah>", değiştirme sorusunda hareket hızı satırı.
- B-S: silah sistemi yeni türlere açıldı: `WeaponDef.projectile` (`round` / `rocket` / `flame`), `pierce` (sniper'ın kendi
  delmesi, `pierceOf` `src/sim/stats.ts`), `blast`, `flame`, `fuelPerShot` (litre), `flightHeight`. Patlama, alev, yanma ve
  napalm ateşi `src/sim/fire-sim.ts`'te (`blastAt`, `scorch`, `updateBurns`, ateş alanları); hiçbiri Kerem'e zarar vermez.
- B1 Sniper (epik), B2 Minigun (efsanevi), B3 Roketatar (efsanevi) + Napalm Roketi, B4 Alev makinesi (epik); Patlayan Mermi
  (sniper eklentisi). Modeller `src/render/art/models/{sniper,minigun,rocket,flamethrower}.ts`, duruşlar `poses.ts`
  `STANCES`, alev makinesinin hortumu `hose-view.ts` (yolu `HOSE_ROUTE`/`WAND_HOSE`, gövdeye girmediği test edilir),
  roket uçuşu ve dumanı `fx/rockets.ts`, sesler `sfx.ts`. Testler: `tests/render/new-guns.test.ts`,
  `tests/sim/gun-order.test.ts` (Eren'in sıralamaları her seviye 1–10'da), fx, ses ve wiki testleri.
- Kerem'in görünümleri (elde/sırtta silah, çift tabanca, tambur) `src/render/survivor-rigs.ts` `SurvivorRigs` ile gerektiğinde
  kurulur: açılışta yalnız tabanca, seviye atlama ekranında kartların getireceği görünümler (`GameView.onScreen`), taşınan
  değişince iki silahın iki yönü. Hepsini açılışta kurmak dört yeni silahla ~4 sn sürüyordu ve yayın işindeki testleri
  5 sn sınırının dışına itti (2026-12-21). Yeni silah ya da eklenti eklerken görünümünü buradan geçir.
- B7: sıralamalar (atış hızı, menzil, şarjör, dönüş hızı, tek mermi hasarı) `balance.ts`'te yorumlu; yeni silah eklerken
  `gun-order.test.ts`'e de koy.
- B8: hileler (Silahlar listesinde 7 silah, Eklentiler listesinde 6 eklenti), istatistik ekranı (patlama, alev, yanma,
  depo, kendi delmesi), HUD (litre), hasar sayıları (alev ve yanma birleşir), wiki (silahlar, sniper delme tablosu, ağır
  silah başına kart senaryosu), sürüm "beta 1.2". E2E'de yeni `arsenal` akışı (`e2e/run.mjs`; Chromium'da desktop-phone
  parçasında, WebKit'te `webkit-arsenal` parçasında).
- Kararlar B-1 … B-16 görev dosyasında (Eren'e son raporda listelenir).
- **Durum:** bitti; npm test 1276/1276, tsc ve derleme temiz, E2E 154/154 (Chromium + WebKit, 8 parça). main'e alındı.
- E2E'de öğrenilenler: bir silahın atış sayısını, yürüyenleri koyan aynı `page.evaluate` içinde oku; sonraki bir
  çağrıda okunursa sniper'ın bir sonraki karede attığı ilk mermi sayılmaz (bir kez bu yüzden kırmızı çıktı). Her yeni silah
  için ayrıca "yürüyen sırası tamamen inene kadar ateşe devam eder" denetimi var (ilk atıştan sonra duran bir silahı yakalar).
  Bu denetimlerin pencereleri saatle değil oyun zamanıyla sayılır (`run.time`; saat sınırı yalnızca hiç ilerlemeyen bir
  oyunu durdurur): yoğun bir CI makinesinde 6 sn'lik saat penceresine iki karelik oyun sığdı ve minigun bir kez ateş etti.
  Ayrıca "savaş sırasında hiçbir Kerem görünümü kurulmaz" denetimi (`?debug` altında `window.__gameView`).

### beta 1.1 (2026-12-21): `docs/handover/tasks-2026-12-21.md`

- A1: Delme pompalıda da işler (`SHOTGUN.highCaliber = true`, her saçma ayrı deler); pompalıya epik eklenti Hızlı Doldurucu
  (`SPEEDLOADER`, fişek başına dolum −%50; `speedloaderCut` `src/sim/stats.ts`).
- A2: kaçınma (`PLAYER.dodge` %5, kart çok nadir +%4/seviye). Zar `strikePlayer`'da (`src/sim/player-sim.ts`, ayrı akış
  `run.dodgeRng`); Tank yumruğu ve patlama kaçınılmaz (`DODGE.unavoidable`); kaçınınca korunma süresi başlamaz, kaçınılan
  tükürük uçmaya devam eder; `playerDodged` olayı ("KAÇINDI" yazısı Ek bilgi açıkken, ses, efekt).
- A3: kritik vuruş (`PLAYER.critChance` %5, kart nadir +%5/seviye, `CRIT.multiplier` 2). Zar her mermi/saçma isabetinde
  (`rollCrit`, `run.critRng`), sandığa da; `bulletHit`/`crateHit` olaylarında `crit` (büyük turuncu sayı, ses, parıltı).
- A4: Menzil kartı (nadir, +%3/seviye; silahın kendi menzil bonusuyla aynı toplamda). · A5: Diriliş (efsanevi, silaha bağlı
  değil, `REVIVE` 50 can / 3 sn koruma, `player.reviveShield`, `reviveUsed`; kullanılınca kart bir daha gelmez:
  `availableAttachments(..., spent)`); yeşil ışık, "DİRİLDİN" yazısı.
- A6: istatistik ekranı satır satır (`Menus.statLines`): yeşil/kırmızı (`statTrend`, dolum süresinde kısa olan iyi), satıra
  dokununca ayrıntı (`aria-expanded`). A7: silah seçimi ekranı baştan kurmaz, yalnızca değerleri yeniler (kaydırma ve liste
  yerinde kalır; iOS seçicisi kaymaz).
- A8: hileler (menzil, kritik, kaçınma; yeni "Eklentiler" listesi `showCheatAttachments`), wiki ("Kaçınma ve kritik vuruş"
  bölümü, pompalı alındıktan sonraki kart olasılıkları, pompalının delme sütunu, hile tablosu), sürüm "beta 1.1".
- Kararlar A-1 … A-11 görev dosyasında (Eren'e son raporda listelenir).
- **Durum:** bitti ve yayında (main `4064033`, Pages yayını başarılı). npm test 1191/1191, tsc ve derleme temiz, E2E 110/110
  (Chromium + WebKit).
- **E2E artık parçalı (2026-12-21, Eren: "testler bu kadar uzun sürmemeli"):** akışlar `e2e/shards.mjs`'teki 8 parçaya
  bölünüp her biri ayrı bir CI işinde yan yana koşar; ölçüm: sırayla 16 dk akış + 1 dk kurulum, parçalı 5 dk 16 sn (en uzun
  parça ~4,7 dk). Yeni bir akış ya da cihaz eklerken onu `shards.mjs`'te bir parçaya koy (`ALL_FLOWS` ve `SHARDS`);
  koymazsan `checkShards` koşuyu durdurur. Her akışın süresi günlükte `(akış: N s)` olarak yazar; parçaları bu sürelere
  göre dengele. Sonuç: her parçanın günlüğünde "N/N checks passed"; toplam 110.
- E2E'de öğrenilenler: CI makinesi oyunu yazılımla çizdiği için uzun bir kare zamanlayıcıyı geciktirebilir; zamana bağlı
  denetimler sabit bir pencerede sayım yerine olayların zamanını sayfada ölçüp oyunun kendi takvimiyle karşılaştırır
  (basılı tutma denetimi). Kaydırılmış ekranda daha kısa listeye geçince tarayıcı kaydırmayı yeni sona çeker; A7 denetimi
  bunu bekler, ama en üste dönmeyi asla kabul etmez.

### beta 1.0 (2026-12-20): `docs/handover/tasks-2026-12-20.md`

- Z0: silahlar genelleşti: `WEAPON_IDS` (`pistol`, `rifle`, `shotgun`), her silahın `slot` (hafif/ağır), `reload`
  (şarjör/fişek), `pellets`, `spreadDeg`, `knockback`, `turnFactor` alanları; HUD düğmeleri, kartlar, görünüm
  (`src/render/art/models/guns.ts` `GUN_MODELS`, `isLongGun`, `rig/gun-hold.ts`, `poses.ts` `STANCES`), sesler ve hile
  galerisi silah listesinden çizilir. **Yeni silah eklerken: `WEAPONS`/`WEAPON_IDS`'e ekle, `GUN_MODELS`'e modelini, uzun
  silahsa `STANCES`'e duruşunu (sol elin yetiştiğini test ederek) koy; yüksek kalibreli mi diye Eren'e sor.**
- Z1: Combat Shotgun (çok nadir, ağır): 8 fişek, 9 saçma × 6 hasar, 14° koni, 1 atış/sn, 6,5 m, fişek başına 0,5 sn dolum
  (otomatikte dolana kadar, elle nişanda tetik keser). Sim: `src/sim/weapon-sim.ts` (`fireGun`, `tickGunReload`,
  `shellLoaded` olayı). Seviyeleri hasar (dik), saçma (9 → 14) ve çok az menzil (+%9). Model `models/shotgun.ts`; duruşu
  sayısal taramayla (gövde dönüşü 0,96): `tests/render/shotgun.test.ts`.
- Z2: nişan dönüş hızı (`AIM_TURN`, temel 12 rad/sn; tabanca ×1, pompalı ×0,75, tüfek ×0,6), istatistik satırı "Dönüş
  hızı", hile adımı. · Z7: mesafeyle hasar kaybı (`DAMAGE_FALLOFF`, menzil sonunda %15; `weapon-sim.ts` `damageAt`).
- Z3: iki yuva: bir hafif, bir ağır silah. Dolu yuvaya yeni silah kartı yarı ağırlıkla gelir (`INVENTORY`), seçilince
  kıyaslı soru (`src/ui/swap-confirm.ts`; kartlarda `LevelUpView`, Hileler'de `Menus.showCheatSwap`). Atılan silahın kendi
  seviyesi silinir, eklentisi ve Delme saklanır (`attachmentActive`). Tuşlar 1 hafif, 2 ağır, Q diğeri.
- Z4: Askerî Tambur (efsanevi tüfek eklentisi, `MILITARY_DRUM` 100 mermi), `buildM4A1(detail, { drum })`.
- Z5/Z6: istatistik ekranı (saçma, fişek doldurma, dönüş hızı, bekleyen eklenti), HUD (fişek fişek dolum), hile paneli
  (dönüş hızı, Silahlar galerisinde değiştirme sorusu), wiki (silahlar bölümü, Silah taşıma, Dönüş hızı, Mesafeyle hasar),
  sürüm "beta 1.0". Aynı karede bir zombiye isabet eden saçmalar tek hasar sayısı olur. `UiSystem`/`LevelUpView` artık
  `dispose()` ile klavye dinleyicilerini kaldırır (testler her örneği atar).
- Bot ölçümü (Normal): ortalama ölüm 345 → 348 sn, ortanca 384 → 340; denge ayarı gerekmedi.
- Kararlar Z-1 … Z-19 görev dosyasında (Eren'e son raporda listelenecek; beğenmediğini sonra değiştirecek).
- **Durum:** bitti ve yayında (main `ec4d235`, Pages yayını başarılı). npm test 1138/1138, tsc ve derleme temiz, E2E 105/105
  (Chromium + WebKit; yeni `guns` denetimi: tambur, değiştirme sorusu, oyunda pompalı; ekran denetimine değiştirme soruları).
- E2E'de öğrenilenler: gece ölçümü Kerem'i önce 22 m içinde lamba ve yangın olmayan en yakın yere taşır (lambalar gece kendi
  ışığını verir; WebKit koşusunda arkadaki noktaların yarısı lamba ışığına denk gelmişti). Birim testlerde her `UiSystem` ve
  `LevelUpView` test sonunda `dispose()` edilir; yoksa önceki testin pencere dinleyicisi tuşu önce yakalar.

### 0.9v (2026-12-19): `docs/handover/tasks-2026-12-19b.md`

- Y1: sahip olunan her silahın geliştirme kartı, elde olmasa da çekilişe girer (U8-1 kaldırıldı); kılıftaki silahın kartında
  "Belde/Sırtta" etiketi. Kurallar aynı (Delme yine yüksek kalibreli silah alınmadan gelmez). · Y2: üç pasif: Toplama Menzili
  (sıradan, +%12), XP Kazancı (sıra dışı, +%6), Yenilenme (nadir, 0,1 … 2,0 can/sn, darbeden sonra 3 sn durur) (`PASSIVES`,
  `src/sim/player-sim.ts` `regenerate`, `src/sim/pickup-sim.ts` `orbXp`).
- Y3: hile +/− düğmeleri basılı tutulunca tekrarlar (`src/ui/hold-repeat.ts`, `HOLD_REPEAT`). · Y4: hile paneli açılır gruplar:
  Karakter, Oyun (oyun hızı 1–3×, sandık sıklığı), Zombiler (zombi başına can/hasar/hız/saldırı hızı; Koşucu Gizlilik, Patlayan Tek
  atış, Tank Yumruk alanı, Tükürgen Tükürük hızı). Sim: `src/sim/cheats.ts`, `Run.cheatEnemyStep` vb.; oyun hızı
  `FixedStepLoop.advance(dt, speed)`; gizlilik görünümü `ghostPatch` (`src/render/art/material.ts`).
- Y5: Tank eğriyle büyür (taban 400/12), Dev 2600/34; hiçbir zorlukta Tank Dev'i geçmez (test). · Y6: BAŞLA → Haritalar ekranı
  (Demirkent, `src/ui/map-preview.ts` kuşbakışı resim), ZORLUK → zaman ve dört zorluk (`DIFFICULTY_MODES`, `Run.mode`,
  ayarlarda `map/difficulty/timeOfDay`).
- Y7: Gece: küre XP'si +%30, Kerem yalnızca önündeki koniyi görür (100°, 16 m, her yönde 2,5 m). Sim: `src/sim/night.ts`
  (`canSee`/`inSight`, tarama, darbeye dönüş; otomatik nişan yalnızca görüleni hedefler). Görüntü: bütün aydınlatılan yüzeylere
  ortak gölgelendirici yaması `src/render/art/vision.ts` (`visionPatch`, düz malzemelerde varsayılan; düz olmayanlara
  `withVision`), tekdüzeleri `src/render/night-view.ts` yazar; görülmeyen zombiler çizilmez; gökyüzü `SceneSetup.setNight`.
  Kart resimleri `vision: false` ile çizilir. Gölgelendirici yardımcıları `src/render/art/shader-patch.ts`'e taşındı.
- Y8: sürüm 0.9v; bot ölçümü (Kolay 413, Normal 345, Zor 258, Kâbus 198 sn ortalama ölüm; gece 346); wiki "Zorluklar ve gece"
  bölümüyle; E2E'ye harita, gece (Chromium + WebKit), basılı tutma ve hile grupları denetimleri.
- Kararlar Y-1 … Y-35 görev dosyasında (Eren'e son raporda listelendi; beğenmediğini sonra değiştirecek).
- **Durum:** bitti ve yayında (main `6c0bfee`, Pages yayını başarılı). npm test 1069/1069, tsc ve derleme temiz, E2E 93/93
  (Chromium + WebKit; gece denetimi ekran görüntüsünden ölçer: önde ~70, arkada ~12–17 parlaklık).
- E2E'de öğrenilenler: `window.__app` yalnızca `?debug` ile var; sayfada bir rAF içinde atılan hata `page.evaluate`'i sonsuza
  kadar bekletir (artık zaman sınırı var); gece ölçümünde arkadaki tek nokta bir sokak lambasının ışık havuzuna denk gelebilir
  (lambalar karanlıkta da parlar), bu yüzden birkaç noktanın ortancası alınır.

### 0.8v (2026-12-19 gecesi): `docs/handover/tasks-2026-12-19.md`

- X1: sürüm etiketi "0.8v" sol altta, her ekranda (`GAME_VERSION`). · X2: oyun başına 3 kart yenileme (`REROLL`), kartların
  altında dairesel oklu düğme, klavyede R. · X3: Delme, epik pasif (10 seviye, seviye başına +1 zombi), yalnızca yüksek
  kalibreli silahlarda (`WeaponDef.highCaliber`: tabanca hayır, tüfek evet); kart böyle bir silah alınmadan gelmez; Tank ve Dev
  mermiyi durdurur (`stopsRounds`). **Yeni silah eklerken yüksek kalibreli mi diye Eren'e sor (Eren'in isteği).**
- X4 Koşucu (dört ayak, 8,5 m/sn, kaçılamaz), X5 Tank (900 can, 24 hasar, yere yumruk alan saldırısı, çatlak, uyarı halkası,
  en fazla 2), X6 Patlayan (yanına girince ya da ölünce patlar, zombilere zarar vermez, tek patlama canın %80'inden fazlasını
  almaz). Modeller `src/render/art/models/{runner,tank,exploder}.ts`, pozlar `rig/poses.ts`, efektler `fx-view.ts`, sesler
  `sfx.ts`. Zorluk eğrisinde 3., 4. ve 5. dakikadan itibaren katılırlar (`DIFFICULTY` payları).
- X7 Çift tabanca: ilk eklenti (`ATTACHMENTS`, `Player.attachments`, `Player.offhand`): efsanevi, tabanca eldeyken 5.
  seviyeden sonra, bir kez. Sol elde ikinci Glock, ayrı şarjör, dolum ve hedef; iki mermi sayacı; sol uylukta ikinci kılıf.
  Ortak yardımcı `src/sim/attachments.ts` `dualPistolsInHands`.
- X8: bot ölçümü (ortalama ölüm 380 → 360 sn, başı aynı; ayar gerekmedi), wiki yeni içerikle, e2e'ye dört yeni denetim.
- Kararlar X-1 … X-15 görev dosyasında (Eren'e son raporda listelendi; beğenmediğini sonra değiştirecek).

### W1–W5 (2026-12-18 gecesi): `docs/handover/tasks-2026-12-18c.md`

- W1: her silah kendi seviyesiyle ilerler, yeni silah 1. seviyeden başlar (`NEW_GUN_LEVEL`; U3-1'in yerini aldı); tüfek kartı
  kısa (hasar, atış hızı, şarjör; kıyas yok, Eren'in isteğiyle), Abdullah satırı en altta; istatistik ekranında "Silah seç" listesi.
  · W2: hilelerde M4A1 anahtarı yerine tek "Silahlar" satırı → bütün silahların listesi, sahip olunan soluk ve "Sahipsin".
  · W3: şehir 9 × 9 parça (360 m), görünmez duvarlar (`src/sim/world-bounds.ts`). · W4: dakika dakika zorluk eğrisi
  (`DIFFICULTY`, `src/sim/difficulty.ts`), 10:00'da Dev. · W5: oyun wikisi, iki dilde PDF, koddan üretilir (`scripts/wiki/`),
  Pages'te `/wiki/` altında yayında; CI ve yayın işi her seferinde kurar.
- Kararlar W3-1, W4-1, W5-1, W5-2 görev dosyasında (incelenecek).

### V1–V3 (2026-12-18 akşamı): `docs/handover/tasks-2026-12-18b.md`

- V1: bütün menüler her cihazda okunur ve kaydırılır (dikey telefonda ayarların dil satırı ekranın üstünde kalıyordu: panel
  `align-items: flex-end` ile hizalıydı, taşma yukarı gidiyordu; artık yalnızca otomatik kenar boşluklarıyla yerleşir).
  Tabletin dik tutuşunda üç kart artık sığıyor. · V2: istatistiklerde yalnızca alınmış geliştirmeler (seviye 0 satırı yok).
  · V3: Ayarlar'ın son satırı Hileler: Evet/Hayır; Evet'te duraklatmada HİLELER paneli (seviye ±, hasar/atış/hareket ±,
  maksimum can ±, canı doldur, ölümsüzlük, sınırsız mermi, M4A1). Kararlar V3-1…V3-5 görev dosyasında; Eren hepsini
  onayladı (2026-12-18).
- **Durum:** bitti ve yayında (main `e3ccc9c`, Pages yeşil). npm test 810/810, tsc ve derleme temiz, E2E 75/75.
- **Tarayıcı yok:** bu kapsayıcıda Playwright tarayıcıları kurulu değil ve indirme bilerek kapalı. e2e GitHub Actions'ta
  `E2E` işiyle (`.github/workflows/e2e.yml`, `claude/**` dalları) Chromium + WebKit ile çalışır; günlüğü
  `gh api repos/ek-1021/game/actions/jobs/<id>/logs` ile okunur. Eser (ekran görüntüleri) bu kapsayıcıdan indirilemiyor
  (blob sunucusu ağ ayarlarında kapalı); görüntüler GitHub'da eser olarak duruyor.

### U1–U8 (2026-12-18): `docs/handover/tasks-2026-12-18.md`

- **Görev listesinin tamamı:** `docs/handover/tasks-2026-12-18.md`.
  Her görevin durumu, Eren'in sözleri, tasarım, kabul ölçütleri, test planı ve kararlar orada. **İşe oradan devam et.**
- İstekler: U1 istatistik ekranı kaydırılamıyor (hata) · U5 şarjör ve otomatik değiştirme · U3 M4A1 Carbine tüfeği ve silah değiştirme ·
  U2 askerî ikmal sandıkları ve yön/mesafe göstergesi · U7 kart nadirlikleri (sıradan … efsanevi) · U6 tüfek kartında
  Abdullah açıklaması · U8 silah envanteri (tabanca belde, tüfek sırtta, köşede geçiş düğmeleri, silah başına şarjör).
- Sıra: U1 → U5 → U3 → U2 → U7 → U6 → U8. **Durum:** hepsi bitti ve dalda. U8: tüfek alınınca tabanca bacak kılıfına,
  tabanca eldeyken tüfek sırta geçer; sağ alttaki iki düğme ya da Q/1/2 tuşları silah değiştirir; her silah kendi mermisini
  saklar, yarıda kalan şarjör değiştirme baştan başlar; kartlarda yalnızca eldeki silahın geliştirmesi çıkar (U8-1).
  Bitiş denetimi (2026-12-18): npm test 764/764, tsc temiz, e2e 41/41, dalda CI yeşil; ekran görüntüleri masaüstü ve
  Pixel 7, iki dil, konsol hatası 0; README güncel. main `974a70e`'ye push edildi, ama yayın işi derlemede durdu: U8c'nin
  bir model testi CI makinesinde 5 sn sınırını aştı (aynı iskeleti dört kez pişiriyordu; dal CI'ında geçmişti). Test
  önbellekteki iskeletleri kullanacak şekilde düzeltildi (3 ms). **Yayında:** main `cd32f90`, yayın işi yeşil, canlı sitede
  e2e 41/41 (yerel betiğin `BASE`'i canlı adrese çevrilmiş kopyası; sunucu başlatmaz).
- Önceki iş (T0–T7, `docs/handover/tasks-2026-12-17.md`): hepsi bitti ve yayında (2026-12-18, main `f730051`; canlı sitede e2e 34/34).
- Oyun yayında: https://ek-1021.github.io/Game/ · main'e her push siteyi yeniden yayınlar; main'e push en sonda (onay istemi çıkar).

## 5. Sıradaki adımlar

1. **Eren:** oyunu telefonda ve tablette denemek; §8'deki açık sorulara yanıt (kamera uzaklığı, adlar, ilk dakikaların zorluğu, sesler, arayüz).
2. **Eren:** Verity eklentisi kurulu ama projede ayarlı değil: `/verity:init`.
3. **İstenirse:** §8 "Ertelenen küçükler" (her biri TDD ile).

## 6. Dosya ve modül haritası

```
index.html, lab.html          oyun ve model laboratuvarı girişleri
src/main.ts                   App kurulumu (?seed, ?autostart, ?debug)
src/config/
  balance.ts                  TÜM denge sayıları
                              (PLAYER, PISTOL, WALKER, SPITTER, BOSS, SPAWN, SIM, CAMERA, …)
  palette.ts                  TÜM renkler (PAL)
  strings/                    TÜM metinler: en.ts (varsayılan, biçim), tr.ts, types.ts (Strings), index.ts (Lang, LANGS, stringsFor, formatTime)
src/core/
  rng.ts                      tohumlu RNG
  vec2.ts
src/sim/                      saf TS, three yok, 60 Hz
  run.ts                      Run: player, enemies, bullets, spits, orbs, time, tally (RunTally: verilen/alınan hasar,
                              toplanan XP, atış, isabet), step(), choose(),
                              spawnEnemy(kind, x, z, {emerge}), damageEnemy, killEnemy, dropOrb,
                              setView, drainEvents, debugGrantXp/SkipTo/SpawnBoss/KillAll
  entities.ts                 Player, Enemy (state chase|windup|recover|dying, stateTime, facing,
                              flash, animPhase, deathTime, emerge, scale, deathDirX/Z), Bullet, Spit, Orb
  events.ts                   RunEvent: shot, bulletHit, enemyDied, playerHurt, walkerWindup,
                              enemySwing, spitCharge, spitFired, spitLanded, bossSpawned, bossWindup,
                              bossStep, xpCollected, levelUp, surge, victory, defeat
  player-sim.ts, weapon-sim.ts, enemy-sim.ts, pickup-sim.ts (küreler: sekme, kayma, akış alanıyla dolaşma), spawner.ts, targeting.ts
  stats.ts, upgrades.ts, leveling.ts
  cheats.ts                   V3 hileleri: CheatState, stepCheat (adım, sınır), cheatBonus (computeStats'a), cheatLimit; Run.cheat*
                              yöntemleri uygular (cheatStep, cheatLevel, setGodMode, setInfiniteAmmo, cheatGun (W2), cheatHeal, resetCheats)
  difficulty.ts               W4: difficultyAt(dakika) — DIFFICULTY satırları arasında yumuşak geçiş (spawner ve spawnEnemy kullanır)
  world-bounds.ts             W3: WORLD_MIN/MAX, chunkInWorld, inWorld, sealChunk (dışarıdaki parçalar geçilmez)
  night.ts                    Y7: canSee/inSight (gece koni + yakın çevre; görüntü de aynısını kullanır), updateNightLook
                              (otomatik nişanda tarama ve darbeye dönüş), onHurtAtNight
  stat-breakdown.ts           statBreakdown(levels): değer başına temel, kaynak başına artış, toplam, şu an (computeStats'tan);
                              upgradeSummary(levels): geliştirme başına seviye ve katkı — istatistik ekranı bunları çizer
  city-layout.ts, world-map.ts, flowfield.ts, spatial-hash.ts, input.ts
  prop-shapes.ts              her nesne türünün çarpışma şekli + tepe yüksekliği (çizimle ortak şablon rastgeleliği)
  colliders.ts                Collider (kutu/daire + top), pushOut, distanceTo, segmentSpan, Flight, blockAlong
  spit-arc.ts                 tükürük parabolü (spitHeight, spitFlight); renderer da bunu kullanır
src/input/
  input-manager.ts, keyboard-mouse.ts, touch-controls.ts, stick-tracker.ts, screen-to-world.ts
src/settings/settings.ts
src/app/
  app.ts                      App + AppSystem {onRunStart, onEvents, frame, onScreen, onQuality, onResize};
                              FrameContext {run, alpha, dt, frameSec, time, screen, camera, setup, renderer, quality};
                              otomatik kalitede QualityGovernor'u her karede besler
  debug.ts                    ?debug: crowd, at, debugKey/bindDebugKeys (G/B/T/K/I/C/P), placeDebugCrate
  cheat-gate.ts               gateCheats: Hileler ayarı kapanınca koşudaki hileleri sıfırlar
  loop.ts                     sabit adım; sekme dönüşünde dt sınırı
src/render/
  renderer.ts, scene-setup.ts (scene, hemi, moon, fog, baseGround), camera-rig.ts, camera-math.ts
  quality.ts                  QualityProfile {level, pixelRatioCap, shadows, shadowMapSize,
                              maxPointLights, particleScale, aoSamples}; initialQuality;
                              AUTO_QUALITY, FpsMeter, QualityGovernor (önce çözünürlük, sonra düzey)
  art/
    geo.ts                    low poly ilkel şekiller (chamferBox, hull, limb, ellipsoid, …)
    ao.ts                     BVH köşe AO
    material.ts               createFlatMaterial (glow, isteğe bağlı yamalar, varsayılan olarak gece yaması), flashPatch, ghostPatch
    shader-patch.ts           ShaderPatch, insertAfter/insertBefore (gölgelendirici yamalarının ortak yardımcıları)
    vision.ts                 Y7: VISION (sahneye ortak gece tekdüzeleri), visionPatch, withVision, NIGHT_VIEW
    catalog.ts                lab model listesi
    city-catalog.ts           lab galerileri: props (kategori), buildings (stil × yıkım), chunk (blok türü)
    tri-builder.ts            köşe renkli ham üçgenler (zemin, çıkartmalar)
    props/                    vehicles, street, nature, junk, decals, shared, index (buildProp, PROP_LAYER)
    buildings.ts              buildBuilding(spec) → {solid, glass}
    ground.ts                 buildGround(layout), groundHeightAt, SIDEWALK_Y, WEAR
    models/                   common.ts (bakeRig, part, at, box), survivor.ts (~3400 üçgen),
                              walker.ts (1046), spitter.ts (1114), glock.ts
  city-chunk.ts               PropTemplates (AO önbelleği), buildChunkGeometry → {ground, props, buildings, glass}
  city-builders.ts            ChunkBuilder: SyncChunkBuilder, WorkerChunkBuilder (çökmede eşzamanlı yedek), pack/unpack
  city-worker.ts              modül worker
  city-view.ts                CityView (AppSystem): 3×3 akış, en çok 2 istek, karede 1 parça
  occlusion.ts                occlusionPatch, occlusionAt (CPU aynası), capPatch, capPlanePoint, updateOcclusion
  debug-colliders.ts          ?debug + C: çarpışma şekillerinin çizgisi (ColliderOverlay, colliderOutline, collidersNear)
  game-view.ts, crowd.ts, enemy-anim.ts
  night-view.ts               Y7: NightView (tekdüzeleri yazar, hangi zombinin çizileceğini söyler), dawnOf, nightStrength
  fx-view.ts                  FxView (AppSystem): olay → efekt; litSpotsOf(layout) (yanan lamba/ateş noktaları)
  fx/
    fx-config.ts              FX: tüm efekt boyut/süre/ışık değerleri (gunHeight 1,34 ölçüldü)
    particles.ts              ParticleSystem(max, 'additive'|'normal'): emit, update, clear; scale = kalite
    tracers.ts, muzzle.ts     mermi izi; namlu alevi + muzzleLight (sahneden hiç çıkmaz)
    orbs.ts, spit.ts          XP kristali + zemin parıltısı; tükürük topu, ark (spitHeight), iz, gölge
    decals.ts                 Decals(max, 'normal'|'additive'): kan lekesi, asit birikintisi (DECAL_ALPHA)
    streetlights.ts           StreetLights: maxPointLights kadar sabit ışık + her lamba için zemin havuzu
    damage.ts                 DamageVignette (saf); DOM tarafı src/ui/damage-overlay.ts
    blob-shadows.ts, shared.ts  temas gölgesi; radialTexture
  rig/
    rig.ts                    Pose = Float32Array: parça başına [rx, ry, rz, ölçek] + sonda kök ofseti [x, y, z];
                              composeRig, createPose, setPart, defineRig
    skeletons.ts              SURVIVOR_PARTS (13), WALKER_PARTS (11), SPITTER_PARTS (13 = +jaw +sac)
    poses.ts                  poseSurvivor, poseWalker, poseSpitter, applyFall, solveTwoBone
    rig-view.ts               RigView: parça başına bir Mesh (Kerem ve lab için)
src/audio/
  sfx.ts                      SFX_NAMES (17), RECIPES (sentez), MIX (ses düzeyi), MAX_VOICES, makeNoise
  audio-engine.ts             AudioEngine: unlock (dokunuşta), setVolume/setMuted, play, setSample, suspend/resume
  sound-director.ts           SOUND sabitleri; SoundDirector (olay → ses); SoundSystem (AppSystem, çevre inlemesi)
  connect.ts                  connectAudio(engine, settings, window, document)
src/ui/
  ui-system.ts                UiSystem (AppSystem): ekran → HUD/kart/menü; Esc; dünya → sayfa izdüşümü (can çubuğu, hasar sayıları); extraInfo ayarı; data-screen
  damage-numbers.ts           DamageNumbers: vuruş üstünde yükselip sönen hasar sayısı; 40'lık DOM havuzu; koşu zamanıyla
  hud.ts                      Hud.update(run, project): yalnız değişeni yazar; can çubuğunda 80/100; showHealth(on); warn(text, time) 3 sn oyun zamanı
  levelup.ts                  LevelUpView.show(choices, onPick): 300 ms bekleme, gösterim başına tek seçim, 1/2/3
  menus.ts                    Menus: showMain/showMaps/showMapOptions/showHowTo/showPause(run)/showStats(run, back)/showSettings/showCheats(run, back)/showResult(run), escape()
  hold-repeat.ts              Y3: holdRepeat(button, step): basılı tutulan düğme hızlanarak tekrarlar
  map-preview.ts              Y6: mapPreview(): harita kartının kuşbakışı SVG çizimi (şehir kurallarından, sabit tohum)
  joystick-view.ts            iki dokunmatik çubuğun görünümü
  icons.ts, dom.ts, fonts.ts  SVG ikonlar; h(), applyTheme() (UI paleti → --c-*); Barlow içe aktarımı
  styles.css                  tüm arayüz stili (renk sabiti yok; pah köşeler, dikey/yatay/kısa yatay kuralları)
  damage-overlay.ts           hasar vinyeti (T14)
  fps-view.ts                 kare hızı göstergesi (sol alt; showFps ya da ?debug)
src/render/thumbnail.ts       renderModelThumbnail(geometry, size): kısa ömürlü WebGL ile data URL
src/lab/lab.ts                lab.html denetimleri
tests/                        sim/, render/, audio/, ui/ (happy-dom), input/, app/, settings/, core/, build/, config/ (810 test)
  sim/kiting-bot.ts           yalnız test: kaçıp ateş eden bot (playWithBot)
  sim/balance.test.ts         [yavaş] 4 tohum × 10 dk; 3:00'ten önce ölüm yok
e2e/run.mjs                   tarayıcı denemesi (npm run e2e; --webkit, --shots <klasör>)
public/manifest.webmanifest   ana ekran bilgileri (ad, tam ekran, başlangıç ./, renkler, simgeler); Vite /Game/ altına kopyalar
public/icons/                 192/512 any, 512 maskable, 180 apple-touch (npm run icons ile üretilir)
scripts/make-icons.mjs        simgeleri paletten çizer (Playwright Chromium; Node TS içe aktarımı)
src/wiki/ + scripts/wiki/      W5 oyun wikisi (beta 1.2'den beri src/wiki/ altında, oyun içi wiki de kullanır): wiki-data.ts (sayılar, oyunun kodundan; kart olasılıkları ScriptedRng ile
                              rollChoices'tan tam hesap), wiki-text.ts (EN/TR metin), wiki-doc.ts (belge modeli),
                              export-wiki.mjs (Vite modül çalıştırıcısıyla JSON), build_wiki.py (reportlab PDF; npm run wiki)
build/offline.ts              Vite eklentisi (yalnızca derlemede): dist/sw.js'i üretir — önbellek listesi, içerikten sürüm, index.html SHA-256
build/sw.js                   service worker: yükle (tümünü önbelleğe al, index.html özetini doğrula), etkinleş (yalnızca eski son-nobet- önbelleklerini sil, clients.claim), getir (önbellek, ignoreVary)
src/app/offline.ts            üretimde load sonrası service worker kaydı; hata konsola bir kez uyarı
README.md                     oynama, geliştirme, yayın (Türkçe)
docs/superpowers/             specs/ (tasarım), plans/ (uygulama planı)
docs/handover/
  progress.md                 kayıt defteri kopyası
  tools/                      ekran görüntüsü araçları (shot.mjs, stats.mjs, sheet.sh, tsheet.sh)
.github/workflows/
  ci.yml                      main dışındaki dallar
  deploy.yml                  main → GitHub Pages
  e2e.yml                     claude/** dalları: Chromium + WebKit e2e, ekran görüntüleri eser olarak (main'de çalışmaz)
```

Uzay kuralları:
- Model uzayında y yukarı, yüz +Z yönünde, karakterin sağı −X. `headingOf = atan2(x, z)`.
- +rx sarkan uzvu geriye, gövdeyi öne eğer. Bir faz birimi bir tam adım döngüsüdür.

## 7. Çalıştırma, test, görsel inceleme

```bash
npm ci
npm run dev        # http://localhost:5173/Game/   (?autostart&seed=1 ile doğrudan oyuna girer)
npm test           # vitest, node ortamı, tests/**/*.test.ts (tests/ui: dosya başında `// @vitest-environment happy-dom`)
npx tsc --noEmit
npx vite build
```

**Lab:**
```
http://localhost:5173/Game/lab.html?model=<survivor|walker|spitter|boss|glock|glock-game|toolkit|props|buildings|chunk>&anim=<ad>&light=studio|night&cam=game|close&angle=<derece>&still&time=<sn>&zoom=k&radius=<m>
```
- Kerem animasyonları: idle, aim, run, run-aim, strafe, back.
- Yürüyen: walk, idle, attack, death.
- Tükürükçü: walk, idle, spit, death.
- props: vehicles, street, nature, junk, decals. buildings: shop, apartment, tower. chunk: buildings, park, plaza, parking, rubble.
- Ekran görüntüsü için `&angle=0&still` ekle (yoksa model döner).

**Oyunda herhangi bir nokta:** `?debug&autostart&seed=7&at=x,z` Kerem'i oraya ışınlar.

**Hata ayıklama tuşları** (`?debug`, yalnız oyun ekranında): G sonraki seviye, B Dev (süre 10:00), T +60 sn, K hepsini öldür, I ölümsüz, C çarpışma şekilleri, P oyuncunun 4–5 m yanına ikmal sandığı. Konsoldan `window.__app`, `window.__audio`.

**Uçtan uca deneme:** `npm run e2e` (derler; `--no-build` ile mevcut `dist/`). `vite preview`'u 4317 portunda açar, başsız Chromium'da masaüstü akışı, telefonda CDP dokunuşuyla joystick, ana ekran bilgilerini (Chrome'un ayrıştırdığı manifest, simgelerin PNG olarak yüklenmesi, iOS simgesi), internetsiz açılışı (ilk ziyarette önbellek, ağ kapalıyken yeniden yükleme, oyun başlıyor, şehir worker'ı açılıyor), dili (İngilizce açılış, EN | TR anahtarı, yenilemeden sonra kalıcılık, ayarlardan geri dönüş) ve lab sayfasını dener; her sayfada konsol hatası 0 olmalı. 32/32 geçince çıkış kodu 0. Bu kapsayıcıda Playwright hazır; yerelde `npm i -D playwright && npx playwright install chromium` gerekir. CI'da çalışmaz (bilinçli).

**Ekran görüntüsü araçları** (`docs/handover/tools/`):
- Kapsayıcıda Playwright ve Chromium kurulu. `playwright install` çalıştırma.
- `node docs/handover/tools/shot.mjs <url> <out.png> [w] [h] [beklemeMs] [cihaz adı]`:
  konsol hata ve uyarılarını JSON olarak yazar.
- `bash docs/handover/tools/sheet.sh <model> <anim> <light> <out.png> "<ek sorgu>" [açılar…]`: 4 açılı model sayfası.
- `bash docs/handover/tools/tsheet.sh <model> <anim> <açı> <out.png> "<ek sorgu>" <zamanlar…>`: animasyon şeridi.
- Montaj ImageMagick ister (`montage`, `convert`). Yoksa `apt-get install -y imagemagick` ya da PIL kullan.

**Ses önizleme ve ölçüm** (bu ortamda hoparlör yok; sesler ölçülerek denetlenir):
- `node docs/handover/tools/sound-preview.cjs out.wav`: dev sunucusu açıkken 17 sesi sırayla tek WAV'a çizer (OfflineAudioContext), her sesin başlangıç saniyesini yazar. WAV'ı depoya koyma (~2,7 MB).
- Canlı ölçüm: oyun sayfasında tıkladıktan sonra `__audio.output()` ana kazanç düğümüne bir AudioWorklet tepe ölçer bağla. ScriptProcessor ya da AnalyserNode yoklaması yazılımla 3B çizim yüzünden kısa sesleri kaçırır.
- Chrome'da sessize alınca `gain.value` okuması 0,8 kalabilir (bağlı ses yokken düğüm işlenmiyor); çıkışı ölçmek doğrusu: sessizde çalan sesin çıkışı 0.
- Başsız Chromium'da sim zamanı duvar saatinin ~0,37'si hızında akar (yavaş kareler, dt sınırı); "4 sn'de kaç atış" gibi ölçümler buna göre okunmalı.

**Bilinen tuzaklar:**
- Vitest konsol çıktısını gizler. Hata ayıklama çıktısını geçici bir testten dosyaya yaz, sonra testi sil.
- Görüntüleri scratchpad'e yaz, depoya koyma.
- Uzun test çıktısını dosyaya yönlendirip son satırlarını oku.

## 8. Bilinen sorunlar, incelenecek kararlar, açık sorular

**Bilinen sorunlar**
- Gece okunurluğu: oyun kamerasında (viewRadius 10) Kerem 720p'de ~45 px.
  Oyuncu ışığı (T12), lamba ve ateş ışık havuzları (T14) var.
- Şehir ilk açılışta ~2–3 sn boş görünür (worker AO pişiriyor); bu sırada alt ortada yükleme işareti görünür.
- Denge (Task 17 ölçümü, kaçan bot `tests/sim/kiting-bot.ts`): 48 tohumdan 47'si ilk 3 dakikayı atlatıyor (tohum 124, 2:30'da çıkmaz sokakta ölüyor; botun 7 m ileri bakışının sınırı). Tohum 1–12 tam koşu: 2'si Dev'e kadar yaşıyor, 10'u 3:36–9:35 arası ölüyor (ortanca ~7:30). `balance.ts` değişmedi; gerçek oyuncu zorluğu Eren'in denemesiyle karara bağlanacak.
- Denge, T1 ve T3 sonrası (tam şekilli çarpışma, sekenler küreler): 240 tohumda ilk 3 dakikada ölüm oranı %5–6 (çarpışma öncesi 144 tohumda %3,5; fark tek tohumların kaotik dağılımıyla açıklanabilir düzeyde). Bot engelleri gerçek şekillerle görüyor; test 48 tohumda en çok 6 erken ölüme izin veriyor. Gerekçe ve ölçümler: `docs/handover/tasks-2026-12-17.md` T1 ve T3, `tests/sim/balance.test.ts` başlığı.
- Menzil (T4): tabanca 9 m (eskiden 18; merminin sönüşü her ekranda görünür, uzun menzilli silahlara yer kalır), tükürükçü 7,5 m'den tükürür. 240 tohumda erken ölüm %6,7 (anlamlı fark yok); 3:00'te ortanca öldürme 83 → 52, seviye 3 → 2; tam koşu ortalaması 6:54 → 8:56. Hasar 10'da kaldı; seviye atlama yavaş gelirse önce hasar ayarlanır (T4 kararları).
- GitHub Pages yayını yalnızca `main`'e push'ta çalışır. İlk yayın 2026-12-17'de Eren'in onayıyla yapıldı; adres https://ek-1021.github.io/Game/. Pages kaynağı zaten "GitHub Actions" ayarlıymış (yayın işi başarılı geçti); ayar API'si bu ortamdan kapalı.
- Yayın sonrası düzeltme (2026-12-17): canlı sitede otomatik kalite, saniyede 4 kareden yavaş cihazlarda hiç devreye girmiyordu; 0,25 sn'den uzun her kare "takılma" sayılıp ölçümden atılıyordu. Eşik 1 sn yapıldı (`AUTO_QUALITY.maxFrameSec`). 3 FPS'te çözünürlük artık ~3 sn içinde düşüyor; tek bir uzun kare düşüş tetiklemiyor (testli). e2e yerelde 17/17.
- Ana ekran bilgileri (2026-12-17, Eren'in isteğiyle): `public/manifest.webmanifest` + `public/icons/` + `index.html`'de manifest, favicon ve `apple-touch-icon` bağlantıları. `display: fullscreen` (Android'de tam ekran; belirtime göre desteklemeyen tarayıcı `standalone`'a düşer, iOS durum çubuğunu gösterir). Service worker yükleme için gerekmiyor (Chrome 108'den, Android); çevrimdışı oynama için ayrıca eklendi (aşağıda).
  - Karar: manifest JSON olduğu için `UI.bg` ve `STR.gameTitle` dosyada tekrar yazılı; `tests/app/manifest.test.ts` ikisinin paletle ve metin dosyasıyla aynı kaldığını denetliyor (index.html'deki `theme-color` dahil). Yanlışsa: palet değişince test kırmızı olur ve JSON elle güncellenir.
  - Bulgu: bu ortamdaki başsız Chromium 158'de `Page.getInstallabilityErrors`, manifesti hiç olmayan sayfa için de `[]` döndürüyor; kanıt değil. e2e bu yüzden Chrome'un ölçütlerini alan alan denetliyor (manifest okunuyor, tam ekran + `/Game/`, ad, 192/512 PNG simgeler 200 + image/png). Olumsuz deneme yapıldı: manifest ya da 512 simge silinince ilgili kontroller kırmızı.
- İstatistik ekranı (T2, 2026-12-18, Eren'in isteğiyle): duraklatma ve sonuç ekranında STATS / İSTATİSTİKLER. Değerler `sim/stat-breakdown.ts`'den, sayaçlar `run.tally`'den. Kararlar `docs/handover/tasks-2026-12-17.md` T2'de (sayaç adı, gerçekte düşen can, sonuç ekranından da açılması, menzil/yarıçapta "artış yok", tek kaynakta da toplam satırı).
- Dil desteği (T5, 2026-12-17, Eren'in isteğiyle): İngilizce varsayılan, Türkçe ek dil. Ayrıntı `docs/handover/tasks-2026-12-17.md` T5.
  - Karar: oyunun adı "SON NÖBET" ve kahramanın adı "Kerem" iki dilde aynı (marka ve isim); manifest `lang: "en"`, adı yine "SON NÖBET". Yanlışsa: İngilizce ad (örn. "LAST WATCH") `en.ts`'de `gameTitle` ve manifestte tek satırla değişir; manifest testi ikisini birlikte denetler.
  - Karar: eski kaydı olan oyuncu (kayıtta `lang` yok) İngilizce görür; Eren'in "varsayılan İngilizce" isteği. Yanlışsa: o oyuncu bir kez EN | TR'ye dokunur.
  - Karar: dil iki yerden değişir — ana menünün sağ üst köşesinde küçük **EN | TR** anahtarı ve Ayarlar'ın ilk satırı **English | Türkçe**. Dil adları her dilde kendi adıyla yazılır (`LANG_NAMES`, `strings/index.ts`).
  - Karar: yüzde biçimi dile göre: İngilizce `50%`, Türkçe `%50`. Bu biçimlendirici her dil dosyasının içinde.
  - Karar: dil değişince açık ekran yerinde yeniden çizilir, odak seçilen dil düğmesinde kalır. Bir tık her tarayıcıda düğmeye odak vermediği için (Safari) seçilen düğme adıyla (`data-key`) hatırlanır.
  - Test: `tests/config/strings.test.ts`. İki dilin anahtar ağacı ve satır sayıları aynı; boş metin yok; İngilizce'de Türkçe harf yok (ad hariç); adlar dışında aynı kalan metin yok; oyun kodunda (lab hariç) Türkçe harfli dize sabiti yok. e2e: dil akışı (5 kontrol).
- Çevrimdışı oynama (2026-12-17, Eren'in isteğiyle): `build/offline.ts` + `build/sw.js` + `src/app/offline.ts`.
  - Karar: elle yazılmış service worker ve küçük bir Vite eklentisi; yeni bağımlılık yok. Yanlışsa: bir PWA eklentisine geçmek dosya listesini ve sürümlemeyi hazır verir.
  - Karar: `skipWaiting` yok. Yeni sürüm, oyunun bütün sekmeleri kapanınca gelir; gece ortasında oyun değişmez. Yanlışsa: güncelleme bir açılış gecikir.
  - Karar: `clients.claim()` ile ilk ziyaret de korunur. Yalnızca `son-nobet-` ile başlayan önbellekler silinir, çünkü `ek-1021.github.io` başka projelerle paylaşılıyor.
  - Karar: kurulumda önbelleğe alınan `index.html`'in SHA-256'sı derlemedekiyle karşılaştırılır; karışık bir yayın (CDN geçişi) önbelleğe girmez, tarayıcı sonra yeniden dener. `assets/` adları içerik özetli olduğu için HTTP önbelleğinden alınabilir; adı sabit dosyalar (`index.html`, manifest, simgeler) `cache: 'reload'` ile ağdan alınır.
  - Karar: hem .woff hem .woff2 önbellekte (toplam ~400 KB); her tarayıcının woff2 desteklediğini varsaymamak için. `lab.js` (9,6 KB) gereksiz yere önbelleğe giriyor; kabul.
  - Bulgu: ilk e2e koşusunda ağ kapalıyken ana JS, CSS ve bir modül yüklenmedi. `vite preview` her yanıta `Vary: Origin` ekliyor; sayfanın modül/CSS istekleri `Origin` taşıyor, önbellektekiler taşımıyor → `cache.match` eşleşmiyordu. Düzeltme: `ignoreVary: true` (önbellekte her adres için tek yanıt var). GitHub Pages `Vary: Accept-Encoding` gönderiyor (curl ile görüldü).
  - Bulgu: olumsuz denemede (`dist/sw.js` silindi) e2e takılıyordu (`serviceWorker.ready` hiç çözülmüyor). Akışa 30 sn sınır eklendi; olumsuz deneme artık 5 çevrimdışı kontrolünün hepsinde FAIL, çıkış 1.
  - Not: `vite.config.ts` eklentiyi `./build/offline.ts` diye uzantılı içe aktarıyor (`allowImportingTsExtensions`); Vite 8'in yerli yapılandırma yükleyicisi uyarısı böylece gitti.
  - Doğrulanmadı: gerçek bir telefonda ana ekrana ekleme ve oradan açılış denenmedi.

**İncelenecek kararlar (Decisions to review).** Tam liste ve maliyetleri `docs/handover/progress.md` içindeki `Ruling:` satırlarında. Öne çıkanlar:

Simülasyon:
- Spawn konumu görünür alan kutusuna göre seçilir (tek yarıçapa göre değil).
- Otomatik nişan:
  - yalnızca görüş hattındaki ve menzildeki zombiye ateş eder;
  - hareketli hedefe öncü nişan alır.
- Aynı adımda öncelik: zafer > yenilgi > seviye atlama.
- Boss çarpışma yarıçapı 0,6.

Render ve kamera:
- Ton eşleme kapalı (`NoToneMapping`): ACES gece paletini karartıyordu.
- Fare nişanı y 0,9 düzlemine izdüşürülür.
- `CAMERA.viewRadius` = 10. Tükürükçü 7–10 m'den ekranda kalmalı; okunurluk ışıkla çözülür.

Modeller:
- Adım uzunlukları: `SIM.playerStride` 2,6; `SIM.bossStride` 3,4.
- Üçgen bütçeleri testlerle sabit: Kerem < 3500, Yürüyen < 1100, Tükürükçü < 1200.
- Glock 17 Gen5 ölçüleri glock.com'daki resmî değerler; yayımlanmayan ölçüler göz kararı.

T12 kararları:
- Zombiler gölge haritasına yalnızca yüksek kalitede gölge düşürür; boss gölgeler açıkken her zaman; blob gölgeler her seviyede.
- `GameView(scene, quality)` bir AppSystem; plandaki `GameView(run, renderer).sync()` yerine.
- Boss ayrı bir CrowdRenderer'da (yalnız yaşarken +11 çizim çağrısı).
- Yeni palet anahtarları: `playerLight`, `hitFlash`, `blobShadow`.

T13 kararları:
- Engelleme kesimi ekran dairesi değil "zemin-disk" kuralı: oyuncunun çevresindeki zemini gizleyen parça kesilir (alçak cisimde 1,6 m, yüksekte 7 m; yalnız kamera tarafı).
- Kamera tarafındaki binalar 2,2 m'ye (tek kat) kesilir, iç yüzler düz renkli taralı kesit kapağı olur. Masaüstünde kamera (~25 m) güneydeki kulelerin içinde kalıyordu.
- Parça başına 4 ağ (zemin, prop, bina, cam); tek birleşik geometri değil.
- Parçalar Web Worker'da kurulur; worker yoksa ya da çökerse eşzamanlı yedek.
- Zemin aşınması (karo tonu, yama, yağ, enkaz, ot) dünya konumuna bağlı: aynı koordinatta her koşuda aynı.

T14 kararları:
- Efektler ayrı bir `FxView` sisteminde (plan "GameView dağıtır" diyordu).
- Tükürüğe iniş işareti yok (spec istemiyor, kaçmayı kolaylaştırırdı). Ayrım renk, yuvarlak biçim, ark, yerde gölge ve iz ile; XP ise keskin açık yeşil kristal ve yumuşak zemin parıltısı.
- Asit birikintisi yalnız tükürüğün düştüğü yerde; ölen tükürükçü yalnız turkuaz kıvılcım saçar.
- Hasar vinyeti DOM katmanı; Task 16 yeniden biçimlendirebilir.
- Yeni palet anahtarları: `acidDeep`, `acidPool`, `zombieBloodWet`, `zombieBloodStain`, `dust`.

T15 kararları:
- Ses sabitleri (SOUND, MIX, MAX_VOICES) `balance.ts`'te değil ses modüllerinde: oyun dengesi değil, sunum.
- Duvara çarpan mermi ayrı bir 'sekme' sesi çalar (17 ses; spec 16 sayıyor).
- Zombiler yalnız saldırı hazırlığında değil, 14 m içindeki kalabalık büyüdükçe ara sıra da inler (en fazla saniyede bir).
- Bağlam çalışmıyorken (dokunuş öncesi, gizli sekme) çalma isteği sırada bekletilmez, atlanır.
- Her dokunuş/tuş `unlock` çağırır: tarayıcının durdurduğu ses bir sonraki dokunuşta geri gelir.
- Stereo yön kamera kuzeye baktığı için dünya x'iyle hesaplanır; kamera dönerse değişmeli.
- Sentez kalitesi kulakla değil ölçümle denetlendi (AudioWorklet tepe ölçer + spektrogram); kulak kararı Eren'de.

T16 kararları:
- Tek biçim motifi pah kırılmış köşe (clip-path); kesim boyu önem sırasına göre (yuva 4–5 px, düğme 10 px, kart 16 px).
- Tek sıcak vurgu sodyum turuncusu (`UI.warm`): ana eylem, odak, yeni seviye. Yeşil, kırmızı ve turkuaz yalnız anlamıyla.
- Kartlar açıldıktan sonra 300 ms seçim almaz, her gösterimde tek seçim; ateş ederken kazara kart seçilmesin.
- Tabanca kartındaki resim ilk seviye atlamada kendi kısa ömürlü WebGL bağlamıyla bir kez çizilir (~200–300 ms), sonra önbellekte; WebGL yoksa ikon.
- Boss uyarısı oyun zamanıyla 3 sn; duraklatma uyarıyı yemez.
- Sessiz anahtarı "Açık/Kapalı" değil kendi adını ("Sessiz") gösterir; ses düzeyi sayıyla yazılır.
- Kısa yatay telefonda kart başlığı saatin yerine düştüğü için kartlar açıkken üst HUD gizlenir.
- Yazı tipleri yalnız latin + latin-ext alt kümeleri (Türkçe için yeterli).

T17 kararları:
- Hata ayıklama tuşları yalnız oyun ekranında çalışır; basılı tutma tekrarı ve Ctrl/Alt/Meta kombinasyonları yok sayılır. G tam bir seviyelik XP verir.
- Kare hızı göstergesi hem `?debug`'da hem "Kare hızını göster" ayarıyla görünür (ayar T8'den beri vardı). `FrameContext.frameSec` eklendi: kırpılmış dt 10 FPS'in altını gösteremiyordu.
- Otomatik kalite yalnız ayar "Otomatik" iken çalışır, önce çözünürlüğü (×0,85, en az 0,5) sonra düzeyi düşürür, geri çıkmaz. Eşikler `quality.ts`'te (`AUTO_QUALITY`), `balance.ts`'te değil.
- Piksel oranı başlangıç ipucu olarak kullanılmadı; her düzeyin `pixelRatioCap`'i (2 / 1,5 / 1) zaten sınırlıyor.
- E2E CI'a eklenmedi, Playwright bağımlılık olarak eklenmedi (her CI koşusunda tarayıcı indirmek gerekirdi).
- Denge testi `npm test` içinde koşar (~30 sn, başlığında [yavaş]); `it.skip` değil.
- `balance.ts` değişmedi (ölçümler yukarıda).

**Son inceleme (öz inceleme).** Geçişler: genel kısıtlar (grep), Review Focus'un 5 maddesi (her birinin testi var), App/UiSystem ekran ve Esc akışı, Chromium'da art arda 12 tur (geometri 53–62, doku 6–8, sızıntı yok, konsol hatası 0), spec §4 sayıları, daldaki CI koşuları (yeşil) ve yayın iş akışındaki eylem sürümleri (resmî sürüm sayfalarında var). Critical: yok. Important: yok.

**Ertelenen küçükler**
- ~~`render/renderer.ts` tuvalin `aria-label`'ını satır içinde veriyor~~ — 2026-12-17'de düzeldi: etiket dil dosyasında (`a11y.gameCanvas`), `UiSystem` dile göre yazıyor.
- `e2e/run.mjs` npm/npx'i kabuksuz başlatıyor ve önizlemeyi POSIX süreç grubu sinyaliyle kapatıyor: Windows'ta `npm run e2e` başlamaz.
- Grafik ayarı açık bir seçimden (Yüksek/Düşük) yeniden Otomatik'e alınınca cihaza göre başlangıç düzeyi yeniden hesaplanmıyor; mevcut düzey kalıyor (sayfa yenilenince hesaplanır).
- Bu belge Tükürgen'i yer yer "Tükürükçü" diye anıyor; spec ve lab "Tükürgen" diyor (oyuncu metninde geçmiyor).
- task-done defter satırları "son satır" olarak vitest'in isolate ipucunu alıntılıyor (araç tuhaflığı; gerçek özet log dosyalarında).
- T14'ten: kaldırım kenarına düşen leke yol tarafında 5 cm havada kalabiliyor; parçacık/leke eklemesi her seferinde küçük dizi ayırıyor; bir kareden kısa ömürlü parıltılar çok yavaş karelerde hiç çizilmeyebiliyor.

**Eren'e açık sorular.** Oyun oynanabilir hale gelince sorulacak; şimdilik varsayılanlar geçerli.
- Kamera uzaklığı ve karakter boyutu telefonda yeterli mi?
- "SON NÖBET", "Kerem" ve "Dev" adları kalsın mı?
- İlk dakikaların zorluğu nasıl? (Bot ölçümü: ilk 3 dk ~%98 atlatılıyor, tam koşuda ortanca ölüm ~7:30.)
- Sentez sesler (önizleme WAV'ı) yeterli mi, yoksa gerçek kayıtlar mı eklensin? (`setSample` hazır.)
- Arayüz görünümü (pah köşeler, turuncu vurgu, Barlow) beğenildi mi?

## 9. Kayıt defteri biçimi (betik yoksa elle)

```
Task <N>: Ruling: <karar> — <neden> — <yanlışsa maliyeti>
Task <N>: complete (commits <base7>..<head7>, tests: npm test → exit 0 — <son satır> (log: task-<N>-tests.log))
Final review: self-review (no subagent tool)
Final: minor (deferred): <tek satır>
```

Defterin ilk satırı: `# SDD ledger — plan: docs/superpowers/plans/2026-12-16-son-nobet-v1.md`.
Her kilometre taşında `.superpowers/sdd/2026-12-16-son-nobet-v1/progress.md` dosyasını `docs/handover/progress.md`'ye kopyala ve commit'le.
