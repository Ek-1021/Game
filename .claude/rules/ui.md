---
paths:
  - "src/ui/**"
  - "src/config/strings/**"
  - "src/wiki/**"
  - "tests/ui/**"
---

# Arayüz ve metin

- Yazı tipleri Barlow ve Barlow Condensed; ikonlar kendi SVG setimiz, emoji yok.
- Turuncu vurgu (`UI.warm`) ana eylem, odak ve yeni seviye içindir. Yeşil, kırmızı ve turkuaz yalnız kendi anlamıyla.
- Metindeki sayılar elle yazılmaz, `balance.ts`'ten parametre olarak gelir.
- Her ekran dikey telefon, yatay telefon, tablet ve masaüstünde sığar ya da kayar.
- Birim testlerde her `UiSystem` ve `LevelUpView` test sonunda `dispose()` edilir; yoksa klavye dinleyicisi sonraki teste sızar.
