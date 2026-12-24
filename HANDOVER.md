# Devir notu

> Yalnızca şu anki durum. Kurallar `CLAUDE.md`'de, geçmiş `git log`'da ve `docs/handover/` altında.
> Bir iş bitince eskiyen satırı değiştir, altına ekleme yapma. Hedef: 60 satırın altı.

## Durum

- Yayındaki sürüm: **beta 1.3** (`src/config/version.ts`), 2026-12-23: yeni sesler ve müzik (`docs/handover/sesler.md`),
  karakter seçimi (şimdilik yalnız Asker), hilelerde nadirlik, roketin menzille hasar kaybetmemesi
  (`docs/handover/tasks-2026-12-23.md`, C3).
- 2026-12-24: beta 1.3'ün dört ses kusuru düzeltildi ve yayınlandı (sürüm adı aynı).
- **Yeni tarz: yarı gerçekçi** (Eren'in kararı, 2026-12-24). Oyun hâlâ low poly; geçiş başlamadı. İlk deneme bir asker
  modeli, Eren'in değerlendirmesini bekliyor: `docs/handover/yari-gercekci.md`.
- 1311 birim testi geçiyor.
- `claude/hizlandirma-yarim` (yalnız `src/render/art/ao.ts`): yarım, denenmemiş hızlandırma işinin yedeği. Eren durdurdu;
  o istemeden sürdürülmez, `main`'e alınmaz, silinmez.
- Gereken model ve görsellerin listesi `docs/handover/model-listesi.md` (low poly döneminden, tarz satırı geçersiz). Eren
  ilk modelleri gönderdi; hangisinin kullanılabileceği `docs/handover/yari-gercekci.md`'de. Onayı olmadan oyuna girmez.

## Bilinen sorunlar

- Şehir ilk açılışta ~2–3 sn boş görünür; bu sırada yükleme işareti çıkar.
- İlk uzun silah kartı geldiğinde silahı tutan iskelet o ekranda bir kez kurulur (kapsayıcıda ~1 sn, telefonda ölçülmedi).
- Grafik ayarı yeniden Otomatik yapılınca başlangıç düzeyi sayfa yenilenene kadar yeniden hesaplanmaz.
- `npm run e2e` Windows'ta başlamaz (npm/npx kabuksuz çalıştırılıyor).
- Gerçek telefonda ve Safari'de ses denenmedi.
- Telefonda ana ekrana ekleme ve oradan açılış gerçek cihazda denenmedi.

## Eren'in kararını bekleyenler

- Asker'e hangi başka başlangıç tabancaları gelsin, yüksek kalibreli olan var mı? (C3)
- Kamera uzaklığı ve karakter boyutu telefonda yeterli mi?
- "SON NÖBET" ve "Dev" adları kalıcı mı?
- İlk dakikaların zorluğu nasıl?
- Yeni sesler ve müzik gerçek telefonda nasıl: boss müziği fazla mı az mı, hasar sesi duyuluyor mu? (Örnekleri onayladı.)
- Arayüz görünümü beğenildi mi?

## Kalıcı bilgiler

- Yayın sırası: Eren'in onayı → dalda denetimler yeşil → `main`'e ileri sar → `deploy.yml` yeşil → canlı siteyi tarayıcıda
  açıp değişikliği ve konsolu denetle. Küçük düzeltmede sürüm adı değişmeyebilir.
- Drive'daki "Game assets" klasöründe "Oyun sesleri - dinle" ve "Fikir rafı" var. Raftan Eren istemeden oyuna bir şey
  konmaz, kendi dosyalarına dokunulmaz.
- "Yapılacaklar" sayfası (claude.ai artifact) Eren'in listesidir. Açık onayı olmadan madde
  silinmez. Steam şimdilik öncelik değil.
- Müzikler Gemini'yle yapıldı. Google'ın koşullarında ticari kullanıma açık izin cümlesi bulunamadı; Steam'den önce
  yeniden bakılacak.

## Geçmiş

- Bir kararın nedenini arıyorsan önce burada ara, baştan sona okuman gerekmez:
  sürüm notları ve kararlar `docs/handover/tasks-*.md`, ilk 17 görevin kararları `docs/handover/progress.md`,
  eski devir notunun tamamı `docs/handover/archive/HANDOVER-2026-12-23.md`.
- İlk tasarım belgesi ve plan (`docs/superpowers/`) v1'e aittir, artık bağlayıcı değildir.
