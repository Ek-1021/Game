# Devir notu

> Yalnızca şu anki durum. Kurallar `CLAUDE.md`'de, geçmiş `git log`'da ve `docs/handover/` altında.
> Bir iş bitince eskiyen satırı değiştir, altına ekleme yapma. Hedef: 60 satırın altı.

## Durum

- Yayındaki sürüm: **beta 1.7** (`src/config/version.ts`), 2026-12-24: menünün arkasında ateş başındaki asker, markasız silah
  adları, üç kayıt ve DEVAM ET, bütün oyunların istatistikleri (KARİYER), kamera yakınlığı. Kararlar
  `docs/handover/tasks-2026-12-24.md`'de.
- Beta 1.6 yarı gerçekçi şehri, açılan binaları ve aydınlık gündüzü getirdi (`docs/handover/sehir-devri.md`; eskiye dönüş
  `docs/handover/eski-modeller.md`). Beta 1.5: meydan okumalar, başarımlar, zengin sandıklar. Beta 1.4: yarı gerçekçi karakter ve
  silahlar (`docs/handover/yari-gercekci.md`).
- Dalda, yayınlanmadı: şehrin **özel yerleri**, dört blokluk askeri yerleşke ve yol kontrol noktaları (Eren'in isteği, 2026-12-25;
  `docs/handover/sehir-devri.md`, "Özel yerler"). Yayın onayı ve sürüm adı bekleniyor.
- Aynı dalda, yayınlanmadı: **harita ekranı** (M / köşedeki simge, `src/ui/city-map*.ts`), **rastgele başlangıç**
  (`src/sim/start-point.ts`), yerleşkede **içi belli üç sandık** (`CAMP_CRATES`), **kritik küreler** (`CRIT.orbXp`).
- Yarı gerçekçi tarza geçiş sürüyor (Eren'in kararı, 2026-12-24).
  **Hâlâ low poly olanlar:** alev ve patlama parçaları, XP küreleri, arayüz simgeleri.
- `claude/hizlandirma-yarim` (yalnız `src/render/art/ao.ts`): yarım, denenmemiş hızlandırma işinin yedeği. Eren durdurdu;
  o istemeden sürdürülmez, `main`'e alınmaz, silinmez.
- Gereken model ve görsellerin listesi `docs/handover/model-listesi.md`. Gelen modelin önce iznine bakılır: başka oyundan
  çıkarılmış model (Valve, Activision …) kullanılmaz. Kaynaklar `src/assets/models/CREDITS.md`'de.

## Bilinen sorunlar

- Karakter ve silahların yüzey ayrıntısı (normal dokusu) ters aydınlanıyor: `normalPatch`, `src/render/skin/skin-material.ts`.
  Düzeltmek bütün karakterlerin görünüşünü değiştirir; `SKIN_LOOK` ile birlikte ayrı bir iş (`docs/handover/yari-gercekci.md`).
- Şehir ilk açılışta ~2–3 sn boş görünür; bu sırada yükleme işareti çıkar.
- Yeni modellerin gerçek telefondaki hızı ve ısınması ölçülmedi (kapsayıcıda ekran kartı yok). Takılırsa ilk bakılacak yer
  `CHARACTER_VIEW.detailBodies` ve grafik ayarları.
- Grafik ayarı yeniden Otomatik yapılınca başlangıç düzeyi sayfa yenilenene kadar yeniden hesaplanmaz.
- `npm run e2e` Windows'ta başlamaz (npm/npx kabuksuz çalıştırılıyor).
- iPhone ve iPad'de Safari, 7 gün Safari kullanılıp oyuna hiç girilmezse kayıtları silebilir; ana ekrana eklenen oyunda bu olmaz
  ama onun kayıtları Safari'dekilerden ayrıdır. Kayıtlar yalnızca cihazda durur.
- Gerçek telefonda ve Safari'de ses denenmedi.
- Telefonda ana ekrana ekleme ve oradan açılış gerçek cihazda denenmedi.

## Eren'in kararını bekleyenler

- Asker'e hangi başka başlangıç tabancaları gelsin, yüksek kalibreli olan var mı? (C3)
- Yeni modeller ve ışıkları telefonda nasıl görünüyor? Kamera uzaklığı ve karakter boyutu yeterli mi?
- "SON NÖBET" ve "Dev" adları kalıcı mı?
- İlk dakikaların zorluğu nasıl?
- Yeni sesler ve müzik gerçek telefonda nasıl: boss müziği fazla mı az mı, hasar sesi duyuluyor mu? (Örnekleri onayladı.)
- Arayüz görünümü beğenildi mi?

## Kalıcı bilgiler

- Yayın sırası: Eren'in onayı → dalda denetimler yeşil → `main`'e ileri sar → `deploy.yml` yeşil → canlı siteyi tarayıcıda
  açıp değişikliği ve konsolu denetle. Küçük düzeltmede sürüm adı değişmeyebilir.
- Drive'daki "Game assets" klasöründe "Oyun sesleri - dinle" ve "Fikir rafı" var. Raftan Eren istemeden oyuna bir şey
  konmaz, kendi dosyalarına dokunulmaz.
- Dünya yüzdeleri Eren'in Cloudflare hesabındaki küçük sayaçtan gelir (`server/achievements/README.md`). Yeni bir başarım
  eklenince sayaç yeniden yayınlanır; anahtar ortamın kasasında durur.
  Çalışmıyorsa Eren'den güvenli formla yenisi istenir, sohbete yazılmaz.
- "Yapılacaklar" sayfası (claude.ai artifact) Eren'in listesidir. Açık onayı olmadan madde
  silinmez. Steam şimdilik öncelik değil.
- Müzikler ve ana menünün resmi Gemini'yle yapıldı. Google'ın koşullarında ticari kullanıma açık izin cümlesi bulunamadı; Steam'den önce
  yeniden bakılacak.

## Geçmiş

- Bir kararın nedenini arıyorsan önce burada ara, baştan sona okuman gerekmez:
  sürüm notları ve kararlar `docs/handover/tasks-*.md`, ilk 17 görevin kararları `docs/handover/progress.md`,
  eski devir notunun tamamı `docs/handover/archive/HANDOVER-2026-12-23.md`.
- İlk tasarım belgesi ve plan (`docs/superpowers/`) v1'e aittir, artık bağlayıcı değildir.
