# Devir notu

> Yalnızca şu anki durum. Kurallar `CLAUDE.md`'de, geçmiş `git log`'da ve `docs/handover/` altında.
> Bir iş bitince eskiyen satırı değiştir, altına ekleme yapma. Hedef: 60 satırın altı.

## Durum

- Yayındaki sürüm: **beta 1.2** (`src/config/version.ts`), 2026-12-23.
- Harita ekranında Eren'in resmi ve bulanık arka planı da beta 1.2 adıyla yayında (`docs/handover/tasks-2026-12-23.md`, C1).
- 1299 birim testi geçiyor.
- Gereken model ve görsellerin listesi Eren'e gönderildi (`docs/handover/model-listesi.md`). Modelleri Eren bulup gönderecek;
  o göndermeden hiçbir model değişmez, model önerilmez.
- Yayında değil, `claude/lucid-ptolemy-5aoz16` dalında birleşti: yeni sesler (`docs/handover/sesler.md`), karakter seçimi (şimdilik yalnız Asker), hilelerde nadirlik,
  roketin menzille hasar kaybetmemesi (`docs/handover/tasks-2026-12-23.md`, C3).

## Bilinen sorunlar

- Şehir ilk açılışta ~2–3 sn boş görünür; bu sırada yükleme işareti çıkar.
- İlk uzun silah kartı geldiğinde silahı tutan iskelet o ekranda bir kez kurulur (kapsayıcıda ~1 sn, telefonda ölçülmedi).
- Grafik ayarı yeniden Otomatik yapılınca başlangıç düzeyi sayfa yenilenene kadar yeniden hesaplanmaz.
- `npm run e2e` Windows'ta başlamaz (npm/npx kabuksuz çalıştırılıyor).
- Telefonda ana ekrana ekleme ve oradan açılış gerçek cihazda denenmedi.

## Eren'in kararını bekleyenler

- Asker'e hangi başka başlangıç tabancaları gelsin, yüksek kalibreli olan var mı? (C3)
- Kamera uzaklığı ve karakter boyutu telefonda yeterli mi?
- "SON NÖBET" ve "Dev" adları kalıcı mı?
- İlk dakikaların zorluğu nasıl?
- Yeni sesleri dinledi ve onayladı (2026-12-23). Menü ve boss müziğini Gemini'de yaptırdı, dosyalarını getirecek;
  gelince eklenir ve hepsi tek sürümde yayınlanır.
- Arayüz görünümü beğenildi mi?

## Geçmiş

- Bir kararın nedenini arıyorsan önce burada ara, baştan sona okuman gerekmez:
  sürüm notları ve kararlar `docs/handover/tasks-*.md`, ilk 17 görevin kararları `docs/handover/progress.md`,
  eski devir notunun tamamı `docs/handover/archive/HANDOVER-2026-12-23.md`.
- İlk tasarım belgesi ve plan (`docs/superpowers/`) v1'e aittir, artık bağlayıcı değildir.
