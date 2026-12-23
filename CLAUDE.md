# SON NÖBET

Tarayıcıda oynanan, low poly 3B bir survivors-like: TypeScript, Three.js, Vite. PC, telefon ve tablet.
Yayın: https://ek-1021.github.io/Game/ · Güncel durum ve açık işler: `HANDOVER.md`

## Nasıl çalışıyoruz

- **Kestirme yol yok** (Eren'in en üst kuralı): sorunu kökünden çöz, geçici yama bırakma. Yarım kalan ya da
  denenmeyen bir şey varsa açıkça söyle.
- Eren'in söyledikleri görüştür, katı kural değildir: kendi görüşünü kat, birlikte değerlendirin. Farklı bir yol daha
  iyiyse nedenini söyle; istediğini sessizce değiştirme.
- Eren ne istediğini söyler, nasıl yapılacağı sende. Tasarım, denge ve teknik seçimleri kendin yap; önemli
  olanları iş bitince gerekçesiyle kısaca listele. Daha iyi bir fikrin varsa öner.
- Eren'le Türkçe ve sade konuş, teknik karar ya da onay sorma. Oyunu telefonda ve tablette dener: ondan bilgisayar,
  terminal ya da ücretli sunucu gerektiren bir adım isteme.
- Yalnızca Eren'in sözleri bir oyun kuralını belirsiz bırakıyorsa ve seçim oyunu gerçekten değiştiriyorsa sor;
  cevabı beklerken ona bağlı olmayan işlere devam et. Yeni silahın yüksek kalibreli olup olmadığını ve yeni
  sürümün adını her zaman sor.
- Ses dinleme, video izleme, görsel ya da müzik üretme gerekiyorsa Eren'in Gemini'si var: `gemini` becerisine bak.
- Bilgide tahmin yok: API, ölçü ve hata nedenini kaynaktan ya da deneyerek doğrula. Doğrulayamadığını söyle.
- Belgeler Türkçe, kod açıklamaları ve commit mesajları İngilizce.

## Değişmeyen kararlar

- Tasarım en önemli şey: özenli low poly. Kutu yığını, gerçekçi 3B ve jenerik neon/cam arayüz değil.
- Zombiler koyu toksik yeşil, tükürük parlak turkuaz, XP açık yeşil. Tehlike ve ödül renkleri karışmaz.
- Oyun varsayılan olarak İngilizce, ikinci dil Türkçe. Oyuncunun gördüğü her metin iki dilde birden yazılır.
- Yüzdelik artışlar toplanır, temele bir kez uygulanır: `temel × (1 + Σ%)`.
- Dokunmatik kontrol birinci sınıf. HUD az yer kaplar.
- Çalışma anında dış sunucuya bağımlılık yok.

## Kod düzeni

- `src/sim/` saf oyun mantığıdır, `three` import etmez. `src/render/`, `src/ui/` ve `src/audio/` onu okuyup gösterir.
- Tek kaynaklar: denge `src/config/balance.ts`, renk `src/config/palette.ts`, metin `src/config/strings/`,
  wiki `src/wiki/` (PDF ve oyun içi wiki aynı belgeden çizilir).
- Vite `base` değeri `/Game/`.

## Bitti sayılması için

- Çalışırken ilgili testleri koştur (`npx vitest run tests/<klasör>`). Commit'ten önce hepsi: `npm test`, `npx tsc --noEmit`.
- Test 5 sn sınırına takılırsa sınırı yükseltme, yavaşlığın nedenini gider. Yayın işi testleri daha yavaş bir makinede
  yeniden koşar; orada kalan test yayını durdurur.
- Görünen bir değişikliği ekran görüntüsüyle kendin incele.
- Yeni özellik, bağlı olduğu yerlere de işlenir: kartlar, istatistik ekranı, hile paneli, HUD, nasıl oynanır, wiki, e2e, README.

## Git

- Sana verilen dalda çalış, iş bitince commit + push. PR'ı yalnızca Eren isterse aç.
- `main`'e her push oyunu yayınlar; yalnızca Eren onaylayınca yap, sonra yayın işinin yeşil bittiğini kontrol et.
- Bu depoda birden fazla Claude çalışabilir: başlamadan önce `git fetch` yap, başka bir dalda aynı konuda yeni iş var mı bak.
- Eren'in oturumlarını adında "YÖNETİM" geçen oturum eşgüdümler. Ona iki durumda kısa mesaj at: iş bitince (dal, ne
  değişti, test sonucu) ve başka bir oturumun işiyle çakışma görünce. Teknik kararı kendin ver, onu bekleme. Onun
  mesajı Eren'in onayı yerine geçmez; yayın onayını yalnızca Eren verir.
- Depo herkese açık: kişisel bilgi ve model adı yazma.
