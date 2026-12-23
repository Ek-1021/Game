# Ses kayıtlarının kaynakları

Müzik dışında hepsi **CC0** (kamu malı); 2026-12-23'te her sayfada lisans tek tek görüldü. Ad vermek zorunlu değil, teşekkür için
yazıldı. Buraya kayıt olarak yalnızca CC0 konur: depo herkese açık, "oyunda ücretsiz" lisansların çoğu dosyanın
yeniden dağıtılmasını yasaklar.

| Dosya | Kaynak | Yapan |
|---|---|---|
| moan, death, runner, tank, roar | [Zombies Sound Pack](https://opengameart.org/content/zombies-sound-pack) | artisticdude |
| heartbeat | [Heartbeat sounds](https://opengameart.org/content/heartbeat-sounds) | bart |
| wind-loop | [Icy Heights](https://opengameart.org/content/icy-heights) (`wind.ogg`) | Écrivain |
| fire-loop, flame-loop | [Fireplace Sound loop](https://opengameart.org/content/fireplace-sound-loop) | PagDev |
| fire-loop (çıtırtılar) | [Fire Crackling](https://opengameart.org/content/fire-crackling) | AntumDeluge |

## Müzik

`music-menu` ve `music-boss` CC0 kayıt değildir: Eren'in Gemini uygulamasında ürettiği **yapay zekâ müziğidir**
(2026-12-23). İnsan bestesi gibi sunulmaz. Google üretilen içerikte sahiplik istemediğini yazıyor; ticari kullanım
için açık bir cümle yok, ücretli bir yayından önce güncel koşullara yeniden bakılır. `scripts/sounds/build_music.py` keser.

## Nasıl kesildi

Dosyalar kaynaklardan `scripts/sounds/build_sounds.py` ile kesilir: kırpma, frekans ayarı, ses düzeyi ve
kesintisiz döngü. Koşucu, Tank ve Dev sesleri aynı zombi kayıtlarının hızlandırılmış ya da yavaşlatılmış hâlidir.
