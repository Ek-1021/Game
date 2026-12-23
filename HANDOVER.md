# Devir notu

> Yalnızca şu anki durum. Kurallar `CLAUDE.md`'de, geçmiş `git log`'da ve `docs/handover/` altında.
> Bir iş bitince eskiyen satırı değiştir, altına ekleme yapma. Hedef: 60 satırın altı.

## Durum

- Yayındaki sürüm: **beta 1.2** (`src/config/version.ts`), 2026-12-23.
- Dalda, yayında değil: harita ekranında Eren'in resmi ve bulanık arka planı (`docs/handover/tasks-2026-12-23.md`, C1).
- 1274 birim testi geçiyor.
- Ücretsiz model kataloğu (PDF) Eren'e gönderildi; seçtiği kodlar bekleniyor. Kodların karşılığı ve sonraki adımlar:
  `docs/handover/model-katalogu.md`. Eren seçmeden hiçbir model değişmez.

## Bilinen sorunlar

- Şehir ilk açılışta ~2–3 sn boş görünür; bu sırada yükleme işareti çıkar.
- İlk uzun silah kartı geldiğinde silahı tutan iskelet o ekranda bir kez kurulur (kapsayıcıda ~1 sn, telefonda ölçülmedi).
- Grafik ayarı yeniden Otomatik yapılınca başlangıç düzeyi sayfa yenilenene kadar yeniden hesaplanmaz.
- `npm run e2e` Windows'ta başlamaz (npm/npx kabuksuz çalıştırılıyor).
- Telefonda ana ekrana ekleme ve oradan açılış gerçek cihazda denenmedi.

## Eren'in kararını bekleyenler

- Yeni sürümün adı (beta 1.3?).
- Katalogdan hangi modeller, ve hangi yol: yıpranmış şehir mi, temiz low poly mi?
- Kamera uzaklığı ve karakter boyutu telefonda yeterli mi?
- "SON NÖBET", "Kerem" ve "Dev" adları kalıcı mı?
- İlk dakikaların zorluğu nasıl?
- Sentez sesler yeterli mi, gerçek kayıt mı eklensin? Sesler bugüne dek yalnızca ölçüldü, kulakla
  dinlenmedi; Eren'den Gemini'ye dinletip raporunu getirmesi istendi. Oyunda müzik yok.
- Arayüz görünümü beğenildi mi?

## Geçmiş

- Bir kararın nedenini arıyorsan önce burada ara, baştan sona okuman gerekmez:
  sürüm notları ve kararlar `docs/handover/tasks-*.md`, ilk 17 görevin kararları `docs/handover/progress.md`,
  eski devir notunun tamamı `docs/handover/archive/HANDOVER-2026-12-23.md`.
- İlk tasarım belgesi ve plan (`docs/superpowers/`) v1'e aittir, artık bağlayıcı değildir.
