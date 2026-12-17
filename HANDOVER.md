# HANDOVER — SON NÖBET (devir notu)

> Sohbet geçmişi olmayan yeni bir Claude Code oturumu bu belgeyle işi kaldığı yerden
> sürdürebilsin diye yazıldı. Her kilometre taşında güncellenir.
> Son güncelleme: 2026-12-17 — Task 1–12 bitti, sıradaki Task 13.

---

## 0. İlk 10 dakika: başlangıç kontrol listesi (sırayla yap)

1. **Dalı al.** Güncel iş `claude/bold-goldberg-222li8` dalında (Task 1–11 `claude/determined-maxwell-3chxag` dalında yapıldı, bu dal onun devamı; `main` yalnızca ilk boş commit).
   ```bash
   git fetch origin claude/bold-goldberg-222li8
   git checkout -B claude/bold-goldberg-222li8 FETCH_HEAD
   ```
   Oturumun sistem talimatı sana **başka bir geliştirme dalı** verdiyse o dala push edeceksin.
   O dalı bu commit'ten oluştur: `git checkout -B <sana-verilen-dal> FETCH_HEAD`.
   Aynı geçmişi sürdürürsün. `main`'e push yok, PR yok (Eren istemedikçe).
2. **Kurulum ve doğrulama.** Hepsi temiz olmalı:
   - `npm ci`
   - `npm test`: **154 test geçmeli**
   - `npx tsc --noEmit`
   - `npx vite build`
3. **Kayıt defterini geri koy.** `.superpowers/` git dışıdır; kopyası depoda:
   ```bash
   mkdir -p .superpowers/sdd/2026-12-16-son-nobet-v1
   cp docs/handover/progress.md .superpowers/sdd/2026-12-16-son-nobet-v1/progress.md
   ```
4. (Task 12'nin yarım testi artık gerçek test: `tests/render/crowd.test.ts`. Geri koyulacak dosya yok.)
5. **Belgeleri oku:** bu belgenin tamamını, sonra spec'i ve plandaki Task 12–17'yi.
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
- Arayüz Türkçe. Metinler yalnızca `src/config/strings.tr.ts` içinde.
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

Task 12 sonunda 154 test geçiyor; tip denetimi ve derleme temiz.
300 zombi (yüksek kalite, gölge geçişi dahil): 76 çizim çağrısı; düşük kalitede 39.

Henüz oyunda görünmeyenler: şehir sanatı (T13), efektler (T14), ses (T15), arayüz (T16).
Şu an `npm run dev` + `?autostart` Kerem'i ve zombileri boş gece zemininde gösterir.

## 4. Şu anki iş: Task 13 — Şehir sanatı ve akış

- **BASE commit** (task-done için): Task 12'nin son commit'i (`git log` ile bak; defterdeki `Task 12: complete` satırı).
- Henüz kod yazılmadı. Plan maddeleri §5'te.
- Task 12'den kalan notlar:
  - Oyuncu ışığı (`CHARACTER_VIEW.playerLight` in `game-view.ts`) geçici: 9 cd, 12 m, decay 1,5, 3,2 m. Şehir gelince yeniden ayarla.
  - Yukarıdan bakışta yürüyenin açık gömleği oyuncu ışığında yeşil teni bastırıyor; şehir ışığıyla tekrar bak.
  - Sahnedeki gerçek ışıklar: hemi, ay, oyuncu ışığı. Task 14'te sabit sayıda havuzlanmış nokta ışık gerekecek (ışık sayısı değişince shader yeniden derlenir).
- Ölçüm aracı: `node docs/handover/tools/stats.mjs "<url>" out.png 1280 720 <bekleme> "<JS>"` → çizim çağrısı, üçgen, program sayısı ve konsol uyarıları.
  SwiftShader'ın "GPU stall due to ReadPixels" uyarıları ekran görüntüsünden gelir, uygulama hatası değildir.

## 5. Sıradaki adımlar (sırayla)

1. **Task 13 — Şehir sanatı ve akış** (§4):
   - yeni dosyalar: `art/props/*.ts` (PropType başına üretici), `art/buildings.ts`, `city-view.ts`, `occlusion.ts`;
   - `city-view.ts`: oyuncu çevresinde 3×3 parça, karede en fazla 1 yeni parça, parça başına birleştirilmiş tek geometri;
   - `occlusion.ts`: oyuncunun önündeki binada ekran-uzayı daire kesimi, titreşimli `discard`;
   - ışıkların son ayarı;
   - Lab galerisi ile meydan, cadde ve park ekran görüntülerini incele.
3. **Task 14 — Efektler** (`fx/particles, tracers, muzzle, orbs, spit, decals, streetlights`):
   - mermi izi, namlu alevi + kısa nokta ışık, kıvılcım;
   - koyu yeşil kan, solan ölüm lekesi;
   - XP küresi: açık yeşil, hale, sallanma;
   - turkuaz tükürük arkı, izi ve yerdeki lekesi;
   - sokak lambası ve ateş varili ışığı;
   - hasar alınca kırmızı kenar, kamera sarsıntısı;
   - okunurluk kontrolü: tükürük ile XP karışmamalı.
4. **Task 15 — Ses:**
   - dosyalar: `audio/audio-engine.ts`, `sfx.ts`, `sound-director.ts`;
   - önce şu testler yazılır:
     - `unlock` öncesinde `play` hata atmaz ve bağlam oluşturmaz;
     - `unlock` iki kez çağrılınca tek bağlam olur;
     - 1 sn'deki 10 inleme isteğinden en fazla 1'i çalar;
     - XP toplama zincirinde perde yükselir, 0,4 sn arayla sıfırlanır.
5. **Task 16 — Arayüz:**
   - `ui/styles.css`, `dom.ts`, `icons.ts`, `hud.ts`, `levelup.ts` (1/2/3 tuşları), `menus.ts`, `joystick-view.ts`, `render/thumbnail.ts`;
   - güvenli alan boşlukları, dikey ve yatay yerleşim;
   - ekran görüntüleri: masaüstü 1440×900, Pixel 7 (dikey ve yatay), iPad Pro 11.
6. **Task 17:**
   - `?debug` tuşları: G +XP, B boss, T +60 sn, K hepsini öldür, I ölümsüz; FPS göstergesi;
   - otomatik kalite: 3 sn boyunca < 50 FPS ise piksel oranı düşer;
   - `e2e/run.mjs`: vite preview, masaüstü akışı, `visibilitychange` ile duraklatma, CDP ile dokunmatik joystick, konsol hatası 0;
   - `tests/sim/balance.test.ts`: kaçıp ateş eden bot 3 dakikadan önce ölmemeli;
   - README. Commit + push.
7. **Bitiş:**
   - son inceleme: alt ajan yoksa öz inceleme; deftere `Final review: self-review (no subagent tool)`;
   - Critical ve Important bulgular TDD ile düzeltilir; küçükler ertelenir;
   - `superpowers:finishing-a-development-branch`, push.
   - Eren'e son mesaj içeriği:
     - "Verdiğim kararlar": defterdeki tüm `Ruling:` satırları;
     - "Ertelenen küçükler";
     - Verity eklentisi kurulu ama bu projede ayarlı değil: Eren `/verity:init` yazmalı;
     - GitHub Pages'te yayın için main'e birleştirme Eren'in onayıyla yapılır.

## 6. Dosya ve modül haritası

```
index.html, lab.html          oyun ve model laboratuvarı girişleri
src/main.ts                   App kurulumu (?seed, ?autostart)
src/config/
  balance.ts                  TÜM denge sayıları
                              (PLAYER, PISTOL, WALKER, SPITTER, BOSS, SPAWN, SIM, CAMERA, …)
  palette.ts                  TÜM renkler (PAL)
  strings.tr.ts               TÜM metinler
src/core/
  rng.ts                      tohumlu RNG
  vec2.ts
src/sim/                      saf TS, three yok, 60 Hz
  run.ts                      Run: player, enemies, bullets, spits, orbs, time, step(), choose(),
                              spawnEnemy(kind, x, z, {emerge}), damageEnemy, killEnemy, dropOrb,
                              setView, drainEvents, debugGrantXp/SkipTo/SpawnBoss/KillAll
  entities.ts                 Player, Enemy (state chase|windup|recover|dying, stateTime, facing,
                              flash, animPhase, deathTime, emerge, scale, deathDirX/Z), Bullet, Spit, Orb
  events.ts                   RunEvent: shot, bulletHit, enemyDied, playerHurt, walkerWindup,
                              enemySwing, spitCharge, spitFired, spitLanded, bossSpawned, bossWindup,
                              bossStep, xpCollected, levelUp, surge, victory, defeat
  player-sim.ts, weapon-sim.ts, enemy-sim.ts, pickup-sim.ts, spawner.ts, targeting.ts
  stats.ts, upgrades.ts, leveling.ts
  city-layout.ts, world-map.ts, flowfield.ts, spatial-hash.ts, input.ts
src/input/
  input-manager.ts, keyboard-mouse.ts, touch-controls.ts, stick-tracker.ts, screen-to-world.ts
src/settings/settings.ts
src/app/
  app.ts                      App + AppSystem {onRunStart, onEvents, frame, onScreen, onQuality, onResize};
                              FrameContext {run, alpha, dt, time, screen, camera, setup, renderer, quality}
  loop.ts                     sabit adım; sekme dönüşünde dt sınırı
src/render/
  renderer.ts, scene-setup.ts (scene, hemi, moon, fog, baseGround), camera-rig.ts, camera-math.ts
  quality.ts                  QualityProfile {level, pixelRatioCap, shadows, shadowMapSize,
                              maxPointLights, particleScale, aoSamples}
  art/
    geo.ts                    low poly ilkel şekiller (chamferBox, hull, limb, ellipsoid, …)
    ao.ts                     BVH köşe AO
    material.ts               createFlatMaterial, ShaderPatch, glow özelliği
    catalog.ts                lab model listesi
    models/                   common.ts (bakeRig, part, at, box), survivor.ts (~3400 üçgen),
                              walker.ts (1046), spitter.ts (1114), glock.ts
  rig/
    rig.ts                    Pose = Float32Array: parça başına [rx, ry, rz, ölçek] + sonda kök ofseti [x, y, z];
                              composeRig, createPose, setPart, defineRig
    skeletons.ts              SURVIVOR_PARTS (13), WALKER_PARTS (11), SPITTER_PARTS (13 = +jaw +sac)
    poses.ts                  poseSurvivor, poseWalker, poseSpitter, applyFall, solveTwoBone
    rig-view.ts               RigView: parça başına bir Mesh (Kerem ve lab için)
src/lab/lab.ts                lab.html denetimleri
tests/                        sim/, render/, input/, app/, settings/, core/ (135 test)
docs/superpowers/             specs/ (tasarım), plans/ (uygulama planı)
docs/handover/
  progress.md                 kayıt defteri kopyası
  tools/                      ekran görüntüsü araçları (shot.mjs, stats.mjs, sheet.sh, tsheet.sh)
.github/workflows/
  ci.yml                      main dışındaki dallar
  deploy.yml                  main → GitHub Pages
```

Uzay kuralları:
- Model uzayında y yukarı, yüz +Z yönünde, karakterin sağı −X. `headingOf = atan2(x, z)`.
- +rx sarkan uzvu geriye, gövdeyi öne eğer. Bir faz birimi bir tam adım döngüsüdür.

## 7. Çalıştırma, test, görsel inceleme

```bash
npm ci
npm run dev        # http://localhost:5173/Game/   (?autostart&seed=1 ile doğrudan oyuna girer)
npm test           # vitest, node ortamı, tests/**/*.test.ts
npx tsc --noEmit
npx vite build
```

**Lab:**
```
http://localhost:5173/Game/lab.html?model=<survivor|walker|spitter|boss|glock|glock-game|toolkit>&anim=<ad>&light=studio|night&cam=game|close&angle=<derece>&still&time=<sn>&zoom=k&radius=<m>
```
- Kerem animasyonları: idle, aim, run, run-aim, strafe, back.
- Yürüyen: walk, idle, attack, death.
- Tükürükçü: walk, idle, spit, death.

**Ekran görüntüsü araçları** (`docs/handover/tools/`):
- Kapsayıcıda Playwright ve Chromium kurulu. `playwright install` çalıştırma.
- `node docs/handover/tools/shot.mjs <url> <out.png> [w] [h] [beklemeMs] [cihaz adı]`:
  konsol hata ve uyarılarını JSON olarak yazar.
- `bash docs/handover/tools/sheet.sh <model> <anim> <light> <out.png> "<ek sorgu>" [açılar…]`: 4 açılı model sayfası.
- `bash docs/handover/tools/tsheet.sh <model> <anim> <açı> <out.png> "<ek sorgu>" <zamanlar…>`: animasyon şeridi.
- Montaj ImageMagick ister (`montage`, `convert`). Yoksa `apt-get install -y imagemagick` ya da PIL kullan.

**Bilinen tuzaklar:**
- Vitest konsol çıktısını gizler. Hata ayıklama çıktısını geçici bir testten dosyaya yaz, sonra testi sil.
- Görüntüleri scratchpad'e yaz, depoya koyma.
- Uzun test çıktısını dosyaya yönlendirip son satırlarını oku.

## 8. Bilinen sorunlar, incelenecek kararlar, açık sorular

**Bilinen sorunlar**
- Gece okunurluğu: oyun kamerasında (viewRadius 10) Kerem 720p'de ~45 px.
  Çözüm planı: oyuncu ışığı (T12), son ışık ayarı (T13).
- Denge: başsız (headless) kaçan-ateş eden bot 1,4–3,5 dakikada ölüyor; ölümsüz koşular ~11,5 dakikada kazanıyor.
  Denge turu Task 17'de.
- GitHub Pages yayını yalnızca `main`'e push'ta çalışır. `main`'e birleştirme Eren'in kararı; o zamana kadar canlı link yok.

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

**Eren'e açık sorular.** Oyun oynanabilir hale gelince sorulacak; şimdilik varsayılanlar geçerli.
- Kamera uzaklığı ve karakter boyutu telefonda yeterli mi?
- "SON NÖBET", "Kerem" ve "Dev" adları kalsın mı?
- İlk dakikaların zorluğu nasıl?

## 9. Kayıt defteri biçimi (betik yoksa elle)

```
Task <N>: Ruling: <karar> — <neden> — <yanlışsa maliyeti>
Task <N>: complete (commits <base7>..<head7>, tests: npm test → exit 0 — <son satır> (log: task-<N>-tests.log))
Final review: self-review (no subagent tool)
Final: minor (deferred): <tek satır>
```

Defterin ilk satırı: `# SDD ledger — plan: docs/superpowers/plans/2026-12-16-son-nobet-v1.md`.
Her kilometre taşında `.superpowers/sdd/2026-12-16-son-nobet-v1/progress.md` dosyasını `docs/handover/progress.md`'ye kopyala ve commit'le.
